/**
 * Browser Formualizer backend — WASM runs inside a Web Worker via formualizer/worker.
 */

/**
 * @returns {Promise<{
 *   mode: 'browser',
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
export async function createBrowserFormulaEngine() {
  if (typeof Worker === "undefined") {
    throw new Error("sheetFormulaRuntime browser engine requires Web Worker support");
  }

  const { createWorkbookWorker } = await import("formualizer/worker");
  const worker = new Worker(new URL("./formualizer.worker.js", import.meta.url), {
    type: "module",
  });
  const client = await createWorkbookWorker(worker, {
    autoRecalc: false,
    terminateOnDispose: true,
  });

  return {
    mode: /** @type {const} */ ("browser"),

    async reset() {
      await client.loadEmpty();
    },

    async ensureSheet(name) {
      const names = await client.sheetNames();
      if (Array.isArray(names) && names.includes(name)) return;
      await client.addSheet(name);
    },

    async setValue(sheet, row, col, value) {
      await client.setValue(sheet, row, col, value);
    },

    async setFormula(sheet, row, col, formula) {
      await client.setFormula(sheet, row, col, formula);
    },

    async evaluateAll() {
      await client.evaluateAll();
    },

    async evaluateCell(sheet, row, col) {
      return client.evaluateCell(sheet, row, col);
    },

    async readRange(sheet, startRow, startCol, endRow, endCol) {
      return client.readRange(sheet, startRow, startCol, endRow, endCol);
    },

    async listDependents(sheet, row, col) {
      if (typeof client.dependents !== "function") return { dependents: [], truncation: null };
      return client.dependents({ sheet, row, column: col });
    },

    async dispose() {
      await client.dispose();
    },
  };
}
