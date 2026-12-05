/**
 * Browser Formualizer backend — WASM runs inside a Web Worker.
 *
 * Formualizer is loaded outside the Next/webpack graph (CDN + public worker)
 * because webpack 5 cannot parse formualizer's 14MB bundler-target .wasm.
 */

const FORMUALIZER_WORKER_CLIENT =
  "https://esm.sh/formualizer@0.17.0/dist/worker.js";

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

  // Keep Formualizer out of the client webpack graph (see next.config + P1 Vercel builds).
  const workerMod = await import(
    /* webpackIgnore: true */ FORMUALIZER_WORKER_CLIENT
  );
  const createWorkbookWorker = workerMod.createWorkbookWorker;
  if (typeof createWorkbookWorker !== "function") {
    throw new Error("formualizer worker client failed to load createWorkbookWorker");
  }

  const worker = new Worker("/sheet-formula/formualizer.worker.js", {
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

    async setValues(sheet, startRow, startCol, values) {
      const grid = Array.isArray(values) ? values : [];
      if (typeof client.setValues === "function") {
        await client.setValues(sheet, startRow, startCol, grid);
        return;
      }
      for (let r = 0; r < grid.length; r += 1) {
        const row = grid[r] || [];
        for (let c = 0; c < row.length; c += 1) {
          await client.setValue(sheet, startRow + r, startCol + c, row[c]);
        }
      }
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
