import { formulaSheetsFromBlocks, formulaSheetsFromDashboard } from "@/lib/calculationSheet";
import { formulaHasWhereSugar } from "./formulaModes.js";
import { expandLycheeFormula } from "./names.js";
import { coerceLycheeCellInput } from "./normalize.js";

/**
 * @typedef {{ id: string, title: string, columns: Array<{ id: string, title?: string }>, rows: Array<Record<string, unknown>>, role?: string, tabId?: string }} FormulaSheet
 */

/**
 * Dashboard sheet blocks → evaluation sheets (current tab).
 * @param {unknown[]} blocks
 * @returns {FormulaSheet[]}
 */
export function sheetsFromBlocks(blocks) {
  return formulaSheetsFromBlocks(blocks);
}

/**
 * Whole-dashboard (all tabs) → evaluation sheets with unique titles.
 * @param {Record<string, unknown[]> | null | undefined} blocksByPage
 * @param {{ tabOrder?: string[] }} [options]
 * @returns {FormulaSheet[]}
 */
export function sheetsFromDashboard(blocksByPage, options = {}) {
  return formulaSheetsFromDashboard(blocksByPage, options);
}

/**
 * Expand a formula sheet into 1-based Formualizer write ops.
 * Lychee column-title formulas are expanded to Excel A1; WHERE sugar is skipped
 * (stays on the columnFormula compatibility path).
 *
 * @param {FormulaSheet} sheet
 * @param {FormulaSheet[]} [allSheets]
 * @returns {Array<
 *   | { op: 'setValue', sheet: string, row: number, col: number, value: string | number | boolean }
 *   | { op: 'setFormula', sheet: string, row: number, col: number, formula: string }
 * >}
 */
export function writeOpsForSheet(sheet, allSheets) {
  const name = String(sheet?.title || "Sheet").trim() || "Sheet";
  const columns = Array.isArray(sheet?.columns) ? sheet.columns : [];
  const rows = Array.isArray(sheet?.rows) ? sheet.rows : [];
  const workbookSheets = Array.isArray(allSheets) && allSheets.length ? allSheets : [sheet];
  /** @type {ReturnType<typeof writeOpsForSheet>} */
  const ops = [];
  for (let r = 0; r < rows.length; r += 1) {
    const record = rows[r] || {};
    for (let c = 0; c < columns.length; c += 1) {
      const column = columns[c];
      const id = column?.id;
      if (!id) continue;
      const input = coerceLycheeCellInput(record[id]);
      if (input.kind === "empty") continue;
      if (input.kind === "formula") {
        // WHERE stays on columnFormula — do not mirror into Formualizer.
        if (formulaHasWhereSugar(input.formula)) continue;
        const formula = expandLycheeFormula(input.formula, {
          sheets: workbookSheets,
          sheetId: sheet?.id,
        });
        ops.push({ op: "setFormula", sheet: name, row: r + 1, col: c + 1, formula });
      } else {
        ops.push({ op: "setValue", sheet: name, row: r + 1, col: c + 1, value: input.value });
      }
    }
  }
  return ops;
}

/**
 * @param {FormulaSheet[]} sheets
 */
export function buildSheetIdMap(sheets) {
  /** @type {Map<string, string>} */
  const idToName = new Map();
  /** @type {Map<string, string>} */
  const nameToId = new Map();
  for (const sheet of sheets || []) {
    const id = String(sheet?.id || "").trim();
    const name = String(sheet?.title || "Sheet").trim() || "Sheet";
    if (!id) continue;
    idToName.set(id, name);
    nameToId.set(name.toLowerCase(), id);
  }
  return { idToName, nameToId };
}
