/**
 * Node / server Formualizer backend — same evaluate surface as the browser Worker path,
 * without a Worker (for MCP / smoke tests later).
 */

import init, { Workbook } from "formualizer";

let wasmReady = null;

function ensureWasm() {
  if (!wasmReady) wasmReady = init();
  return wasmReady;
}

/**
 * @returns {Promise<{
 *   mode: 'node',
 *   reset: () => Promise<void>,
 *   ensureSheet: (name: string) => Promise<void>,
 *   setValue: (sheet: string, row: number, col: number, value: unknown) => Promise<void>,
 *   setFormula: (sheet: string, row: number, col: number, formula: string) => Promise<void>,
 *   evaluateAll: () => Promise<void>,
 *   evaluateCell: (sheet: string, row: number, col: number) => Promise<unknown>,
 *   readRange: (sheet: string, startRow: number, startCol: number, endRow: number, endCol: number) => Promise<unknown[][]>,
 *   listDependents: (sheet: string, row: number, col: number) => Promise<unknown>,
 *   dispose: () => Promise<void>,
 * }>}
 */
export async function createNodeFormulaEngine() {
  await ensureWasm();
  /** @type {InstanceType<typeof Workbook> | null} */
  let workbook = new Workbook();

  function requireWorkbook() {
    if (!workbook) throw new Error("sheetFormulaRuntime node engine was disposed");
    return workbook;
  }

  return {
    mode: /** @type {const} */ ("node"),

    async reset() {
      if (workbook) {
        try {
          workbook.free();
        } catch {
          /* ignore */
        }
      }
      workbook = new Workbook();
    },

    async ensureSheet(name) {
      const wb = requireWorkbook();
      const names = wb.sheetNames();
      if (!names.includes(name)) wb.addSheet(name);
    },

    async setValue(sheet, row, col, value) {
      requireWorkbook().setValue(sheet, row, col, value);
    },

    async setFormula(sheet, row, col, formula) {
      requireWorkbook().setFormula(sheet, row, col, formula);
    },

    async setValues(sheet, startRow, startCol, values) {
      const wb = requireWorkbook();
      const grid = Array.isArray(values) ? values : [];
      if (typeof wb.setValues === "function") {
        wb.setValues(sheet, startRow, startCol, grid);
        return;
      }
      for (let r = 0; r < grid.length; r += 1) {
        const row = grid[r] || [];
        for (let c = 0; c < row.length; c += 1) {
          wb.setValue(sheet, startRow + r, startCol + c, row[c]);
        }
      }
    },

    async evaluateAll() {
      requireWorkbook().evaluateAll();
    },

    async evaluateCell(sheet, row, col) {
      return requireWorkbook().evaluateCell(sheet, row, col);
    },

    async readRange(sheet, startRow, startCol, endRow, endCol) {
      return requireWorkbook().sheet(sheet).readRange(startRow, startCol, endRow, endCol);
    },

    async listDependents(sheet, row, col) {
      const wb = requireWorkbook();
      if (typeof wb.dependents !== "function") return { dependents: [], truncation: null };
      return wb.dependents({ sheet, row, column: col });
    },

    async dispose() {
      if (workbook) {
        try {
          workbook.free();
        } catch {
          /* ignore */
        }
      }
      workbook = null;
    },
  };
}
