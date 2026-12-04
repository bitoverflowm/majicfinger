/**
 * P2/P4 display cutover — Formualizer computed values for calc / blank sheets.
 *
 * Glide stays sync: paint reads a cache; async hydrate/recalc fills the cache
 * and callers damage cells via onReady.
 *
 * P4: when only live tape rows change, scheduleSheetFormulaDisplay routes to
 * incremental patch + live/hot refresh instead of full-workbook rehydrate.
 */

import { formatCalculationDisplay, isCalculationSheet } from "@/lib/calculationSheet";
import { isSheetFormulaRuntimeEnabled, SHEET_FORMULA_RUNTIME_FLAG } from "./flag.js";
import {
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  formulaHasWhereSugar,
  getCellFormulaRecalcMode,
} from "./formulaModes.js";
import { listFormulaCells } from "./shadow.js";
import { getSharedSheetFormulaRuntime, resetSharedSheetFormulaRuntimeForTests } from "./sharedRuntime.js";

/**
 * @typedef {{
 *   value: unknown,
 *   display: string,
 *   error: string,
 *   formula: string,
 *   mode: import('./formulaModes.js').FormulaRecalcMode,
 *   whereGap?: boolean,
 * }} FormulaDisplayEntry
 */

/** @type {Map<string, FormulaDisplayEntry>} */
const displayCache = new Map();

let displaySeq = 0;
let displayTimer = null;
let lastWorkbookFingerprint = "";
/** @type {string} */
let lastStructureFingerprint = "";
/** @type {import('./hydrate.js').FormulaSheet[] | null} */
let lastDisplaySheets = null;

function cacheKey(sheetId, col, row) {
  return `${sheetId}:${col},${row}`;
}

/** Test helper — expose the paint cache for incremental refresh. */
export function getFormulaDisplayCacheForTests() {
  return displayCache;
}

/**
 * Flag-gated cutover for Function-dock / blank Add-data Glide sheets.
 * Live `records` sheets stay on columnFormula until P4.
 *
 * @param {unknown} block
 */
export function shouldUseSheetFormulaDisplay(block) {
  if (!isSheetFormulaRuntimeEnabled()) return false;
  if (!block || typeof block !== "object") return false;
  const sheet = /** @type {{ type?: string, records?: unknown[], role?: string, cells?: unknown }} */ (block);
  if (sheet.type !== "sheet") return false;
  if (Array.isArray(sheet.records) && sheet.records.length > 0) return false;
  // Calculation role or sparse blank cells sheet (Add data sheet).
  if (isCalculationSheet(sheet) || sheet.role === "calculation") return true;
  return sheet.cells != null || Array.isArray(/** @type {{ columns?: unknown }} */ (sheet).columns);
}

/**
 * Sync paint helper — returns cached Formualizer display, or null to fall back.
 *
 * @param {string} sheetId
 * @param {number} col
 * @param {number} row
 * @returns {FormulaDisplayEntry | null}
 */
export function getCachedFormulaDisplay(sheetId, col, row) {
  if (!isSheetFormulaRuntimeEnabled()) return null;
  return displayCache.get(cacheKey(String(sheetId), col, row)) || null;
}

/**
 * @param {string} sheetId
 * @param {number} col
 * @param {number} row
 */
export function clearCachedFormulaDisplay(sheetId, col, row) {
  displayCache.delete(cacheKey(String(sheetId), col, row));
}

function fingerprintSheets(sheets) {
  try {
    return JSON.stringify(
      (sheets || []).map((sheet) => ({
        id: sheet?.id,
        title: sheet?.title,
        role: sheet?.role,
        columns: (sheet?.columns || []).map((column) => ({ id: column?.id, title: column?.title })),
        rows: sheet?.rows,
      })),
    );
  } catch {
    return String(Date.now());
  }
}

function fingerprintModes(modesBySheetId) {
  try {
    return JSON.stringify(modesBySheetId || {});
  } catch {
    return "";
  }
}

/**
 * Evaluate formula cells into a display map (Node + browser).
 *
 * Snapshot cells keep prior values when formula text is unchanged and the workbook
 * only changed for live dirtying. Live cells always refresh after hydrate.
 *
 * @param {{
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetIds?: string[],
 *   formulaModesBySheetId?: Record<string, Record<string, string>>,
 *   runtime?: Awaited<ReturnType<typeof import('./index.js').createSheetFormulaRuntime>>,
 *   force?: boolean,
 *   mode?: 'node' | 'browser',
 *   priorCache?: Map<string, FormulaDisplayEntry>,
 * }} options
 */
export async function buildSheetFormulaDisplayMap(options = {}) {
  if (!isSheetFormulaRuntimeEnabled() && options.force !== true) {
    return {
      enabled: false,
      reason: `set ${SHEET_FORMULA_RUNTIME_FLAG}=1`,
      entries: /** @type {Array<FormulaDisplayEntry & { sheetId: string, col: number, row: number }>} */ ([]),
      skippedWhere: 0,
      liveCount: 0,
      snapshotCount: 0,
    };
  }

  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  const filterIds = options.sheetIds?.length ? new Set(options.sheetIds.map(String)) : null;
  const modesBySheet = options.formulaModesBySheetId || {};
  const prior = options.priorCache || displayCache;

  let runtime = options.runtime || null;
  let ownsRuntime = false;
  if (!runtime) {
    // Node tests get an ephemeral engine; browser cutover reuses the shared Worker.
    if (options.mode === "node") {
      const { createSheetFormulaRuntime } = await import("./index.js");
      runtime = await createSheetFormulaRuntime({ mode: "node", force: true });
      ownsRuntime = true;
    } else {
      runtime = await getSharedSheetFormulaRuntime({ force: true });
    }
  }

  try {
    await runtime.loadFromSheets(sheets);

    /** @type {Array<FormulaDisplayEntry & { sheetId: string, col: number, row: number }>} */
    const entries = [];
    let skippedWhere = 0;
    let liveCount = 0;
    let snapshotCount = 0;

    for (const sheet of sheets) {
      const sheetId = String(sheet?.id || "");
      if (!sheetId) continue;
      if (filterIds && !filterIds.has(sheetId)) continue;
      const modes = modesBySheet[sheetId] || {};
      const cells = listFormulaCells(sheet);

      for (const cell of cells) {
        if (formulaHasWhereSugar(cell.formula)) {
          skippedWhere += 1;
          // WHERE stays on columnFormula — drop any stale Formualizer cache entry.
          prior.delete(cacheKey(sheetId, cell.col, cell.row));
          continue;
        }

        const mode = getCellFormulaRecalcMode(modes, cell.col, cell.row, FORMULA_RECALC_LIVE);
        const key = cacheKey(sheetId, cell.col, cell.row);
        const previous = prior.get(key);

        if (
          mode === FORMULA_RECALC_SNAPSHOT &&
          previous &&
          previous.formula === cell.formula &&
          !previous.whereGap &&
          previous.error === "" &&
          previous.mode === FORMULA_RECALC_SNAPSHOT
        ) {
          // Snapshot: do not subscribe to live dirtying — keep prior computed value.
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
          snapshotCount += 1;
          continue;
        }

        if (mode === FORMULA_RECALC_LIVE) {
          runtime.markDirty({ sheetId, col: cell.col, row: cell.row });
          liveCount += 1;
        } else {
          snapshotCount += 1;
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
      await runtime.recalc({ all: true });
    }

    return {
      enabled: true,
      entries,
      skippedWhere,
      liveCount,
      snapshotCount,
      mode: runtime.mode,
    };
  } finally {
    if (ownsRuntime) await runtime.dispose();
  }
}

/**
 * Apply evaluated entries into the module display cache.
 * @param {Array<FormulaDisplayEntry & { sheetId: string, col: number, row: number }>} entries
 */
export function applyFormulaDisplayEntries(entries) {
  /** @type {Array<{ sheetId: string, col: number, row: number }>} */
  const updated = [];
  for (const entry of entries || []) {
    const key = cacheKey(entry.sheetId, entry.col, entry.row);
    const prior = displayCache.get(key);
    displayCache.set(key, {
      value: entry.value,
      display: entry.display,
      error: entry.error || "",
      formula: entry.formula,
      mode: entry.mode || FORMULA_RECALC_LIVE,
      ...(entry.whereGap ? { whereGap: true } : {}),
    });
    if (
      !prior ||
      prior.display !== entry.display ||
      prior.error !== (entry.error || "") ||
      prior.formula !== entry.formula ||
      prior.mode !== entry.mode
    ) {
      updated.push({ sheetId: entry.sheetId, col: entry.col, row: entry.row });
    }
  }
  return updated;
}

/**
 * Browser debounce: hydrate Formualizer and refresh the paint cache.
 * When only live record bodies change (P4), patch rows + refresh live/hot
 * dependents instead of loadFromSheets on every trade.
 *
 * @param {{
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetId?: string,
 *   formulaModesBySheetId?: Record<string, Record<string, string>>,
 *   debounceMs?: number,
 *   onReady?: (updated: Array<{ sheetId: string, col: number, row: number }>, meta?: { incremental?: boolean }) => void,
 *   force?: boolean,
 *   forceFull?: boolean,
 * }} options
 */
export function scheduleSheetFormulaDisplay(options = {}) {
  if (!isSheetFormulaRuntimeEnabled() && options.force !== true) {
    return { scheduled: false, reason: `set ${SHEET_FORMULA_RUNTIME_FLAG}=1` };
  }
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  if (!sheets.length) return { scheduled: false, reason: "no sheets" };

  const sheetIds = options.sheetId ? [String(options.sheetId)] : sheets.map((sheet) => String(sheet.id));
  const fingerprint = `${fingerprintSheets(sheets)}|${fingerprintModes(options.formulaModesBySheetId)}|${sheetIds.join(",")}`;
  if (fingerprint === lastWorkbookFingerprint && displayCache.size > 0 && options.force !== true) {
    return { scheduled: false, reason: "unchanged" };
  }

  const debounceMs = Number.isFinite(options.debounceMs) ? Math.max(0, options.debounceMs) : 80;
  const seq = ++displaySeq;
  if (displayTimer) clearTimeout(displayTimer);

  displayTimer = setTimeout(() => {
    displayTimer = null;
    void (async () => {
      try {
        const runtime = await getSharedSheetFormulaRuntime({ force: true });
        if (seq !== displaySeq) return;

        const {
          fingerprintWorkbookStructure,
          applyLiveIncrementalRecalc,
        } = await import("./liveIncremental.js");
        const structure = `${fingerprintWorkbookStructure(sheets)}|${fingerprintModes(options.formulaModesBySheetId)}|${sheetIds.join(",")}`;
        const canIncremental =
          options.forceFull !== true &&
          lastDisplaySheets &&
          structure === lastStructureFingerprint &&
          displayCache.size > 0;

        let report;
        let incremental = false;
        if (canIncremental) {
          report = await applyLiveIncrementalRecalc({
            runtime,
            previousSheets: lastDisplaySheets,
            sheets,
            sheetIds,
            formulaModesBySheetId: options.formulaModesBySheetId,
            priorCache: displayCache,
          });
          incremental = true;
        } else {
          report = await buildSheetFormulaDisplayMap({
            sheets,
            sheetIds,
            formulaModesBySheetId: options.formulaModesBySheetId,
            runtime,
            force: true,
          });
        }
        if (seq !== displaySeq) return;
        lastWorkbookFingerprint = fingerprint;
        lastStructureFingerprint = structure;
        lastDisplaySheets = sheets;
        const updated = applyFormulaDisplayEntries(report.entries || []);
        options.onReady?.(updated, { incremental });
      } catch (err) {
        console.warn(
          `[sheetFormulaDisplay] refresh failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    })();
  }, debounceMs);

  return { scheduled: true, sheetIds };
}

/** Test helper. */
export async function resetSheetFormulaDisplayForTests() {
  displaySeq += 1;
  if (displayTimer) {
    clearTimeout(displayTimer);
    displayTimer = null;
  }
  displayCache.clear();
  lastWorkbookFingerprint = "";
  lastStructureFingerprint = "";
  lastDisplaySheets = null;
  await resetSharedSheetFormulaRuntimeForTests();
}
