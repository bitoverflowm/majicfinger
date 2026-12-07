/**
 * Browser Formualizer backend — WASM runs inside a Web Worker.
 *
 * Formualizer is loaded outside the Next/webpack graph (public vendor + Worker)
 * because webpack 5 cannot parse formualizer's 14MB bundler-target .wasm.
 *
 * Assets live under /sheet-formula/vendor (copied from formualizer@0.17.0).
 * Avoid esm.sh: its rewrite calls `(void 0)()` instead of WASM `__wbindgen_start`,
 * which surfaces as Uncaught TypeError: (void 0) is not a function on /dashboard.
 */

const FORMUALIZER_WORKER_CLIENT = "/sheet-formula/vendor/dist/worker.js";

/**
 * @param {unknown} value
 * @param {string} name
 */
function requireFn(value, name) {
  if (typeof value !== "function") {
    throw new Error(`formualizer worker client missing ${name}`);
  }
  return value;
}

/**
 * @param {Record<string, unknown>} client
 * @param {string} name
 * @param {unknown[]} args
 */
async function callClient(client, name, ...args) {
  const fn = client?.[name];
  if (typeof fn !== "function") {
    throw new Error(`formualizer worker client.${name} is not a function`);
  }
  return fn.apply(client, args);
}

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

  // Surface Worker boot failures (WASM init) instead of hanging the handshake.
  /** @type {Promise<never> | null} */
  let workerFailed = null;
  const failWorker = (reason) => {
    const err =
      reason instanceof Error
        ? reason
        : new Error(
            `formualizer worker failed: ${
              reason && typeof reason === "object" && "message" in reason
                ? String(/** @type {{ message?: unknown }} */ (reason).message || "Worker error")
                : String(reason ?? "unknown")
            }`,
          );
    workerFailed = Promise.reject(err);
    // Avoid unhandledrejection if nobody awaits workerFailed yet.
    workerFailed.catch(() => {});
    return err;
  };
  worker.addEventListener("error", (event) => {
    const detail =
      event?.error ||
      (event?.message ? `${event.message} (${event.filename || "worker"}:${event.lineno || 0})` : null) ||
      "Worker error event";
    failWorker(detail);
  });
  worker.addEventListener("messageerror", () => {
    failWorker("Worker messageerror (structured clone failed)");
  });

  let client;
  try {
    client = await createWorkbookWorker(worker, {
      autoRecalc: false,
      terminateOnDispose: true,
    });
  } catch (err) {
    try {
      worker.terminate();
    } catch {
      /* ignore */
    }
    throw failWorker(err);
  }

  if (workerFailed) await workerFailed;

  requireFn(client?.loadEmpty, "loadEmpty");
  requireFn(client?.setValue, "setValue");
  requireFn(client?.setFormula, "setFormula");
  requireFn(client?.evaluateAll, "evaluateAll");
  requireFn(client?.evaluateCell, "evaluateCell");
  requireFn(client?.dispose, "dispose");

  /**
   * @template T
   * @param {() => Promise<T>} fn
   */
  async function guarded(fn) {
    if (workerFailed) await workerFailed;
    try {
      return await fn();
    } catch (err) {
      if (workerFailed) await workerFailed;
      throw err;
    }
  }

  return {
    mode: /** @type {const} */ ("browser"),

    async reset() {
      await guarded(() => callClient(client, "loadEmpty"));
    },

    async ensureSheet(name) {
      await guarded(async () => {
        const names = await callClient(client, "sheetNames");
        if (Array.isArray(names) && names.includes(name)) return;
        await callClient(client, "addSheet", name);
      });
    },

    async setValue(sheet, row, col, value) {
      await guarded(() => callClient(client, "setValue", sheet, row, col, value));
    },

    async setFormula(sheet, row, col, formula) {
      await guarded(() => callClient(client, "setFormula", sheet, row, col, formula));
    },

    async setValues(sheet, startRow, startCol, values) {
      const grid = Array.isArray(values) ? values : [];
      await guarded(async () => {
        if (typeof client.setValues === "function") {
          await callClient(client, "setValues", sheet, startRow, startCol, grid);
          return;
        }
        for (let r = 0; r < grid.length; r += 1) {
          const row = grid[r] || [];
          for (let c = 0; c < row.length; c += 1) {
            await callClient(client, "setValue", sheet, startRow + r, startCol + c, row[c]);
          }
        }
      });
    },

    async evaluateAll() {
      await guarded(() => callClient(client, "evaluateAll"));
    },

    async evaluateCell(sheet, row, col) {
      return guarded(() => callClient(client, "evaluateCell", sheet, row, col));
    },

    async readRange(sheet, startRow, startCol, endRow, endCol) {
      return guarded(() => callClient(client, "readRange", sheet, startRow, startCol, endRow, endCol));
    },

    async listDependents(sheet, row, col) {
      return guarded(async () => {
        if (typeof client.dependents !== "function") return { dependents: [], truncation: null };
        return callClient(client, "dependents", { sheet, row, column: col });
      });
    },

    async dispose() {
      await guarded(async () => {
        if (typeof client.dispose === "function") await callClient(client, "dispose");
      }).catch(() => {
        try {
          worker.terminate();
        } catch {
          /* ignore */
        }
      });
    },
  };
}
