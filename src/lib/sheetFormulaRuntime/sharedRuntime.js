/**
 * Shared Formualizer runtime singleton for browser shadow + display cutover.
 */

/** @type {Promise<Awaited<ReturnType<typeof import('./index.js').createSheetFormulaRuntime>>> | null} */
let runtimePromise = null;

async function loadCreateRuntime() {
  const mod = await import("./index.js");
  return mod.createSheetFormulaRuntime;
}

/**
 * @param {Partial<{ mode: 'node' | 'browser', force: boolean }>} [options]
 */
export function getSharedSheetFormulaRuntime(options = {}) {
  if (!runtimePromise) {
    const mode =
      options.mode ||
      (typeof window !== "undefined" && typeof Worker !== "undefined" ? "browser" : "node");
    runtimePromise = loadCreateRuntime()
      .then((createSheetFormulaRuntime) =>
        createSheetFormulaRuntime({
          force: options.force !== false,
          mode,
        }),
      )
      .catch((err) => {
        runtimePromise = null;
        throw err;
      });
  }
  return runtimePromise;
}

/** Test helper — dispose the shared runtime. */
export async function resetSharedSheetFormulaRuntimeForTests() {
  if (!runtimePromise) return;
  try {
    const runtime = await runtimePromise;
    await runtime.dispose();
  } catch {
    /* ignore */
  }
  runtimePromise = null;
}
