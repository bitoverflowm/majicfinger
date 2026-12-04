import { formulaSheetsFromBlocks } from "@/lib/calculationSheet";
import { coerceLycheeCellInput } from "./normalize.js";

/**
 * @typedef {{ id: string, title: string, columns: Array<{ id: string, title?: string }>, rows: Array<Record<string, unknown>> }} FormulaSheet
 */

/**
 * Dashboard sheet blocks → evaluation sheets (reuses current-tab helper).
 * @param {unknown[]} blocks
 * @returns {FormulaSheet[]}
 */
export function sheetsFromBlocks(blocks) {
  return formulaSheetsFromBlocks(blocks);
}

/**
 * Expand a formula sheet into 1-based Formualizer write ops.
 * @param {FormulaSheet} sheet
 * @returns {Array<
 *   | { op: 'setValue', sheet: string, row: number, col: number, value: string | number | boolean }
 *   | { op: 'setFormula', sheet: string, row: number, col: number, formula: string }
 * >}
 */
export function writeOpsForSheet(sheet) {
  const name = String(sheet?.title || "Sheet").trim() || "Sheet";
  const columns = Array.isArray(sheet?.columns) ? sheet.columns : [];
  const rows = Array.isArray(sheet?.rows) ? sheet.rows : [];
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
        ops.push({ op: "setFormula", sheet: name, row: r + 1, col: c + 1, formula: input.formula });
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
