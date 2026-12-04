/**
 * P1 shadow mode — dual-run columnFormula (display source of truth) vs Formualizer.
 * Logs mismatches; never changes what Glide paints.
 */

import { evaluateCalculationCell, isCalculationSheet } from "@/lib/calculationSheet";
import {
  isSheetFormulaShadowEnabled,
  SHEET_FORMULA_RUNTIME_FLAG,
  SHEET_FORMULA_SHADOW_FLAG,
} from "./flag.js";

const NUMERIC_EPS = 1e-9;

/** Lazy import avoids a circular dependency with index.js re-exports. */
async function loadCreateRuntime() {
  const mod = await import("./index.js");
  return mod.createSheetFormulaRuntime;
}

/**
 * @param {unknown} a
 * @param {unknown} b
 */
export function shadowValuesEqual(a, b) {
  if (a == null && b == null) return true;
  if (a === "" && (b == null || b === "")) return true;
  if (b === "" && (a == null || a === "")) return true;
  if (typeof a === "number" && typeof b === "number") {
    if (!Number.isFinite(a) && !Number.isFinite(b)) return true;
    return Math.abs(a - b) <= NUMERIC_EPS;
  }
  if (typeof a === "number" && typeof b === "string" && b.trim() !== "" && Number.isFinite(Number(b))) {
    return Math.abs(a - Number(b)) <= NUMERIC_EPS;
  }
  if (typeof b === "number" && typeof a === "string" && a.trim() !== "" && Number.isFinite(Number(a))) {
    return Math.abs(b - Number(a)) <= NUMERIC_EPS;
  }
  return String(a ?? "") === String(b ?? "");
}

/**
 * @param {{ value?: unknown, error?: string }} legacy
 * @param {{ value?: unknown, error?: string }} runtime
 */
export function shadowResultsMatch(legacy, runtime) {
  const legacyError = String(legacy?.error || "").trim();
  const runtimeError = String(runtime?.error || "").trim();
  if (legacyError || runtimeError) {
    // Both errored counts as a soft match for shadow (different error strings are ok).
    if (legacyError && runtimeError) return true;
    return false;
  }
  return shadowValuesEqual(legacy?.value, runtime?.value);
}

/**
 * Collect formula cells on a formula-sheet shaped object ({ columns, rows }).
 * @param {{ id?: string, title?: string, columns?: unknown[], rows?: unknown[] }} sheet
 * @returns {Array<{ sheetId: string, sheetTitle: string, col: number, row: number, formula: string, a1: string }>}
 */
export function listFormulaCells(sheet) {
  const columns = Array.isArray(sheet?.columns) ? sheet.columns : [];
  const rows = Array.isArray(sheet?.rows) ? sheet.rows : [];
  const sheetId = String(sheet?.id || "");
  const sheetTitle = String(sheet?.title || "Sheet");
  /** @type {ReturnType<typeof listFormulaCells>} */
  const out = [];
  for (let r = 0; r < rows.length; r += 1) {
    const record = rows[r] || {};
    for (let c = 0; c < columns.length; c += 1) {
      const column = columns[c];
      const id = column?.id;
      if (!id) continue;
      const raw = record[id];
      const text = String(raw ?? "").trim();
      if (!text.startsWith("=")) continue;
      const colTitle = String(column?.title || "").trim() || String.fromCharCode(65 + c);
      out.push({
        sheetId,
        sheetTitle,
        col: c,
        row: r,
        formula: text,
        a1: `${colTitle}${r + 1}`,
      });
    }
  }
  return out;
}

function hasWhereSugar(formula) {
  return /\bWHERE\b/i.test(String(formula || ""));
}

/**
 * Dual-evaluate every formula cell on the given sheets.
 * Legacy path stays evaluateCalculationCell (columnFormula); runtime is Formualizer.
 *
 * @param {{
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetIds?: string[],
 *   runtime?: Awaited<ReturnType<typeof createSheetFormulaRuntime>>,
 *   force?: boolean,
 *   mode?: 'node' | 'browser',
 * }} options
 */
export async function shadowCompareSheets(options = {}) {
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  const filterIds = options.sheetIds?.length ? new Set(options.sheetIds.map(String)) : null;

  let runtime = options.runtime || null;
  let ownsRuntime = false;
  if (!runtime) {
    const createSheetFormulaRuntime = await loadCreateRuntime();
    runtime = await createSheetFormulaRuntime({
      mode: options.mode || "node",
      force: options.force === true || isSheetFormulaShadowEnabled(),
    });
    ownsRuntime = true;
  }

  try {
    await runtime.loadFromSheets(sheets);

    /** @type {Array<{
     *   sheetId: string,
     *   sheetTitle: string,
     *   col: number,
     *   row: number,
     *   a1: string,
     *   formula: string,
     *   legacy: { value: unknown, error: string },
     *   runtime: { value: unknown, error: string },
     *   kind: 'value_mismatch' | 'where_gap' | 'runtime_error',
     * }>} */
    const mismatches = [];
    let compared = 0;

    for (const sheet of sheets) {
      const sheetId = String(sheet?.id || "");
      if (filterIds && !filterIds.has(sheetId)) continue;
      const cells = listFormulaCells(sheet);
      for (const cell of cells) {
        compared += 1;
        const legacyFull = evaluateCalculationCell(cell.formula, {
          sheetId,
          columns: sheet.columns,
          rows: sheet.rows,
          sheets,
        });
        const legacy = { value: legacyFull.value, error: legacyFull.error || "" };
        let runtimeResult = { value: null, error: "" };
        try {
          runtimeResult = await runtime.evaluateCell({
            sheetId: sheetId || sheet.title,
            col: cell.col,
            row: cell.row,
          });
        } catch (err) {
          runtimeResult = {
            value: null,
            error: err instanceof Error ? err.message : String(err),
          };
        }

        if (shadowResultsMatch(legacy, runtimeResult)) continue;

        let kind = "value_mismatch";
        if (hasWhereSugar(cell.formula)) kind = "where_gap";
        else if (runtimeResult.error && !legacy.error) kind = "runtime_error";

        mismatches.push({
          sheetId,
          sheetTitle: cell.sheetTitle,
          col: cell.col,
          row: cell.row,
          a1: cell.a1,
          formula: cell.formula,
          legacy,
          runtime: runtimeResult,
          kind,
        });
      }
    }

    return { compared, mismatches, sheetCount: sheets.length };
  } finally {
    if (ownsRuntime && runtime) {
      await runtime.dispose();
    }
  }
}

/**
 * Format one mismatch for console / tests.
 * @param {Awaited<ReturnType<typeof shadowCompareSheets>>['mismatches'][number]} mismatch
 */
export function formatShadowMismatch(mismatch) {
  const legacy =
    mismatch.legacy.error
      ? `error:${mismatch.legacy.error}`
      : JSON.stringify(mismatch.legacy.value);
  const runtime =
    mismatch.runtime.error
      ? `error:${mismatch.runtime.error}`
      : JSON.stringify(mismatch.runtime.value);
  return `[sheetFormulaShadow] ${mismatch.kind} sheet=${mismatch.sheetTitle || mismatch.sheetId} cell=${mismatch.a1} formula=${JSON.stringify(mismatch.formula)} legacy=${legacy} runtime=${runtime}`;
}

/**
 * @param {Awaited<ReturnType<typeof shadowCompareSheets>>} report
 * @param {{ log?: (line: string) => void }} [options]
 */
export function logShadowMismatches(report, options = {}) {
  const log = options.log || ((line) => console.warn(line));
  for (const mismatch of report.mismatches || []) {
    log(formatShadowMismatch(mismatch));
  }
  return report.mismatches?.length || 0;
}

/** Prefer calculation-role sheets; also include any sheet that already has `=` cells. */
export function sheetsForShadowCompare(sheets) {
  const list = Array.isArray(sheets) ? sheets : [];
  const calc = list.filter((sheet) => sheet?.role === "calculation" || isCalculationSheet(sheet));
  if (calc.length) {
    // Still load peers so cross-sheet refs resolve — return full list, filter targets separately.
    return { sheets: list, sheetIds: calc.map((s) => String(s.id)) };
  }
  const withFormulas = list.filter((sheet) => listFormulaCells(sheet).length > 0);
  return {
    sheets: list,
    sheetIds: withFormulas.map((s) => String(s.id)),
  };
}

/** Browser debounce + singleton runtime for Glide paint path. */
let shadowRuntimePromise = null;
let shadowTimer = null;
let shadowSeq = 0;

async function getSharedShadowRuntime() {
  if (!shadowRuntimePromise) {
    const mode =
      typeof window !== "undefined" && typeof Worker !== "undefined" ? "browser" : "node";
    shadowRuntimePromise = loadCreateRuntime()
      .then((createSheetFormulaRuntime) => createSheetFormulaRuntime({ force: true, mode }))
      .catch((err) => {
        shadowRuntimePromise = null;
        throw err;
      });
  }
  return shadowRuntimePromise;
}

/**
 * Fire-and-forget dual-run for the open dashboard tab.
 * Safe to call from React effects — never throws to the caller.
 *
 * @param {{
 *   sheets: import('./hydrate.js').FormulaSheet[],
 *   sheetId?: string,
 *   debounceMs?: number,
 *   log?: (line: string) => void,
 * }} options
 */
export function scheduleSheetFormulaShadow(options = {}) {
  if (!isSheetFormulaShadowEnabled() && options.force !== true) {
    return {
      scheduled: false,
      reason: `set ${SHEET_FORMULA_SHADOW_FLAG}=1 or ${SHEET_FORMULA_RUNTIME_FLAG}=1`,
    };
  }
  const sheets = Array.isArray(options.sheets) ? options.sheets : [];
  if (!sheets.length) return { scheduled: false, reason: "no sheets" };

  const { sheetIds: autoIds } = sheetsForShadowCompare(sheets);
  const sheetIds = options.sheetId ? [String(options.sheetId)] : autoIds;
  if (!sheetIds.length) return { scheduled: false, reason: "no formula targets" };

  const debounceMs = Number.isFinite(options.debounceMs) ? Math.max(0, options.debounceMs) : 250;
  const seq = ++shadowSeq;
  if (shadowTimer) clearTimeout(shadowTimer);

  shadowTimer = setTimeout(() => {
    shadowTimer = null;
    void (async () => {
      try {
        const runtime = await getSharedShadowRuntime();
        if (seq !== shadowSeq) return;
        const report = await shadowCompareSheets({
          sheets,
          sheetIds,
          runtime,
          force: true,
        });
        if (seq !== shadowSeq) return;
        logShadowMismatches(report, { log: options.log });
      } catch (err) {
        const log = options.log || ((line) => console.warn(line));
        log(
          `[sheetFormulaShadow] compare failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    })();
  }, debounceMs);

  return { scheduled: true, sheetIds };
}

/** Test helper — drop the shared browser runtime. */
export async function resetSheetFormulaShadowForTests() {
  shadowSeq += 1;
  if (shadowTimer) {
    clearTimeout(shadowTimer);
    shadowTimer = null;
  }
  if (shadowRuntimePromise) {
    try {
      const runtime = await shadowRuntimePromise;
      await runtime.dispose();
    } catch {
      /* ignore */
    }
    shadowRuntimePromise = null;
  }
}
