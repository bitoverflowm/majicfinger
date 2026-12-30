/**
 * In-memory typed row store for one bound Kalshi live-trade dataset.
 * Sheet and chart widgets bind by datasetId; this is not cross-device persistence.
 */

/**
 * @typedef {object} LiveTradeDatasetSource
 * @property {string} venue
 * @property {string} ticker
 * @property {string} feedKind
 * @property {Record<string, string>} [query]
 */

/**
 * @typedef {object} LiveTradeDatasetMetrics
 * @property {number} rowsScanned
 * @property {number} rowsCopied
 * @property {number} cellsFormatted
 * @property {number} subscriberNotifications
 * @property {number} workerPayloadBytes
 * @property {number} applyCalls
 * @property {number} duplicateBatches
 * @property {number} lastApplyMs
 */

/**
 * @typedef {object} LiveTradeDatasetApplyResult
 * @property {boolean} changed
 * @property {number} revision
 * @property {number} added
 * @property {number} updated
 * @property {boolean} reordered
 * @property {string[]} addedIds
 * @property {object[]} [deltaRows]  new/updated row objects for this batch (not the full tape)
 * @property {LiveTradeDatasetMetrics} metrics
 * @property {number} [visibleInvalidateFrom]
 * @property {number} [visibleInvalidateTo]
 */

function tradeTimeMs(row) {
  const raw = row?.observed_at ?? row?.created_time ?? row?.createdTime ?? row?.timestamp ?? row?.time;
  if (raw == null || raw === "") return 0;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 1e9) {
    if (n > 1e17) return n / 1e6;
    if (n > 1e14) return n / 1e3;
    return n > 1e12 ? n : n * 1000;
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

function tradeIdOf(row) {
  return String(row?.trade_id || "").trim();
}

/** Venue ids are authoritative. Local reload keys are not. */
function isLocalTradeId(id) {
  const tid = String(id || "").trim();
  return tid.startsWith("legacy:") || tid.startsWith("saved:");
}

function venueTradeId(row) {
  const tid = tradeIdOf(row);
  if (!tid || isLocalTradeId(tid)) return "";
  return tid;
}

/**
 * Content used only to reconcile an unidentified saved row to a venue id.
 * Price and time alone are not an identity: distinct trades can share both.
 */
function reconcileFingerprint(row) {
  return [
    String(row?.ticker || ""),
    String(tradeTimeMs(row)),
    String(row?.yes_price_dollars ?? row?.yes_price ?? row?.price ?? ""),
    String(row?.no_price_dollars ?? row?.no_price ?? ""),
    String(row?.count_fp ?? row?.size ?? row?.quantity ?? ""),
    String(row?.taker_outcome_side ?? row?.outcome ?? ""),
    String(row?.taker_side ?? row?.side ?? ""),
  ].join("|");
}

function canReconcile(row) {
  if (!row || typeof row !== "object") return false;
  const qty = row.count_fp ?? row.size ?? row.quantity;
  const side = row.taker_outcome_side ?? row.taker_side ?? row.outcome ?? row.side;
  const noPrice = row.no_price_dollars ?? row.no_price;
  return (qty != null && qty !== "") || (side != null && side !== "") || (noPrice != null && noPrice !== "");
}

function legacyDisplayId(row, occurrence) {
  return `legacy:${occurrence}:${reconcileFingerprint(row)}`;
}

function countByFingerprint(rows) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const row of rows) {
    if (!canReconcile(row)) continue;
    const fp = reconcileFingerprint(row);
    counts.set(fp, (counts.get(fp) || 0) + 1);
  }
  return counts;
}

function quantityOf(row) {
  const n = Number(row?.count_fp ?? row?.size ?? row?.quantity ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function rowFingerprint(row) {
  if (!row || typeof row !== "object") return "";
  return [
    tradeIdOf(row),
    tradeTimeMs(row),
    row.yes_price_dollars ?? row.price ?? "",
    row.no_price_dollars ?? "",
    row.count_fp ?? row.size ?? "",
    row.taker_outcome_side ?? row.outcome ?? "",
    row.taker_side ?? row.side ?? "",
  ].join("|");
}

function compareNewestFirst(a, b) {
  const ta = tradeTimeMs(a);
  const tb = tradeTimeMs(b);
  if (ta !== tb) return tb - ta;
  return tradeIdOf(b).localeCompare(tradeIdOf(a));
}

function emptyMetrics() {
  return {
    rowsScanned: 0,
    rowsCopied: 0,
    cellsFormatted: 0,
    subscriberNotifications: 0,
    workerPayloadBytes: 0,
    applyCalls: 0,
    duplicateBatches: 0,
    lastApplyMs: 0,
    /** Full-tape flatten reads (getRows) — exceptional path counter. */
    fullReads: 0,
  };
}

/**
 * Conflict rule for duplicate trade_id within one batch:
 * **last occurrence wins** — later fields override earlier ones for the same id.
 * (Poll windows often repeat an id; applying both inflated count/qty while the chart
 * skipped the second via byId.)
 *
 * @param {object[]} incoming
 * @returns {{ batch: object[], collapsed: number }}
 */
export function dedupeBatchByTradeId(incoming) {
  /** @type {Map<string, object>} */
  const lastById = new Map();
  /** @type {object[]} */
  const unidentified = [];
  let seen = 0;
  for (const row of Array.isArray(incoming) ? incoming : []) {
    if (!row || typeof row !== "object") continue;
    const id = venueTradeId(row);
    if (!id) {
      // Keep every unidentified row. Price and time alone do not collapse them.
      unidentified.push(row);
      continue;
    }
    seen += 1;
    lastById.set(id, { ...row, trade_id: id });
  }
  const batch = [...lastById.values(), ...unidentified];
  return { batch, collapsed: Math.max(0, seen - lastById.size) };
}

/** @param {{ segments?: object[][], revision?: number, flatCache?: object[] | null, flatRevision?: number }} entry */
function flattenSegments(entry) {
  if (entry.flatRevision === entry.revision && Array.isArray(entry.flatCache)) return entry.flatCache;
  const segments = Array.isArray(entry.segments) ? entry.segments : [];
  const flat = segments.length === 0 ? [] : segments.length === 1 ? segments[0] : segments.flat();
  entry.flatCache = flat;
  entry.flatRevision = entry.revision;
  return flat;
}

/**
 * Stable identity for one Kalshi live trades tape.
 * Scoped by owner/workspace; independent of sheet/chart/tab/block ids.
 *
 * @param {{
 *   ownerScope?: string,
 *   venue?: string,
 *   ticker?: string,
 *   feedKind?: string,
 *   query?: Record<string, string | number | boolean | null | undefined>,
 * }} parts
 */
export function buildLiveTradeDatasetId(parts = {}) {
  const owner = String(parts.ownerScope || "local").trim() || "local";
  const venue = String(parts.venue || "kalshi").trim().toLowerCase() || "kalshi";
  const feed = String(parts.feedKind || "trades").trim().toLowerCase() || "trades";
  const ticker = String(parts.ticker || "").trim().toUpperCase();
  const query = normalizeQuery(parts.query);
  const queryKey = Object.keys(query)
    .sort()
    .map((key) => `${key}=${query[key]}`)
    .join("&");
  return `ds:${owner}:${venue}:${feed}:${ticker || "_"}:${queryKey || "-"}`;
}

/**
 * @param {Record<string, string | number | boolean | null | undefined> | null | undefined} query
 * @returns {Record<string, string>}
 */
export function normalizeQuery(query) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!query || typeof query !== "object") return out;
  for (const [key, value] of Object.entries(query)) {
    if (value == null || value === "") continue;
    out[String(key)] = String(value);
  }
  return out;
}

/**
 * @param {object | null | undefined} block
 * @param {string} [ownerScope]
 * @returns {LiveTradeDatasetSource | null}
 */
export function liveTradeDatasetSourceForBlock(block, ownerScope = "local") {
  if (!block) return null;
  // Chart-only dashboards carry the same Kalshi trades meta; probe as a sheet.
  const probe = block.type === "chart" ? { ...block, type: "sheet" } : block;
  const integration = String(probe.integrationId || probe.provenance?.integrationId || probe.provenance?.lake || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]/g, "");
  const table = String(probe.table || probe.provenance?.table || probe.pull?.table || "").trim();
  const kalshi = integration === "kalshilive" || integration === "kalshi";
  if (!kalshi || table !== "trades") return null;
  let ticker = String(probe.pull?.ticker || "").trim().toUpperCase();
  if (!ticker) {
    const tail = String(probe.title || "")
      .split("·")
      .pop()
      ?.trim();
    if (tail && /^[A-Z0-9][A-Z0-9._-]{2,}$/i.test(tail)) ticker = tail.toUpperCase();
  }
  if (!ticker) return null;
  void ownerScope;
  return {
    venue: "kalshi",
    ticker,
    feedKind: "trades",
    query: normalizeQuery({
      limit: probe.pull?.limit,
      min_ts: probe.pull?.min_ts,
      max_ts: probe.pull?.max_ts,
    }),
  };
}

/** Rows saved on a sheet/chart block (reload hydrate). */
export function savedTradeRowsFromBlock(block) {
  if (Array.isArray(block?.records) && block.records.length) return block.records;
  if (Array.isArray(block?.rows) && block.rows.length) return block.rows;
  return [];
}

/**
 * Fold a larger cached history into the **same** dataset by trade_id.
 * Existing (live) rows always win — cache never overwrites them.
 * Only missing trade_ids are inserted.
 *
 * @param {ReturnType<typeof createLiveTradeDatasetStore>} store
 * @param {string} datasetId
 * @param {object[]} cachedRows
 * @returns {{ added: number, skippedExisting: number, changed: boolean } | null}
 */
export function reconcileCachedHistoryIntoDataset(store, datasetId, cachedRows) {
  const id = String(datasetId || "").trim();
  if (!id || !store?.getDataset?.(id) || typeof store.reconcileMissingByTradeId !== "function") {
    return null;
  }
  return store.reconcileMissingByTradeId(id, cachedRows);
}

/**
 * Register (or reconcile larger cached history into) a dataset from saved block
 * state into the **existing** singleton store. Used on reload before chart
 * subscribe / after IndexedDB restore. Does not create a second store.
 *
 * @param {ReturnType<typeof createLiveTradeDatasetStore>} store
 * @param {string} datasetId
 * @param {object | null | undefined} block
 * @returns {object | null} dataset entry
 */
export function hydrateLiveTradeDatasetFromSaved(store, datasetId, block) {
  const id = String(datasetId || "").trim();
  if (!id || !store?.ensureDataset) return null;
  const rows = savedTradeRowsFromBlock(block);
  const source =
    store.getSource?.(id) ||
    liveTradeDatasetSourceForBlock(block) || {
      venue: "kalshi",
      ticker: String(block?.pull?.ticker || block?.ticker || "UNKNOWN").trim().toUpperCase() || "UNKNOWN",
      feedKind: "trades",
    };
  const existing = store.getDataset?.(id);
  if (existing) {
    if (rows.length) {
      reconcileCachedHistoryIntoDataset(store, id, rows);
    }
    return store.getDataset(id);
  }
  return store.ensureDataset(id, source, rows);
}

/**
 * @param {object | null | undefined} block
 * @param {string} [ownerScope]
 */
export function resolveLiveTradeDatasetId(block, ownerScope = "local") {
  const existing = String(block?.datasetId || "").trim();
  if (existing) return existing;
  const source = liveTradeDatasetSourceForBlock(block, ownerScope);
  if (!source) return "";
  return buildLiveTradeDatasetId({
    ownerScope,
    venue: source.venue,
    ticker: source.ticker,
    feedKind: source.feedKind,
    query: source.query,
  });
}

/**
 * Whether this sheet should use the shared live-trade dataset path.
 * @param {object | null | undefined} block
 */
export function usesSharedLiveTradeDataset(block) {
  if (!block) return false;
  if (String(block.datasetId || "").trim()) return true;
  return !!liveTradeDatasetSourceForBlock(block);
}

/**
 * Visible-band invalidation after a newest-first prepend (or reorder).
 * A prepend changes which trades occupy every visible row — do not only paint the first few cells.
 *
 * @param {number} columnCount
 * @param {number} visibleRowStart
 * @param {number} visibleRowEnd inclusive
 * @param {{ prepended?: number, reordered?: boolean }} change
 * @returns {Array<[number, number]>}
 */
export function visibleBandDamage(columnCount, visibleRowStart, visibleRowEnd, change = {}) {
  const cols = Math.max(0, Math.floor(Number(columnCount) || 0));
  const start = Math.max(0, Math.floor(Number(visibleRowStart) || 0));
  const end = Math.max(start, Math.floor(Number(visibleRowEnd) || 0));
  /** @type {Array<[number, number]>} */
  const damage = [];
  if (!cols) return damage;
  const mustRepaintBand = Boolean(change.reordered) || Number(change.prepended || 0) > 0;
  if (!mustRepaintBand) return damage;
  for (let row = start; row <= end; row += 1) {
    for (let col = 0; col < cols; col += 1) damage.push([col, row]);
  }
  return damage;
}

/**
 * Format only the cells in a visible band (on-demand paint path).
 *
 * @param {object[]} rows
 * @param {{ id?: string, title?: string, type?: string }[]} columns
 * @param {number} rowStart
 * @param {number} rowEnd inclusive
 * @param {(value: unknown, column: object) => string} formatCell
 * @returns {{ cells: Record<string, string>, cellsFormatted: number }}
 */
export function formatVisibleBand(rows, columns, rowStart, rowEnd, formatCell) {
  /** @type {Record<string, string>} */
  const cells = {};
  let cellsFormatted = 0;
  const list = Array.isArray(rows) ? rows : [];
  const cols = Array.isArray(columns) ? columns : [];
  const start = Math.max(0, Math.floor(Number(rowStart) || 0));
  const end = Math.min(list.length - 1, Math.max(start, Math.floor(Number(rowEnd) || 0)));
  for (let row = start; row <= end; row += 1) {
    const record = list[row];
    for (let col = 0; col < cols.length; col += 1) {
      const text = formatCell(record?.[cols[col]?.id], cols[col]);
      cellsFormatted += 1;
      if (text) cells[`${col},${row}`] = text;
    }
  }
  return { cells, cellsFormatted };
}

/**
 * Tiny selectors against the store (count / quantity) — no new stats UI.
 * @param {object[]} rows
 */
export function selectTradeCount(rows) {
  return Array.isArray(rows) ? rows.length : 0;
}

/**
 * @param {object[]} rows
 */
export function selectTradeQuantityTotal(rows) {
  let total = 0;
  for (const row of Array.isArray(rows) ? rows : []) total += quantityOf(row);
  return total;
}

/**
 * @param {object[]} rows
 * @returns {string[]}
 */
export function selectTradeIds(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => tradeIdOf(row)).filter(Boolean);
}

export function createLiveTradeDatasetStore() {
  /** @type {Map<string, {
   *   id: string,
   *   source: LiveTradeDatasetSource,
   *   revision: number,
   *   segments: object[][],
   *   flatCache: object[] | null,
   *   flatRevision: number,
   *   lastDelta: object | null,
   *   byId: Map<string, object>,
   *   legacy: object[],
   *   status: { connection: string, freshness: string },
   *   metrics: LiveTradeDatasetMetrics,
   *   listeners: Set<(event: object) => void>,
   * }>} */
  const datasets = new Map();

  function getOrThrow(datasetId) {
    const id = String(datasetId || "").trim();
    const entry = datasets.get(id);
    if (!entry) throw new Error(`Unknown live trade dataset ${id}`);
    return entry;
  }

  function notify(entry, event) {
    entry.metrics.subscriberNotifications += 1;
    for (const listener of entry.listeners) {
      try {
        listener(event);
      } catch {
        /* subscriber errors must not break apply */
      }
    }
  }

  function headTimeOf(entry) {
    const seg = entry.segments[0];
    if (!seg?.length) return -Infinity;
    return tradeTimeMs(seg[0]);
  }

  /**
   * Seed once from Place / hydrate. Identical re-seeds do not bump revision.
   * @param {string} datasetId
   * @param {LiveTradeDatasetSource} source
   * @param {object[]} [seedRows]
   */
  function ensureDataset(datasetId, source, seedRows) {
    const id = String(datasetId || "").trim();
    if (!id) throw new Error("datasetId required");
    let entry = datasets.get(id);
    if (!entry) {
      entry = {
        id,
        source: {
          venue: String(source?.venue || "kalshi"),
          ticker: String(source?.ticker || "").toUpperCase(),
          feedKind: String(source?.feedKind || "trades"),
          query: normalizeQuery(source?.query),
        },
        revision: 0,
        segments: [],
        flatCache: null,
        flatRevision: -1,
        lastDelta: null,
        byId: new Map(),
        legacy: [],
        status: { connection: "idle", freshness: "unknown" },
        metrics: emptyMetrics(),
        listeners: new Set(),
      };
      datasets.set(id, entry);
      if (Array.isArray(seedRows) && seedRows.length) {
        applyBatch(id, seedRows, { seed: true });
      }
      return entry;
    }
    if (Array.isArray(seedRows) && seedRows.length && entry.byId.size === 0 && entry.legacy.length === 0) {
      applyBatch(id, seedRows, { seed: true });
    }
    return entry;
  }

  /**
   * Insert cached rows whose trade_id is not already present.
   * Never overwrites an existing (live) row for the same id.
   * @param {string} datasetId
   * @param {object[]} cachedRows
   * @returns {{ added: number, skippedExisting: number, changed: boolean }}
   */
  function reconcileMissingByTradeId(datasetId, cachedRows) {
    const entry = getOrThrow(datasetId);
    /** @type {object[]} */
    const missing = [];
    let skippedExisting = 0;
    for (const row of Array.isArray(cachedRows) ? cachedRows : []) {
      if (!row || typeof row !== "object") continue;
      const tid = venueTradeId(row);
      if (!tid) {
        missing.push(row);
        continue;
      }
      if (entry.byId.has(tid)) {
        skippedExisting += 1;
        continue;
      }
      missing.push({ ...row, trade_id: tid });
    }
    if (!missing.length) {
      return { added: 0, skippedExisting, changed: false };
    }
    const applied = applyBatch(datasetId, missing);
    return {
      added: applied.added || missing.length,
      skippedExisting,
      changed: Boolean(applied.changed),
    };
  }

  /**
   * Upsert by venue trade_id. Identical batches do not change revision or notify row subscribers.
   * Prefer O(batch) segment prepend when every new trade is newer than the current head
   * (no copy of the historical tape).
   *
   * @param {string} datasetId
   * @param {object[]} incoming
   * @param {{ seed?: boolean }} [options]
   * @returns {LiveTradeDatasetApplyResult}
   */
  function visibleRows(entry) {
    const rows = [...entry.byId.values(), ...entry.legacy];
    rows.sort(compareNewestFirst);
    return rows;
  }

  function rebuildVisible(entry) {
    const next = visibleRows(entry);
    entry.metrics.rowsScanned += next.length;
    entry.segments = next.length ? [next] : [];
    entry.flatCache = next;
    entry.flatRevision = entry.revision + 1;
    return next;
  }

  /**
   * Unidentified saved rows stay off the venue map.
   * Re-applying the same saved list does not add a second copy.
   */
  function addLegacyRows(entry, rows) {
    /** @type {object[]} */
    const added = [];
    const legacyCounts = countByFingerprint(entry.legacy);
    const venueCounts = countByFingerprint([...entry.byId.values()]);
    /** @type {Map<string, number>} */
    const incomingSeen = new Map();
    let rawIndex = entry.legacy.length;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      entry.metrics.rowsScanned += 1;
      if (!canReconcile(row)) {
        // Price and time alone cannot identify this row. Keep each occurrence, and
        // do not treat a repeated saved list as new trades.
        const fp = reconcileFingerprint(row);
        const key = `raw:${fp}`;
        const seen = incomingSeen.get(key) || 0;
        incomingSeen.set(key, seen + 1);
        const existing = entry.legacy.filter((item) => !canReconcile(item) && reconcileFingerprint(item) === fp).length;
        if (seen < existing) continue;
        const stamped = { ...row, trade_id: legacyDisplayId(row, rawIndex), legacy: true };
        rawIndex += 1;
        entry.legacy.push(stamped);
        entry.metrics.rowsCopied += 1;
        added.push(stamped);
        continue;
      }
      const fp = reconcileFingerprint(row);
      const seen = incomingSeen.get(fp) || 0;
      incomingSeen.set(fp, seen + 1);
      const already = (legacyCounts.get(fp) || 0) + (venueCounts.get(fp) || 0);
      if (seen < already) continue;
      const occurrence = legacyCounts.get(fp) || 0;
      legacyCounts.set(fp, occurrence + 1);
      const stamped = { ...row, trade_id: legacyDisplayId(row, occurrence), legacy: true };
      entry.legacy.push(stamped);
      entry.metrics.rowsCopied += 1;
      added.push(stamped);
    }
    return added;
  }

  /** Drop unidentified rows once the same content is present under a venue id. Venue rows stay. */
  function reconcileLegacyAgainstVenue(entry) {
    if (!entry.legacy.length || !entry.byId.size) return 0;
    const venueCounts = countByFingerprint([...entry.byId.values()]);
    /** @type {Map<string, number>} */
    const used = new Map();
    /** @type {object[]} */
    const kept = [];
    let removed = 0;
    for (const row of entry.legacy) {
      if (!canReconcile(row)) {
        kept.push(row);
        continue;
      }
      const fp = reconcileFingerprint(row);
      const already = used.get(fp) || 0;
      if (already < (venueCounts.get(fp) || 0)) {
        used.set(fp, already + 1);
        removed += 1;
        continue;
      }
      kept.push(row);
    }
    entry.legacy = kept;
    return removed;
  }

  function applyBatch(datasetId, incoming, options = {}) {
    const entry = getOrThrow(datasetId);
    const started = Date.now();
    entry.metrics.applyCalls += 1;
    /** @type {LiveTradeDatasetApplyResult} */
    const result = {
      changed: false,
      revision: entry.revision,
      added: 0,
      updated: 0,
      reordered: false,
      addedIds: [],
      deltaRows: [],
      metrics: entry.metrics,
      visibleInvalidateFrom: 0,
      visibleInvalidateTo: -1,
    };

    // Collapse same venue id inside the batch (last wins). Unidentified rows are not collapsed.
    const { batch } = dedupeBatchByTradeId(incoming);
    if (!batch.length) {
      entry.metrics.lastApplyMs = Date.now() - started;
      return result;
    }

    /** @type {object[]} */
    const venueBatch = [];
    /** @type {object[]} */
    const unidentified = [];
    for (const row of batch) {
      if (venueTradeId(row)) venueBatch.push(row);
      else unidentified.push(row);
    }

    const headTime = headTimeOf(entry);
    /** @type {object[]} */
    const brandNew = [];
    /** @type {object[]} */
    const updates = [];
    let needsFullReorder = false;

    for (const row of venueBatch) {
      entry.metrics.rowsScanned += 1;
      const prior = entry.byId.get(row.trade_id);
      if (!prior) {
        brandNew.push(row);
        if (tradeTimeMs(row) < headTime) needsFullReorder = true;
        continue;
      }
      if (rowFingerprint(prior) === rowFingerprint(row)) continue;
      updates.push(row);
      if (tradeTimeMs(row) !== tradeTimeMs(prior)) needsFullReorder = true;
    }

    const legacyTouched = unidentified.length > 0 || entry.legacy.length > 0;
    if (!brandNew.length && !updates.length && !unidentified.length) {
      entry.metrics.duplicateBatches += 1;
      entry.metrics.lastApplyMs = Date.now() - started;
      return result;
    }

    // Fast path: venue-only inserts, no unidentified rows on the tape.
    if (!legacyTouched && !updates.length && !needsFullReorder && brandNew.length) {
      brandNew.sort(compareNewestFirst);
      for (const row of brandNew) {
        entry.byId.set(row.trade_id, row);
        entry.metrics.rowsCopied += 1;
      }
      entry.segments.unshift(brandNew);
      entry.flatCache = null;
      entry.flatRevision = -1;
      entry.revision += 1;
      result.changed = true;
      result.revision = entry.revision;
      result.added = brandNew.length;
      result.addedIds = brandNew.map((row) => row.trade_id);
      result.deltaRows = brandNew;
      result.reordered = false;
      result.visibleInvalidateFrom = 0;
      result.visibleInvalidateTo = Math.max(0, brandNew.length);
      entry.lastDelta = {
        revision: result.revision,
        added: result.added,
        updated: result.updated,
        reordered: false,
        addedIds: result.addedIds,
        deltaRows: result.deltaRows,
      };
      if (!options.seed) notify(entry, { type: "rows", datasetId: entry.id, ...result });
      entry.metrics.lastApplyMs = Date.now() - started;
      entry.metrics.workerPayloadBytes = 0;
      return result;
    }

    /** @type {object[]} */
    const deltaRows = [];
    for (const row of updates) {
      const merged = { ...(entry.byId.get(row.trade_id) || {}), ...row, trade_id: row.trade_id };
      entry.byId.set(row.trade_id, merged);
      entry.metrics.rowsCopied += 1;
      result.updated += 1;
      deltaRows.push(merged);
    }
    for (const row of brandNew) {
      entry.byId.set(row.trade_id, row);
      entry.metrics.rowsCopied += 1;
      result.added += 1;
      result.addedIds.push(row.trade_id);
      deltaRows.push(row);
    }
    const legacyAdded = addLegacyRows(entry, unidentified);
    const reconciled = reconcileLegacyAgainstVenue(entry);
    if (!brandNew.length && !updates.length && !legacyAdded.length && !reconciled) {
      entry.metrics.duplicateBatches += 1;
      entry.metrics.lastApplyMs = Date.now() - started;
      return result;
    }
    for (const row of legacyAdded) {
      result.added += 1;
      result.addedIds.push(row.trade_id);
      deltaRows.push(row);
    }
    const next = rebuildVisible(entry);
    entry.revision += 1;
    entry.flatRevision = entry.revision;
    result.changed = true;
    result.revision = entry.revision;
    result.reordered = true;
    result.deltaRows = deltaRows;
    result.visibleInvalidateFrom = 0;
    result.visibleInvalidateTo = Math.max(0, next.length - 1);
    entry.lastDelta = {
      revision: result.revision,
      added: result.added,
      updated: result.updated,
      reordered: true,
      addedIds: result.addedIds,
      deltaRows: result.deltaRows,
    };
    if (!options.seed) notify(entry, { type: "rows", datasetId: entry.id, ...result });
    entry.metrics.lastApplyMs = Date.now() - started;
    entry.metrics.workerPayloadBytes = 0;
    return result;
  }

  /**
   * Connection / freshness — separate from data revision.
   * @param {string} datasetId
   * @param {{ connection?: string, freshness?: string }} status
   */
  function setStatus(datasetId, status) {
    const entry = getOrThrow(datasetId);
    const next = {
      connection: status?.connection != null ? String(status.connection) : entry.status.connection,
      freshness: status?.freshness != null ? String(status.freshness) : entry.status.freshness,
    };
    if (next.connection === entry.status.connection && next.freshness === entry.status.freshness) return;
    entry.status = next;
    notify(entry, { type: "status", datasetId: entry.id, status: next, revision: entry.revision });
  }

  function getDataset(datasetId) {
    const id = String(datasetId || "").trim();
    return datasets.get(id) || null;
  }

  function getRevision(datasetId) {
    return getDataset(datasetId)?.revision ?? 0;
  }

  /**
   * Flattened newest-first tape (lazy, cached per revision).
   * Prefer getRowAt / getVisibleSlice on the live poll path — full reads are for
   * save / export / exceptional rebuilds.
   */
  function getRows(datasetId) {
    const entry = getDataset(datasetId);
    if (!entry) return null;
    entry.metrics.fullReads += 1;
    return flattenSegments(entry);
  }

  /** Indexed read without flattening the whole tape. */
  function getRowAt(datasetId, index) {
    const entry = getDataset(datasetId);
    if (!entry) return null;
    let i = Math.floor(Number(index));
    if (!Number.isFinite(i) || i < 0) return null;
    const segments = Array.isArray(entry.segments) ? entry.segments : [];
    for (const seg of segments) {
      if (!seg?.length) continue;
      if (i < seg.length) return seg[i];
      i -= seg.length;
    }
    return null;
  }

  /** Visible band without building a full flat array. */
  function getVisibleSlice(datasetId, start, endExclusive) {
    const from = Math.max(0, Math.floor(Number(start) || 0));
    const to = Math.max(from, Math.floor(Number(endExclusive) || 0));
    /** @type {object[]} */
    const out = [];
    for (let i = from; i < to; i += 1) {
      const row = getRowAt(datasetId, i);
      if (!row) break;
      out.push(row);
    }
    return out;
  }

  function getStatus(datasetId) {
    return getDataset(datasetId)?.status || null;
  }

  function getMetrics(datasetId) {
    return getDataset(datasetId)?.metrics || emptyMetrics();
  }

  function getSource(datasetId) {
    return getDataset(datasetId)?.source || null;
  }

  /** Last successful apply delta (for grid/chart hot paths). */
  function getLastDelta(datasetId) {
    return getDataset(datasetId)?.lastDelta || null;
  }

  function selectQuantityTotal(datasetId) {
    const entry = getDataset(datasetId);
    if (!entry) return 0;
    // Authoritative live total: unidentified saved rows stay out until a venue id reconciles them.
    let total = 0;
    for (const row of entry.byId.values()) total += quantityOf(row);
    return total;
  }

  function selectAuthoritativeCount(datasetId) {
    return getDataset(datasetId)?.byId.size ?? 0;
  }

  function selectTradeIds(datasetId) {
    const entry = getDataset(datasetId);
    if (!entry) return [];
    return [...entry.byId.keys()];
  }

  /**
   * @param {string} datasetId
   * @param {(event: object) => void} listener
   */
  function subscribe(datasetId, listener) {
    const entry = getOrThrow(datasetId);
    entry.listeners.add(listener);
    return () => entry.listeners.delete(listener);
  }

  function clearDataset(datasetId) {
    datasets.delete(String(datasetId || "").trim());
  }

  function clearAll() {
    datasets.clear();
  }

  function listDatasetIds() {
    return [...datasets.keys()];
  }

  return {
    ensureDataset,
    applyBatch,
    reconcileMissingByTradeId,
    setStatus,
    getDataset,
    getRevision,
    getRows,
    getRowAt,
    getVisibleSlice,
    getStatus,
    getMetrics,
    getSource,
    getLastDelta,
    subscribe,
    clearDataset,
    clearAll,
    listDatasetIds,
    selectCount: (datasetId) => {
      const entry = getDataset(datasetId);
      if (!entry) return 0;
      return entry.byId.size + entry.legacy.length;
    },
    selectAuthoritativeCount,
    selectQuantityTotal,
    selectTradeIds,
    hasTradeId: (datasetId, tradeId) => {
      const entry = getDataset(datasetId);
      const tid = String(tradeId || "").trim();
      return Boolean(entry && tid && entry.byId.has(tid));
    },
  };
}

/** Process-wide store used by Place / poll / sheet / chart bindings. */
export const liveTradeDatasetStore = createLiveTradeDatasetStore();
