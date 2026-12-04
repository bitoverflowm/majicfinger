/**
 * P4 — live incremental formula recalc.
 *
 * On Kalshi / Polymarket append/prepend (and related transports), patch only the
 * changed live sheet rows into the Formualizer workbook, dirty dependents, and
 * refresh live/hot formula cells. Snapshot/static cells keep their prior values.
 * WHERE sugar stays on the columnFormula compatibility path.
 *
 * Does not write Mongo; persist hygiene stays with existing persistRows / Save.
 */

import { formatCalculationDisplay } from "@/lib/calculationSheet";
import { isSheetFormulaRuntimeEnabled, SHEET_FORMULA_RUNTIME_FLAG } from "./flag.js";
import {
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  formulaHasWhereSugar,
  getCellFormulaRecalcMode,
} from "./formulaModes.js";
import { coerceLycheeCellInput } from "./normalize.js";
import { listFormulaCells } from "./shadow.js";
import { getSharedSheetFormulaRuntime, resetSharedSheetFormulaRuntimeForTests } from "./sharedRuntime.js";

/**
 * @typedef {'append' | 'prepend' | 'replace' | 'noop'} LiveRecordMutationKind
 */

/**
 * Classify how live records changed so we can patch instead of full-workbook reload.
 *
 * @param {unknown[]} previous
 * @param {unknown[]} next
 * @returns {{
 *   kind: LiveRecordMutationKind,
 *   addedCount: number,
 *   startRow: number,
 *   previousCount: number,
 *   nextCount: number,
 * }}
 */
export function classifyLiveRecordMutation(previous, next) {
  const prev = Array.isArray(previous) ? previous : [];
  const curr = Array.isArray(next) ? next : [];
  const previousCount = prev.length;
  const nextCount = curr.length;
  if (previousCount === nextCount && rowsShallowEqual(prev, curr)) {
    return { kind: "noop", addedCount: 0, startRow: 0, previousCount, nextCount };
  }
  if (previousCount === 0) {
    return {
      kind: nextCount ? "replace" : "noop",
      addedCount: nextCount,
      startRow: 0,
      previousCount,
      nextCount,
    };
  }
  if (nextCount === 0) {
    return { kind: "replace", addedCount: 0, startRow: 0, previousCount, nextCount };
  }

  // Append: previous rows stay a prefix of next (Kalshi-style tail append).
  if (nextCount > previousCount && rowsShallowEqual(prev, curr.slice(0, previousCount))) {
    return {
      kind: "append",
      addedCount: nextCount - previousCount,
      startRow: previousCount,
      previousCount,
      nextCount,
    };
  }

  // Prepend: previous rows stay a suffix of next (Polymarket newest-first trades).
  if (nextCount > previousCount && rowsShallowEqual(prev, curr.slice(nextCount - previousCount))) {
    return {
      kind: "prepend",
      addedCount: nextCount - previousCount,
      startRow: 0,
      previousCount,
      nextCount,
    };
  }

  return { kind: "replace", addedCount: Math.max(0, nextCount - previousCount), startRow: 0, previousCount, nextCount };
}

function rowsShallowEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === b[i]) continue;
    if (!a[i] || !b[i] || typeof a[i] !== "object" || typeof b[i] !== "object") return false;
    // Identity / trade keys first — live transports reuse object refs when unchanged.
    if (rowIdentity(a[i]) && rowIdentity(a[i]) === rowIdentity(b[i])) continue;
    if (!recordValuesEqual(a[i], b[i])) return false;
  }
  return true;
}

function rowIdentity(row) {
  if (!row || typeof row !== "object") return "";
  const id =
    row.trade_id ||
    row.transaction_hash ||
    row.id ||
    "";
  return String(id || "").trim();
}

function recordValuesEqual(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys) {
    if (String(a?.[key] ?? "") !== String(b?.[key] ?? "")) return false;
  }
  return true;
}

/**
 * Compact fingerprint for live tape changes (length + head identity).
 * @param {unknown[]} records
 */
export function liveRecordsFingerprint(records) {
  const list = Array.isArray(records) ? records : [];
  if (!list.length) return "0";
  const head = list[0] || {};
  const headKey = [
    head.trade_id,
    head.transaction_hash,
    head.observed_at,
    head.created_time,
    head.timestamp,
    head.price ?? head.yes_price_dollars ?? head.yes_price,
    head.size ?? head.count_fp,
  ]
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join("|");
  const tail = list[list.length - 1] || {};
  const tailKey = rowIdentity(tail) || String(tail.price ?? tail.size ?? "");
  return `${list.length}:${headKey}:${tailKey}`;
}

/**
 * Overlay realtime session records onto formula-sheet rows (in memory only).
 * Does not mutate Mongo / persistRows.
 *
 * @param {import('./hydrate.js').FormulaSheet[]} sheets
 * @param {Record<string, { liveRecords?: unknown[] }> | null | undefined} realtimeById
 * @returns {import('./hydrate.js').FormulaSheet[]}
 */
export function overlayLiveRecordsOntoFormulaSheets(sheets, realtimeById) {
  const sessions = realtimeById && typeof realtimeById === "object" ? realtimeById : null;
  if (!sessions) return Array.isArray(sheets) ? sheets : [];
  const bySheetId = new Map();
  for (const [key, session] of Object.entries(sessions)) {
    if (!session || !Array.isArray(session.liveRecords) || !session.liveRecords.length) continue;
    const sheetId = String(key).includes(":") ? String(key).slice(String(key).indexOf(":") + 1) : String(key);
    if (!sheetId) continue;
    bySheetId.set(sheetId, session.liveRecords);
  }
  if (!bySheetId.size) return Array.isArray(sheets) ? sheets : [];
  return (sheets || []).map((sheet) => {
    const id = String(sheet?.id || "");
    const live = id ? bySheetId.get(id) : null;
    if (!live) return sheet;
    return { ...sheet, rows: live };
  });
}

/**
 * Structure fingerprint — formulas / columns / titles. Live row bodies are excluded
 * so appends do not force a full-workbook rehydrate storm.
 *
 * @param {import('./hydrate.js').FormulaSheet[]} sheets
 */
export function fingerprintWorkbookStructure(sheets) {
  try {
    return JSON.stringify(
      (sheets || []).map((sheet) => {
        const formulas = listFormulaCells(sheet);
        const base = {
          id: sheet?.id,
          title: sheet?.title,
          role: sheet?.role,
          columns: (sheet?.columns || []).map((column) => ({ id: column?.id, title: column?.title })),
          formulas: formulas.map((cell) => `${cell.col},${cell.row}:${cell.formula}`),
        };
        // Calc / blank sheets: literals are structure (edits force full hydrate).
        // Live tapes (no formulas): row bodies stay on fingerprintLiveSheetData.
        if (!formulas.length) return base;
        return {
          ...base,
          literals: (sheet?.rows || []).map((row) => {
            const out = {};
            for (const column of sheet?.columns || []) {
              const id = column?.id;
              if (!id) continue;
              const raw = row?.[id];
              if (raw == null || raw === "") continue;
              if (String(raw).trim().startsWith("=")) continue;
              out[id] = raw;
            }
            return out;
          }),
        };
      }),
    );
  } catch {
    return String(Date.now());
  }
}

/**
 * Data fingerprint for live record bodies (not formula text).
 * @param {import('./hydrate.js').FormulaSheet[]} sheets
 */
export function fingerprintLiveSheetData(sheets) {
  try {
    return (sheets || [])
      .map((sheet) => `${sheet?.id}:${liveRecordsFingerprint(sheet?.rows || [])}`)
      .join("|");
  } catch {
    return String(Date.now());
  }
}

/**
 * Build a dense value grid for Formualizer setValues (1-based writer elsewhere).
 * Empty cells become null so prior values clear on replace/prepend shrink.
 *
 * @param {Array<{ id?: string }>} columns
 * @param {Array<Record<string, unknown>>} rows
 * @returns {Array<Array<string | number | boolean | null>>}
 */
export function recordsToValueGrid(columns, rows) {
  const cols = Array.isArray(columns) ? columns : [];
  const list = Array.isArray(rows) ? rows : [];
  return list.map((record) =>
    cols.map((column) => {
      const id = column?.id;
      if (!id) return null;
      const input = coerceLycheeCellInput(record?.[id]);
      if (input.kind === "empty") return null;
      if (input.kind === "formula") return null; // live tapes are values; formulas stay on hydrate path
      return input.value;
    }),
  );
}

/**
 * Patch one live sheet's rows into an already-hydrated runtime without loadFromSheets.
 *
 * @param {Awaited<ReturnType<typeof import('./index.js').createSheetFormulaRuntime>>} runtime
 * @param {{
 *   sheetId: string,
 *   columns: Array<{ id?: string, title?: string }>,
 *   previousRows?: unknown[],
 *   nextRows: unknown[],
 * }} options
 */
export async function applyLiveSheetRowPatch(runtime, options) {
  const sheetId = String(options.sheetId || "");
  const columns = Array.isArray(options.columns) ? options.columns : [];
  const previousRows = Array.isArray(options.previousRows) ? options.previousRows : [];
  const nextRows = Array.isArray(options.nextRows) ? options.nextRows : [];
  const mutation = classifyLiveRecordMutation(previousRows, nextRows);

  if (mutation.kind === "noop") {
    return { ...mutation, wroteCells: 0, clearedCells: 0, fullSheetRewrite: false };
  }

  if (!sheetId) {
    throw new Error("applyLiveSheetRowPatch: sheetId is required");
  }
  if (!columns.length) {
    return { ...mutation, wroteCells: 0, clearedCells: 0, fullSheetRewrite: false };
  }

  // Append: write only the new tail rows (cheap for Kalshi-style feeds).
  if (mutation.kind === "append") {
    const added = nextRows.slice(mutation.startRow);
    const grid = recordsToValueGrid(columns, added);
    const wrote = await runtime.writeSheetValues({
      sheetId,
      startRow: mutation.startRow,
      values: grid,
      dirtyColumns: true,
    });
    return {
      ...mutation,
      wroteCells: wrote.wroteCells,
      clearedCells: 0,
      fullSheetRewrite: false,
    };
  }

  // Prepend / replace: rewrite the sheet value rectangle; clear surplus rows when shrunk.
  const grid = recordsToValueGrid(columns, nextRows);
  const clearThroughRow =
    mutation.previousCount > mutation.nextCount ? mutation.previousCount - 1 : undefined;
  const wrote = await runtime.writeSheetValues({
    sheetId,
    startRow: 0,
    values: grid,
    clearThroughRow,
    dirtyColumns: true,
  });
  return {
    ...mutation,
    wroteCells: wrote.wroteCells,
    clearedCells: wrote.clearedCells,
    fullSheetRewrite: true,
  };
}

/**
 * After live rows are patched, refresh only live/hot formula display entries.
 * Snapshot cells with unchanged formula text keep their prior computed value.
 *
 * @param {{
 *   runtime: Awaited<ReturnType<typeof import('./index.js').createSheetFormulaRuntime>>,
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetIds?: string[],
 *   formulaModesBySheetId?: Record<string, Record<string, string>>,
 *   priorCache?: Map<string, import('./display.js').FormulaDisplayEntry>,
 * }} options
 */
export async function refreshLiveFormulaDisplays(options = {}) {
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  const filterIds = options.sheetIds?.length ? new Set(options.sheetIds.map(String)) : null;
  const modesBySheet = options.formulaModesBySheetId || {};
  const prior = options.priorCache || new Map();
  const runtime = options.runtime;
  if (!runtime) {
    throw new Error("refreshLiveFormulaDisplays: runtime is required");
  }

  await runtime.recalc({ all: false });

  /** @type {Array<import('./display.js').FormulaDisplayEntry & { sheetId: string, col: number, row: number }>} */
  const entries = [];
  let skippedWhere = 0;
  let liveCount = 0;
  let snapshotSkipped = 0;
  let snapshotRefreshed = 0;

  for (const sheet of sheets) {
    const sheetId = String(sheet?.id || "");
    if (!sheetId) continue;
    if (filterIds && !filterIds.has(sheetId)) continue;
    const modes = modesBySheet[sheetId] || {};
    const cells = listFormulaCells(sheet);

    for (const cell of cells) {
      if (formulaHasWhereSugar(cell.formula)) {
        skippedWhere += 1;
        continue;
      }

      const mode = getCellFormulaRecalcMode(modes, cell.col, cell.row, FORMULA_RECALC_LIVE);
      const key = `${sheetId}:${cell.col},${cell.row}`;
      const previous = prior.get(key);

      if (
        mode === FORMULA_RECALC_SNAPSHOT &&
        previous &&
        previous.formula === cell.formula &&
        !previous.whereGap &&
        previous.error === "" &&
        previous.mode === FORMULA_RECALC_SNAPSHOT
      ) {
        entries.push({
          sheetId,
          col: cell.col,
          row: cell.row,
          value: previous.value,
          display: previous.display,
          error: previous.error,
          formula: cell.formula,
          mode: FORMULA_RECALC_SNAPSHOT,
        });
        snapshotSkipped += 1;
        continue;
      }

      if (mode === FORMULA_RECALC_LIVE) {
        runtime.markDirty({ sheetId, col: cell.col, row: cell.row });
        liveCount += 1;
      } else {
        snapshotRefreshed += 1;
      }

      const result = await runtime.getDisplay(sheetId, cell.col, cell.row);
      const error = String(result?.error || "");
      const value = error ? null : result?.value;
      entries.push({
        sheetId,
        col: cell.col,
        row: cell.row,
        value,
        display: error ? cell.formula : formatCalculationDisplay(value),
        error,
        formula: cell.formula,
        mode,
      });
    }
  }

  if (liveCount > 0) {
    await runtime.recalc({ all: false });
  }

  return {
    enabled: true,
    incremental: true,
    entries,
    skippedWhere,
    liveCount,
    snapshotSkipped,
    snapshotRefreshed,
    mode: runtime.mode,
  };
}

/**
 * Apply live record mutations across sheets that changed, then refresh live formulas.
 *
 * @param {{
 *   runtime: Awaited<ReturnType<typeof import('./index.js').createSheetFormulaRuntime>>,
 *   previousSheets?: import('./hydrate.js').FormulaSheet[],
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetIds?: string[],
 *   formulaModesBySheetId?: Record<string, Record<string, string>>,
 *   priorCache?: Map<string, import('./display.js').FormulaDisplayEntry>,
 * }} options
 */
export async function applyLiveIncrementalRecalc(options = {}) {
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  const previousSheets = Array.isArray(options.previousSheets) ? options.previousSheets : [];
  const prevById = new Map(previousSheets.map((sheet) => [String(sheet?.id || ""), sheet]));
  /** @type {Array<ReturnType<typeof classifyLiveRecordMutation> & { sheetId: string, fullSheetRewrite?: boolean, wroteCells?: number }>} */
  const mutations = [];

  for (const sheet of sheets) {
    const sheetId = String(sheet?.id || "");
    if (!sheetId) continue;
    // Only patch sheets that look like live record tapes (no formula cells of their own).
    const formulas = listFormulaCells(sheet);
    if (formulas.length) continue;
    const prev = prevById.get(sheetId);
    const previousRows = Array.isArray(prev?.rows) ? prev.rows : [];
    const nextRows = Array.isArray(sheet?.rows) ? sheet.rows : [];
    if (!previousRows.length && !nextRows.length) continue;
    const mutation = await applyLiveSheetRowPatch(options.runtime, {
      sheetId,
      columns: sheet.columns || [],
      previousRows,
      nextRows,
    });
    if (mutation.kind !== "noop") {
      mutations.push({ sheetId, ...mutation });
    }
  }

  const display = await refreshLiveFormulaDisplays({
    runtime: options.runtime,
    sheets,
    sheetIds: options.sheetIds,
    formulaModesBySheetId: options.formulaModesBySheetId,
    priorCache: options.priorCache,
  });

  return {
    ...display,
    mutations,
    patchedSheets: mutations.length,
  };
}

/** @type {import('./hydrate.js').FormulaSheet[] | null} */
let lastIncrementalSheets = null;
/** @type {string} */
let lastStructureFingerprint = "";
/** @type {string} */
let lastDataFingerprint = "";
let liveTimer = null;
let liveSeq = 0;

/**
 * Browser debounce: incremental live dirty/recalc when only tape rows changed.
 * Falls back to full display rebuild when workbook structure/formulas change.
 *
 * @param {{
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetId?: string,
 *   formulaModesBySheetId?: Record<string, Record<string, string>>,
 *   debounceMs?: number,
 *   onReady?: (updated: Array<{ sheetId: string, col: number, row: number }>, meta?: { incremental: boolean }) => void,
 *   force?: boolean,
 *   forceFull?: boolean,
 * }} options
 */
export function scheduleLiveFormulaIncremental(options = {}) {
  if (!isSheetFormulaRuntimeEnabled() && options.force !== true) {
    return { scheduled: false, reason: `set ${SHEET_FORMULA_RUNTIME_FLAG}=1` };
  }
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  if (!sheets.length) return { scheduled: false, reason: "no sheets" };

  const structure = fingerprintWorkbookStructure(sheets);
  const data = fingerprintLiveSheetData(sheets);
  const sheetIds = options.sheetId ? [String(options.sheetId)] : sheets.map((sheet) => String(sheet.id));

  const structureChanged = structure !== lastStructureFingerprint || options.forceFull === true;
  const dataChanged = data !== lastDataFingerprint;
  if (!structureChanged && !dataChanged && options.force !== true) {
    return { scheduled: false, reason: "unchanged" };
  }

  const debounceMs = Number.isFinite(options.debounceMs) ? Math.max(0, options.debounceMs) : 50;
  const seq = ++liveSeq;
  if (liveTimer) clearTimeout(liveTimer);

  liveTimer = setTimeout(() => {
    liveTimer = null;
    void (async () => {
      try {
        const runtime = await getSharedSheetFormulaRuntime({ force: true });
        if (seq !== liveSeq) return;

        const { buildSheetFormulaDisplayMap, applyFormulaDisplayEntries, getFormulaDisplayCacheForTests } =
          await import("./display.js");

        // Structure / first hydrate: full workbook load (display.js path).
        if (structureChanged || !lastIncrementalSheets) {
          const report = await buildSheetFormulaDisplayMap({
            sheets,
            sheetIds,
            formulaModesBySheetId: options.formulaModesBySheetId,
            runtime,
            force: true,
          });
          if (seq !== liveSeq) return;
          lastStructureFingerprint = structure;
          lastDataFingerprint = data;
          lastIncrementalSheets = sheets;
          const updated = applyFormulaDisplayEntries(report.entries || []);
          options.onReady?.(updated, { incremental: false });
          return;
        }

        // Live tape only: patch rows + refresh live/hot dependents.
        const report = await applyLiveIncrementalRecalc({
          runtime,
          previousSheets: lastIncrementalSheets,
          sheets,
          sheetIds,
          formulaModesBySheetId: options.formulaModesBySheetId,
          priorCache: getFormulaDisplayCacheForTests(),
        });
        if (seq !== liveSeq) return;
        lastDataFingerprint = data;
        lastIncrementalSheets = sheets;
        const updated = applyFormulaDisplayEntries(report.entries || []);
        options.onReady?.(updated, { incremental: true, mutations: report.mutations });
      } catch (err) {
        console.warn(
          `[sheetFormulaLive] incremental refresh failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    })();
  }, debounceMs);

  return {
    scheduled: true,
    sheetIds,
    mode: structureChanged ? "full" : "incremental",
  };
}

/** Test helper. */
export async function resetLiveFormulaIncrementalForTests() {
  liveSeq += 1;
  if (liveTimer) {
    clearTimeout(liveTimer);
    liveTimer = null;
  }
  lastIncrementalSheets = null;
  lastStructureFingerprint = "";
  lastDataFingerprint = "";
  await resetSharedSheetFormulaRuntimeForTests();
}
