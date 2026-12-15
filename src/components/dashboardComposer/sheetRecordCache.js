"use client";

/** Rows one sheet may keep in the saved dashboard. */
export const SAVED_SHEET_ROWS = 10000;
/**
 * Hard ceiling for the **complete serialized Save request** (JSON body, UTF-8).
 * Leave headroom under Vercel's ~4.5MB body cap; product requirement is 4,000,000 bytes.
 */
export const SAVE_REQUEST_MAX_BYTES = 4_000_000;
/** Soft budget for sheet/chart `records` before the hard request-size pass. */
const SAVED_ROWS_BYTES = Math.floor(SAVE_REQUEST_MAX_BYTES * 0.82);
/**
 * Blocks-map ceiling before wrapping into the complete Save body (meta/tables/charts).
 * Leaves headroom so the complete UTF-8 request stays under SAVE_REQUEST_MAX_BYTES.
 */
export const SAVE_REQUEST_BLOCKS_MAX_BYTES = SAVE_REQUEST_MAX_BYTES - 128_000;
const PREVIEW_ROWS = 50;

const rowBytes = new WeakMap();
const slices = new WeakMap();
const textEncoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

/**
 * UTF-8 byte length of a JSON value. `JSON.stringify(...).length` counts JS
 * UTF-16 code units and under-sizes bodies with non-ASCII titles/outcomes —
 * those still trip Vercel's Content Too Large (413) after a char-based trim.
 *
 * @param {unknown} value
 * @returns {number}
 */
export function utf8JsonBytes(value) {
  let text;
  try {
    text = JSON.stringify(value ?? null);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
  if (textEncoder) return textEncoder.encode(text).byteLength;
  if (typeof Buffer !== "undefined") return Buffer.byteLength(text, "utf8");
  // Last resort: approximate multi-byte code points (still better than `.length`).
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

function bytesPerRow(records) {
  const known = rowBytes.get(records);
  if (known) return known;
  const sample = records.slice(0, 20);
  const size = Math.max(16, Math.ceil(utf8JsonBytes(sample) / Math.max(1, sample.length)));
  rowBytes.set(records, size);
  return size;
}

function leadingRows(records, rows) {
  const known = slices.get(records);
  if (known?.rows === rows) return known.slice;
  const slice = records.slice(0, rows);
  slices.set(records, { rows, slice });
  return slice;
}

/**
 * Blocks whose `records` ride the save payload + browser cache path.
 * Chart-only dashboards (sheet removed) keep trade history on the chart —
 * they must use the same cap as sheets.
 */
function sheetRecords(block) {
  if (!Array.isArray(block?.records) || !block.records.length) return null;
  if (block.type === "sheet" || block.type === "chart") return block.records;
  return null;
}

/**
 * Apply per-block row caps from `keep` (block → row count). Blocks not in `keep`
 * are left unchanged. Original uncapped blocks go into `trimmed` for IndexedDB.
 */
function applyRowCaps(blocksByPage, keep) {
  if (!keep.size) return { blocksByPage, trimmed: [] };
  const out = {};
  const trimmed = [];
  for (const [page, list] of Object.entries(blocksByPage || {})) {
    if (!Array.isArray(list)) {
      out[page] = list;
      continue;
    }
    out[page] = list.map((block) => {
      const rows = keep.get(block);
      if (rows == null) return block;
      trimmed.push({ pageId: page, block });
      return { ...block, records: leadingRows(block.records, rows) };
    });
  }
  return { blocksByPage: out, trimmed };
}

function serializedBlocksBytes(blocksByPage) {
  return utf8JsonBytes(blocksByPage || {});
}

/**
 * Shrink the largest sheet/chart record arrays until the serialized blocks map
 * is under `maxBytes`. Always keeps at least PREVIEW_ROWS when possible.
 *
 * @param {Record<string, object[]>} blocksByPage
 * @param {number} maxBytes
 * @returns {{ blocksByPage: Record<string, object[]>, trimmed: { pageId: string, block: object }[], bytes: number }}
 */
export function enforceSaveRequestByteCap(blocksByPage, maxBytes = SAVE_REQUEST_MAX_BYTES) {
  let current = blocksByPage || {};
  /** @type {Map<object, number>} */
  let keep = new Map();
  let bytes = serializedBlocksBytes(current);
  // Cap when at-or-over the ceiling (≥), matching the wire check before PATCH.
  if (!(bytes >= maxBytes)) {
    return { blocksByPage: current, trimmed: [], bytes };
  }

  // Collect mutable caps for every sheet/chart with records.
  /** @type {{ pageId: string, block: object, rows: number, per: number }[]} */
  const targets = [];
  for (const [pageId, list] of Object.entries(current)) {
    for (const block of Array.isArray(list) ? list : []) {
      const records = sheetRecords(block);
      if (!records) continue;
      const per = bytesPerRow(records);
      targets.push({ pageId, block, rows: records.length, per });
      keep.set(block, records.length);
    }
  }
  if (!targets.length) {
    return { blocksByPage: current, trimmed: [], bytes };
  }

  // Drop rows from the heaviest blocks first until under the hard ceiling.
  while (bytes >= maxBytes) {
    targets.sort((a, b) => b.rows * b.per - a.rows * a.per);
    const heaviest = targets[0];
    if (!heaviest || heaviest.rows <= PREVIEW_ROWS) break;
    const nextRows = Math.max(PREVIEW_ROWS, Math.floor(heaviest.rows * 0.85));
    if (nextRows >= heaviest.rows) {
      heaviest.rows = Math.max(PREVIEW_ROWS, heaviest.rows - Math.max(1, Math.ceil(50_000 / Math.max(1, heaviest.per))));
    } else {
      heaviest.rows = nextRows;
    }
    keep.set(heaviest.block, heaviest.rows);
    const applied = applyRowCaps(blocksByPage, keep);
    current = applied.blocksByPage;
    bytes = serializedBlocksBytes(current);
  }

  const applied = applyRowCaps(blocksByPage, keep);
  return { blocksByPage: applied.blocksByPage, trimmed: applied.trimmed, bytes: serializedBlocksBytes(applied.blocksByPage) };
}

/**
 * Small sheets/charts save whole first. Big ones keep as many leading rows as the
 * budget allows, and `trimmed` lists them so the full rows can stay in this browser.
 * A final pass enforces SAVE_REQUEST_MAX_BYTES on the serialized blocks map.
 */
export function savedBlocksByPage(blocksByPage) {
  const sized = [];
  for (const list of Object.values(blocksByPage || {})) {
    for (const block of Array.isArray(list) ? list : []) {
      const records = sheetRecords(block);
      if (!records) continue;
      sized.push({ block, rows: Math.min(records.length, SAVED_SHEET_ROWS), per: bytesPerRow(records) });
    }
  }
  sized.sort((a, b) => a.rows * a.per - b.rows * b.per);
  const keep = new Map();
  let used = 0;
  for (const item of sized) {
    const room = Math.max(0, SAVED_ROWS_BYTES - used);
    const rows = Math.max(Math.min(item.rows, PREVIEW_ROWS), Math.min(item.rows, Math.floor(room / item.per)));
    used += rows * item.per;
    if (rows < item.block.records.length) keep.set(item.block, rows);
  }
  const soft = applyRowCaps(blocksByPage, keep);
  // Leave wrapper headroom so a complete Save body (meta + blocks + tables) stays under 4MB.
  const hard = enforceSaveRequestByteCap(soft.blocksByPage, SAVE_REQUEST_BLOCKS_MAX_BYTES);
  // IndexedDB must keep the **original** full tape, not an intermediate soft-capped copy.
  /** @type {{ pageId: string, block: object }[]} */
  const trimmed = [];
  for (const [page, list] of Object.entries(hard.blocksByPage || {})) {
    for (const saved of Array.isArray(list) ? list : []) {
      const original = (Array.isArray(blocksByPage?.[page]) ? blocksByPage[page] : []).find((b) => b?.id === saved?.id);
      if (!original || !Array.isArray(original.records) || !Array.isArray(saved.records)) continue;
      if (saved.records.length < original.records.length) {
        trimmed.push({ pageId: page, block: original });
      }
    }
  }
  return { blocksByPage: hard.blocksByPage, trimmed };
}

/**
 * Final guard: shrink `body.blocks` until the **complete** serialized Save request
 * is under `maxBytes` (UTF-8). `originalBlocks` (same keys as `body.blocks`) supplies
 * full tapes for IndexedDB when this pass trims further.
 *
 * When the body is still ≥ `maxBytes` after row caps (non-record bulk), `tooLarge`
 * is set so callers can refuse the request and keep the browser cache path instead
 * of sending a 413-bound payload.
 *
 * @param {object} body
 * @param {{ maxBytes?: number, originalBlocks?: Record<string, object[]> }} [opts]
 * @returns {{ body: object, bytes: number, trimmed: { pageId: string, block: object }[], tooLarge: boolean }}
 */
export function capSaveRequestBody(body, opts = {}) {
  const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : SAVE_REQUEST_MAX_BYTES;
  const originalBlocks = opts.originalBlocks && typeof opts.originalBlocks === "object" ? opts.originalBlocks : null;
  if (!body || typeof body !== "object") {
    return { body, bytes: 0, trimmed: [], tooLarge: false };
  }
  let current = body;
  let bytes = utf8JsonBytes(current);
  if (bytes < maxBytes || !current.blocks || typeof current.blocks !== "object") {
    return { body: current, bytes, trimmed: [], tooLarge: bytes >= maxBytes };
  }

  let working = current.blocks;
  /** @type {{ pageId: string, block: object }[]} */
  const trimmed = [];
  for (let i = 0; i < 48 && bytes >= maxBytes; i += 1) {
    const excess = bytes - maxBytes + 1;
    const blockBytes = serializedBlocksBytes(working);
    const target = Math.max(PREVIEW_ROWS * 64, blockBytes - excess - 256);
    const capped = enforceSaveRequestByteCap(working, target);
    working = capped.blocksByPage;
    current = { ...current, blocks: working };
    bytes = utf8JsonBytes(current);
    if (!(bytes < Infinity) || capped.bytes === blockBytes) break;
  }

  if (originalBlocks) {
    for (const [key, list] of Object.entries(working || {})) {
      for (const saved of Array.isArray(list) ? list : []) {
        const original = (Array.isArray(originalBlocks[key]) ? originalBlocks[key] : []).find((b) => b?.id === saved?.id);
        if (!original || !Array.isArray(original.records) || !Array.isArray(saved.records)) continue;
        if (saved.records.length < original.records.length) {
          trimmed.push({ pageId: key, block: original });
        }
      }
    }
  }
  return { body: current, bytes, trimmed, tooLarge: bytes >= maxBytes };
}

/** The server drops a table's rows when its sheet has records, so they never need to travel. */
export function savedTables(tables, blocksByPage) {
  const withRecords = new Set();
  for (const list of Object.values(blocksByPage || {})) {
    for (const block of Array.isArray(list) ? list : []) {
      if (sheetRecords(block)) withRecords.add(block.id);
    }
  }
  return (Array.isArray(tables) ? tables : []).map((table) => {
    const rows = Array.isArray(table?.rows) ? table.rows : null;
    if (!rows) return table;
    const cap = withRecords.has(table.id) ? 0 : PREVIEW_ROWS;
    return rows.length > cap ? { ...table, rows: rows.slice(0, cap) } : table;
  });
}

function columnsKey(columns) {
  return (columns || []).map((column) => column?.id || "").join("\0");
}

function cacheKey(owner, pageId, id) {
  return `${owner}:${pageId}:${id}`;
}

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("No IndexedDB"));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open("lycheeSheetRecords", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("sheets");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

async function put(key, value, { throwOnError = false } = {}) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("sheets", "readwrite");
      tx.objectStore("sheets").put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    // Idle remember path: the saved dashboard still has the leading rows.
    if (throwOnError) throw err;
  }
}

async function get(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const request = db.transaction("sheets", "readonly").objectStore("sheets").get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

/**
 * IndexedDB copies values on the main thread, about 3 seconds for 500k rows in one go.
 * Rows go in chunks with a pause between, so the page keeps responding.
 *
 * Snapshots use a generation id (`gen`). New chunks write under the next generation
 * while the live entry keeps pointing at the previous one, so a mid-write failure or
 * reload still reads the last complete snapshot.
 */
export const CHUNK_ROWS = 10000;

const pause = () => new Promise((resolve) => window.setTimeout(resolve, 0));

/** Legacy chunk keys (pre-generation). */
const legacyChunkKey = (key, index) => `${key}#${index}`;
/** Generation-scoped chunk keys. */
const genChunkKey = (key, gen, index) => `${key}#g${gen}#${index}`;

function chunkKeyForEntry(key, entry, index) {
  if (entry && Number.isFinite(Number(entry.gen))) return genChunkKey(key, Number(entry.gen), index);
  return legacyChunkKey(key, index);
}

function idbForceFailRequested() {
  if (typeof globalThis === "undefined") return false;
  const flag = globalThis.__pr1aForceIdbFail;
  if (typeof flag === "function") return Boolean(flag());
  return Boolean(flag);
}

/**
 * Dev/e2e: fail after writing chunk index `n` (0 = after first chunk), before the
 * live entry switches. `null` / unset = no mid-write fail.
 */
function idbFailAfterChunkIndex() {
  if (typeof globalThis === "undefined") return null;
  const flag = globalThis.__pr1aForceIdbFailAfterChunk;
  if (typeof flag === "function") {
    const n = flag();
    return Number.isFinite(n) ? Math.floor(n) : null;
  }
  if (flag === true) return 0;
  if (Number.isFinite(flag)) return Math.floor(flag);
  return null;
}

async function del(key, { throwOnError = false } = {}) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("sheets", "readwrite");
      tx.objectStore("sheets").delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    if (throwOnError) throw err;
  }
}

async function deleteEntryChunks(key, entry) {
  if (!entry || !(Number(entry.chunks) > 0)) return;
  const n = Math.floor(Number(entry.chunks));
  for (let index = 0; index < n; index += 1) {
    await del(chunkKeyForEntry(key, entry, index));
  }
}

async function writeRecords(key, block, { throwOnError = false } = {}) {
  if (idbForceFailRequested()) {
    if (throwOnError) {
      const err = new Error("IndexedDB write forced failure");
      err.code = "IDB_FORCE_FAIL";
      throw err;
    }
    return;
  }
  const records = block.records;
  if (!Array.isArray(records)) return;
  const chunks = Math.ceil(records.length / CHUNK_ROWS) || 0;
  if (!chunks) {
    // Empty tape: still leave any previous complete snapshot readable unless we
    // intentionally clear via forget APIs.
    return;
  }

  // Keep the previous live entry readable until the new generation is complete.
  const prev = await get(key);
  const prevGen = prev && Number.isFinite(Number(prev.gen)) ? Number(prev.gen) : 0;
  const nextGen = (prev && (Number.isFinite(Number(prev.gen)) || Number(prev.chunks) > 0) ? prevGen : 0) + 1;
  const failAfter = idbFailAfterChunkIndex();

  for (let index = 0; index < chunks; index += 1) {
    if (written.get(key) !== records) return;
    await put(genChunkKey(key, nextGen, index), records.slice(index * CHUNK_ROWS, (index + 1) * CHUNK_ROWS), {
      throwOnError,
    });
    if (failAfter != null && index >= failAfter) {
      const err = new Error("IndexedDB write forced failure after chunk");
      err.code = "IDB_FORCE_FAIL_AFTER_CHUNK";
      err.afterChunk = index;
      if (throwOnError) throw err;
      return;
    }
    await pause();
  }
  if (written.get(key) !== records) return;

  const nextEntry = {
    pulledAt: Number(block.pulledAt) || 0,
    columns: columnsKey(block.columns),
    rows: records.length,
    bytes: records.length * bytesPerRow(records),
    chunks,
    gen: nextGen,
  };

  // Switch live pointer only after every new chunk exists.
  await put(key, nextEntry, { throwOnError });

  // Confirm the new snapshot is readable and matches what we intended to cache
  // (row count + metadata). On mismatch, roll the live pointer back to `prev`.
  const verified = await readRecords(nextEntry, key);
  const metaOk =
    verified &&
    verified.length === records.length &&
    verified.length === nextEntry.rows &&
    nextEntry.pulledAt === (Number(block.pulledAt) || 0) &&
    nextEntry.columns === columnsKey(block.columns);
  if (!metaOk) {
    if (prev && typeof prev === "object" && !Array.isArray(prev)) {
      await put(key, prev, { throwOnError });
    } else {
      await put(key, null, { throwOnError });
    }
    // Drop the incomplete/bad generation we just pointed at (best effort).
    await deleteEntryChunks(key, nextEntry);
    if (throwOnError) {
      const err = new Error("IndexedDB snapshot verify failed");
      err.code = "IDB_SNAPSHOT_VERIFY_FAIL";
      err.cacheOk = false;
      throw err;
    }
    return;
  }

  // Previous generation is unreachable from the live entry — reclaim chunks.
  if (prev && typeof prev === "object" && !Array.isArray(prev)) {
    await deleteEntryChunks(key, prev);
  }
}

async function readRecords(entry, key) {
  if (Array.isArray(entry.records)) return entry.records;
  const out = [];
  for (let index = 0; index < (entry.chunks || 0); index += 1) {
    const part = await get(chunkKeyForEntry(key, entry, index));
    if (!Array.isArray(part)) return null;
    for (const row of part) out.push(row);
    await pause();
  }
  return out.length === entry.rows ? out : null;
}

const written = new Map();
const timers = new Map();
/** @type {Map<string, Promise<void>>} */
const inflight = new Map();

/**
 * Realtime can replace records every tick, so idle writes wait for the sheet to settle.
 * Save path must use `commitSheetRecords` so IndexedDB finishes before success is reported.
 */
export function rememberSheetRecords(owner, trimmed) {
  if (!owner) return;
  for (const { pageId, block } of trimmed || []) {
    const key = cacheKey(owner, pageId, block.id);
    if (written.get(key) === block.records) continue;
    written.set(key, block.records);
    window.clearTimeout(timers.get(key));
    timers.set(
      key,
      window.setTimeout(() => {
        timers.delete(key);
        const write = writeRecords(key, block).finally(() => {
          if (inflight.get(key) === write) inflight.delete(key);
        });
        inflight.set(key, write);
        void write;
      }, 1500),
    );
  }
}

/**
 * Cancel pending debounced writes and commit full records to IndexedDB now.
 * Resolves when every write for `trimmed` has finished (or been superseded).
 * Rejects when any write fails — Save must not report full success then.
 * Partial failures reject with `{ partial: true, failed, committed }`.
 *
 * @param {string} owner
 * @param {{ pageId: string, block: object }[]} trimmed
 * @returns {Promise<void>}
 */
export function commitSheetRecords(owner, trimmed) {
  if (!owner || !trimmed?.length) return Promise.resolve();
  /** @type {Promise<void>[]} */
  const writes = [];
  for (const { pageId, block } of trimmed) {
    if (!block?.id || !Array.isArray(block.records)) continue;
    const key = cacheKey(owner, pageId, block.id);
    if (typeof window !== "undefined") window.clearTimeout(timers.get(key));
    timers.delete(key);
    written.set(key, block.records);
    const write = writeRecords(key, block, { throwOnError: true }).finally(() => {
      if (inflight.get(key) === write) inflight.delete(key);
    });
    inflight.set(key, write);
    writes.push(write);
  }
  if (!writes.length) return Promise.resolve();
  return Promise.allSettled(writes).then((results) => {
    const failed = results.filter((r) => r.status === "rejected");
    const committed = results.length - failed.length;
    if (!failed.length) return undefined;
    const err = new Error(
      failed.length === results.length ? "IndexedDB cache commit failed" : "IndexedDB cache commit partial",
    );
    err.partial = failed.length < results.length;
    err.failed = failed.length;
    err.committed = committed;
    err.cacheOk = false;
    throw err;
  });
}

/** Full rows for a sheet/chart the dashboard saved short, when this browser kept them from the same pull. */
export async function restoreSheetRecords(owner, pageId, block) {
  if (!owner || !block?.id) return null;
  if (block.type !== "sheet" && block.type !== "chart") return null;
  const savedRecords = Array.isArray(block.records) ? block.records : [];
  const key = cacheKey(owner, pageId, block.id);
  const entry = await get(key);
  if (!entry) return null;
  if (entry.pulledAt !== (Number(block.pulledAt) || 0) || entry.columns !== columnsKey(block.columns)) return null;
  const rows = Array.isArray(entry.records) ? entry.records.length : entry.rows || 0;
  if (rows <= savedRecords.length) return null;
  const records = await readRecords(entry, key);
  if (!records) return null;
  written.set(key, records);
  return records;
}

async function forgetByPrefix(prefix) {
  for (const key of [...written.keys()]) {
    if (!key.startsWith(prefix)) continue;
    written.delete(key);
    window.clearTimeout(timers.get(key));
    timers.delete(key);
  }
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      let bytes = 0;
      const tx = db.transaction("sheets", "readwrite");
      const store = tx.objectStore("sheets");
      const request = store.openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const value = cursor.value;
        if (value && !Array.isArray(value)) {
          bytes += Number(value.bytes) || (Array.isArray(value.records) ? value.records.length * bytesPerRow(value.records) : 0);
        }
        cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = () => resolve(bytes);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return 0;
  }
}

/** Drops every sheet this browser kept for a tab. Resolves to the bytes freed. */
export async function forgetSheetRecords(owner, pageId) {
  if (!owner || !pageId) return 0;
  return forgetByPrefix(cacheKey(owner, pageId, ""));
}

/** Drops every sheet this browser kept for an unsigned / demo storage owner. */
export async function forgetOwnerSheetRecords(owner) {
  if (!owner) return 0;
  return forgetByPrefix(`${owner}:`);
}

/** Roughly what a tab's blocks take up, without serializing big sheets. */
export function estimateBlocksBytes(blocks) {
  let bytes = 0;
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (!block || typeof block !== "object") continue;
    const records = sheetRecords(block);
    const { records: _records, cells, ...rest } = block;
    const restBytes = utf8JsonBytes(rest);
    if (Number.isFinite(restBytes)) bytes += restBytes;
    if (records) bytes += records.length * bytesPerRow(records);
    else if (cells && typeof cells === "object") bytes += utf8JsonBytes(cells);
  }
  return bytes;
}
