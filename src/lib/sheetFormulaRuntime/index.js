/**
 * sheetFormulaRuntime — Formualizer-backed calculation adapter (P0–P4).
 *
 * - JSON / blocks remain the source of truth; this mirrors them into Formualizer.
 * - Browser: WASM in a Web Worker. Node: same API without a Worker (MCP-ready).
 * - Feature-flagged. P2 cutover paints calc/blank sheets from Formualizer when
 *   NEXT_PUBLIC_SHEET_FORMULA_RUNTIME is on; flag off keeps columnFormula display.
 * - P3 expands Lychee column-title / cross-sheet pointer refs to Excel A1 and
 *   hydrates the whole-dashboard workbook (same project, all tabs).
 * - P4 patches live append/prepend rows into the Worker workbook and refreshes
 *   only live/hot formula dependents (snapshot/static skipped).
 */

import { isSheetFormulaRuntimeEnabled, SHEET_FORMULA_RUNTIME_FLAG } from "./flag.js";
import { buildSheetIdMap, sheetsFromBlocks, sheetsFromDashboard, writeOpsForSheet } from "./hydrate.js";
import { expandLycheeFormula } from "./names.js";
import { normalizeEngineValue } from "./normalize.js";
import { formulaHasWhereSugar } from "./formulaModes.js";

export {
  isSheetFormulaRuntimeEnabled,
  isSheetFormulaShadowEnabled,
  SHEET_FORMULA_RUNTIME_FLAG,
  SHEET_FORMULA_SHADOW_FLAG,
  envFlag,
} from "./flag.js";
export { sheetsFromBlocks, sheetsFromDashboard, writeOpsForSheet } from "./hydrate.js";
export {
  expandLycheeFormula,
  columnIndexToLetters,
  quoteSheetRef,
  excelReferenceText,
} from "./names.js";
export { normalizeEngineValue, coerceLycheeCellInput } from "./normalize.js";
export {
  shadowCompareSheets,
  shadowValuesEqual,
  shadowResultsMatch,
  listFormulaCells,
  formatShadowMismatch,
  logShadowMismatches,
  sheetsForShadowCompare,
  scheduleSheetFormulaShadow,
  resetSheetFormulaShadowForTests,
} from "./shadow.js";
export {
  FORMULA_RECALC_LIVE,
  FORMULA_RECALC_SNAPSHOT,
  parseFormulaRecalcMode,
  normalizeFormulaRecalcMode,
  getCellFormulaRecalcMode,
  setCellFormulaRecalcMode,
  cleanFormulaModes,
  promptFormulaRecalcMode,
  formulaHasWhereSugar,
} from "./formulaModes.js";
export {
  shouldUseSheetFormulaDisplay,
  getCachedFormulaDisplay,
  clearCachedFormulaDisplay,
  buildSheetFormulaDisplayMap,
  applyFormulaDisplayEntries,
  scheduleSheetFormulaDisplay,
  resetSheetFormulaDisplayForTests,
  getFormulaDisplayCacheForTests,
} from "./display.js";
export {
  classifyLiveRecordMutation,
  liveRecordsFingerprint,
  overlayLiveRecordsOntoFormulaSheets,
  fingerprintWorkbookStructure,
  fingerprintLiveSheetData,
  recordsToValueGrid,
  applyLiveSheetRowPatch,
  refreshLiveFormulaDisplays,
  applyLiveIncrementalRecalc,
  scheduleLiveFormulaIncremental,
  resetLiveFormulaIncrementalForTests,
} from "./liveIncremental.js";
export { getSharedSheetFormulaRuntime, resetSharedSheetFormulaRuntimeForTests } from "./sharedRuntime.js";

/**
 * @typedef {'node' | 'browser'} SheetFormulaRuntimeMode
 */

/**
 * @param {Partial<{ mode: SheetFormulaRuntimeMode, force: boolean }>} [options]
 * @returns {SheetFormulaRuntimeMode}
 */
export function detectSheetFormulaRuntimeMode(options = {}) {
  if (options.mode === "node" || options.mode === "browser") return options.mode;
  if (typeof window !== "undefined" && typeof Worker !== "undefined") return "browser";
  return "node";
}

/**
 * @param {import('./nodeEngine.js').createNodeFormulaEngine extends Function ? Awaited<ReturnType<typeof import('./nodeEngine.js').createNodeFormulaEngine>> : never} engine
 */
function createRuntime(engine) {
  /** @type {Map<string, string>} */
  let idToName = new Map();
  /** @type {Map<string, string>} */
  let nameToId = new Map();
  /** @type {import('./hydrate.js').FormulaSheet[]} */
  let loadedSheets = [];
  /** @type {Set<string>} */
  const dirtyKeys = new Set();

  function resolveSheetName(sheetIdOrName) {
    const key = String(sheetIdOrName || "").trim();
    if (!key) throw new Error("sheetFormulaRuntime: sheet id or name is required");
    if (idToName.has(key)) return idToName.get(key);
    if (nameToId.has(key.toLowerCase())) return key;
    // Allow raw engine sheet titles that were never mapped from a block id.
    return key;
  }

  function dirtyKey(sheetName, row0, col0) {
    return `${sheetName}:${col0},${row0}`;
  }

  function expandFormulaForSheet(sheetIdOrName, formula) {
    const text = String(formula ?? "").trim();
    if (!text) return "=";
    const withEq = text.startsWith("=") ? text : `=${text}`;
    if (formulaHasWhereSugar(withEq)) return withEq;
    return expandLycheeFormula(withEq, {
      sheets: loadedSheets,
      sheetId: String(sheetIdOrName || ""),
    });
  }

  return {
    mode: engine.mode,

    /**
     * Load dashboard sheet blocks (or formulaSheetsFromBlocks output) into the workbook.
     * @param {unknown[] | { sheets?: unknown[] }} input
     */
    async loadFromBlocks(input) {
      if (input && !Array.isArray(input) && Array.isArray(input.sheets)) {
        return this.loadFromSheets(/** @type {import('./hydrate.js').FormulaSheet[]} */ (input.sheets));
      }
      // Whole-dashboard hydrate: { blocksByPage, tabOrder? }
      if (
        input &&
        !Array.isArray(input) &&
        input.blocksByPage &&
        typeof input.blocksByPage === "object"
      ) {
        const sheets = sheetsFromDashboard(input.blocksByPage, {
          tabOrder: Array.isArray(input.tabOrder) ? input.tabOrder : undefined,
        });
        return this.loadFromSheets(sheets);
      }
      const blocks = Array.isArray(input) ? input : [];
      const looksLikeFormulaSheets =
        blocks.length > 0 &&
        blocks.every(
          (item) =>
            item &&
            typeof item === "object" &&
            /** @type {{ type?: string }} */ (item).type !== "sheet" &&
            Array.isArray(/** @type {{ columns?: unknown }} */ (item).columns) &&
            Array.isArray(/** @type {{ rows?: unknown }} */ (item).rows),
        );
      const sheets = looksLikeFormulaSheets
        ? /** @type {import('./hydrate.js').FormulaSheet[]} */ (blocks)
        : sheetsFromBlocks(blocks);
      return this.loadFromSheets(sheets);
    },

    /**
     * @param {import('./hydrate.js').FormulaSheet[]} sheets
     */
    async loadFromSheets(sheets) {
      await engine.reset();
      const list = Array.isArray(sheets) ? sheets : [];
      const maps = buildSheetIdMap(list);
      idToName = maps.idToName;
      nameToId = maps.nameToId;
      loadedSheets = list;
      dirtyKeys.clear();

      for (const sheet of list) {
        const name = String(sheet?.title || "Sheet").trim() || "Sheet";
        await engine.ensureSheet(name);
        const ops = writeOpsForSheet(sheet, list);
        for (const op of ops) {
          if (op.op === "setFormula") {
            await engine.setFormula(op.sheet, op.row, op.col, op.formula);
          } else {
            await engine.setValue(op.sheet, op.row, op.col, op.value);
          }
        }
      }
      await engine.evaluateAll();
      return { sheetCount: list.length, mode: engine.mode };
    },

    /**
     * Evaluate one cell. `col` / `row` are 0-based (Lychee cell keys).
     * @param {{ sheetId: string, col: number, row: number } | string} sheetId
     * @param {number} [col]
     * @param {number} [row]
     */
    async evaluateCell(sheetId, col, row) {
      const args =
        sheetId && typeof sheetId === "object"
          ? sheetId
          : { sheetId, col, row };
      const sheetName = resolveSheetName(args.sheetId);
      const col0 = Number(args.col);
      const row0 = Number(args.row);
      if (!Number.isInteger(col0) || col0 < 0 || !Number.isInteger(row0) || row0 < 0) {
        throw new Error("sheetFormulaRuntime.evaluateCell expects 0-based integer col/row");
      }
      const raw = await engine.evaluateCell(sheetName, row0 + 1, col0 + 1);
      return normalizeEngineValue(raw);
    },

    /**
     * Read a rectangular range after ensuring the workbook is evaluated.
     * Bounds are 0-based inclusive.
     */
    async evaluateRange({ sheetId, startCol, startRow, endCol, endRow }) {
      const sheetName = resolveSheetName(sheetId);
      const c0 = Number(startCol);
      const r0 = Number(startRow);
      const c1 = Number(endCol);
      const r1 = Number(endRow);
      if (![c0, r0, c1, r1].every((n) => Number.isInteger(n) && n >= 0) || c1 < c0 || r1 < r0) {
        throw new Error("sheetFormulaRuntime.evaluateRange expects 0-based inclusive bounds");
      }
      await engine.evaluateAll();
      const grid = await engine.readRange(sheetName, r0 + 1, c0 + 1, r1 + 1, c1 + 1);
      const values = (grid || []).map((row) =>
        (row || []).map((cell) => normalizeEngineValue(cell)),
      );
      return { values };
    },

    async setValue({ sheetId, col, row, value }) {
      const sheetName = resolveSheetName(sheetId);
      const col0 = Number(col);
      const row0 = Number(row);
      await engine.ensureSheet(sheetName);
      await engine.setValue(sheetName, row0 + 1, col0 + 1, value);
      dirtyKeys.add(dirtyKey(sheetName, row0, col0));
    },

    async setFormula({ sheetId, col, row, formula }) {
      const sheetName = resolveSheetName(sheetId);
      const col0 = Number(col);
      const row0 = Number(row);
      const text = expandFormulaForSheet(sheetId, formula);
      if (formulaHasWhereSugar(text)) {
        throw new Error("sheetFormulaRuntime.setFormula: WHERE sugar stays on the columnFormula path");
      }
      await engine.ensureSheet(sheetName);
      await engine.setFormula(sheetName, row0 + 1, col0 + 1, text);
      dirtyKeys.add(dirtyKey(sheetName, row0, col0));
    },

    /**
     * Bulk-write literal values into a sheet (0-based startRow). Used by P4 live
     * append/prepend so we do not full-rehydrate the workbook on every trade.
     * `null` clears a cell. When dirtyColumns is set, marks the first written
     * cell of each column dirty (column-range dependents for SUM / SUMIF).
     *
     * @param {{
     *   sheetId: string,
     *   startRow?: number,
     *   values: Array<Array<string | number | boolean | null>>,
     *   clearThroughRow?: number,
     *   dirtyColumns?: boolean,
     * }} options
     */
    async writeSheetValues({ sheetId, startRow = 0, values, clearThroughRow, dirtyColumns = true }) {
      const sheetName = resolveSheetName(sheetId);
      const row0 = Number(startRow);
      if (!Number.isInteger(row0) || row0 < 0) {
        throw new Error("sheetFormulaRuntime.writeSheetValues expects 0-based startRow");
      }
      const grid = Array.isArray(values) ? values : [];
      await engine.ensureSheet(sheetName);

      let wroteCells = 0;
      let clearedCells = 0;
      const colCount = Math.max(0, ...grid.map((row) => (Array.isArray(row) ? row.length : 0)));

      if (grid.length && colCount > 0) {
        if (typeof engine.setValues === "function") {
          await engine.setValues(sheetName, row0 + 1, 1, grid);
          for (const row of grid) {
            for (const cell of row || []) {
              if (cell == null) clearedCells += 1;
              else wroteCells += 1;
            }
          }
        } else {
          for (let r = 0; r < grid.length; r += 1) {
            const row = grid[r] || [];
            for (let c = 0; c < row.length; c += 1) {
              await engine.setValue(sheetName, row0 + 1 + r, c + 1, row[c]);
              if (row[c] == null) clearedCells += 1;
              else wroteCells += 1;
            }
          }
        }
        if (dirtyColumns) {
          for (let c = 0; c < colCount; c += 1) {
            dirtyKeys.add(dirtyKey(sheetName, row0, c));
          }
        }
      }

      // Shrink: clear surplus rows left over from a longer prior tape.
      const clearTo = Number(clearThroughRow);
      if (Number.isInteger(clearTo) && clearTo >= row0 + grid.length && colCount > 0) {
        const clearStart = row0 + grid.length;
        const clearRows = clearTo - clearStart + 1;
        if (clearRows > 0) {
          const empty = Array.from({ length: clearRows }, () => Array.from({ length: colCount }, () => null));
          if (typeof engine.setValues === "function") {
            await engine.setValues(sheetName, clearStart + 1, 1, empty);
          } else {
            for (let r = 0; r < empty.length; r += 1) {
              for (let c = 0; c < colCount; c += 1) {
                await engine.setValue(sheetName, clearStart + 1 + r, c + 1, null);
              }
            }
          }
          clearedCells += clearRows * colCount;
          if (dirtyColumns) {
            for (let c = 0; c < colCount; c += 1) {
              dirtyKeys.add(dirtyKey(sheetName, clearStart, c));
            }
          }
        }
      }

      return { wroteCells, clearedCells, dirtyCount: dirtyKeys.size };
    },

    /**
     * Marks a cell dirty for the next recalc (live vs snapshot UX).
     */
    markDirty({ sheetId, col, row }) {
      const sheetName = resolveSheetName(sheetId);
      dirtyKeys.add(dirtyKey(sheetName, Number(row), Number(col)));
      return { dirtyCount: dirtyKeys.size };
    },

    /** Clear dirty tracking without evaluating. */
    clearDirty() {
      dirtyKeys.clear();
    },

    getDirtyCount() {
      return dirtyKeys.size;
    },

    /**
     * Recalculate. Formualizer tracks its own dirty graph from setValue writes;
     * we always call evaluateAll so dependents of live appends refresh.
     * Returns dirty-hook stats for live/snapshot UX.
     */
    async recalc({ all = true } = {}) {
      const pending = dirtyKeys.size;
      await engine.evaluateAll();
      if (all || pending > 0) dirtyKeys.clear();
      return { pending, mode: engine.mode };
    },

    async evaluateAll() {
      return this.recalc({ all: true });
    },

    async listDependents({ sheetId, col, row }) {
      const sheetName = resolveSheetName(sheetId);
      return engine.listDependents(sheetName, Number(row) + 1, Number(col) + 1);
    },

    /** Display helper used by future Glide paint path — not wired in P0. */
    async getDisplay(sheetId, col, row) {
      return this.evaluateCell({ sheetId, col, row });
    },

    async dispose() {
      dirtyKeys.clear();
      idToName = new Map();
      nameToId = new Map();
      loadedSheets = [];
      await engine.dispose();
    },
  };
}

/**
 * Construct the adapter. Requires the feature flag, or `{ force: true }` for tests.
 *
 * @param {Partial<{ mode: SheetFormulaRuntimeMode, force: boolean }>} [options]
 */
export async function createSheetFormulaRuntime(options = {}) {
  const enabled = isSheetFormulaRuntimeEnabled() || options.force === true;
  if (!enabled) {
    throw new Error(
      `sheetFormulaRuntime is disabled. Set ${SHEET_FORMULA_RUNTIME_FLAG}=1 to enable, or pass { force: true } in tests.`,
    );
  }

  const mode = detectSheetFormulaRuntimeMode(options);
  if (mode === "browser") {
    // browserEngine loads Formualizer via CDN + /public Worker (keeps .wasm out of webpack).
    const { createBrowserFormulaEngine } = await import("./browserEngine.js");
    return createRuntime(await createBrowserFormulaEngine());
  }
  // Keep Node/WASM Formualizer out of the client webpack graph (Glide sheets import client.js).
  const { createNodeFormulaEngine } = await import(
    /* webpackIgnore: true */ "./nodeEngine.js"
  );
  return createRuntime(await createNodeFormulaEngine());
}
