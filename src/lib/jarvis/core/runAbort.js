const globalStore = globalThis;

function controllers() {
  if (!globalStore.__lycheeJarvisRunAborts) {
    globalStore.__lycheeJarvisRunAborts = new Map();
  }
  return globalStore.__lycheeJarvisRunAborts;
}

/** AbortSignal for in-process planner work on this run. */
export function signalForRun(runId) {
  const id = String(runId || "");
  if (!id) return undefined;
  const map = controllers();
  let controller = map.get(id);
  if (!controller) {
    controller = new AbortController();
    map.set(id, controller);
  }
  return controller.signal;
}

/** Stop the in-flight model/tool loop for this run in the current process. */
export function abortRun(runId) {
  const id = String(runId || "");
  if (!id) return;
  const map = controllers();
  const controller = map.get(id);
  if (controller) controller.abort();
  map.delete(id);
}

export function clearRunAbort(runId) {
  const id = String(runId || "");
  if (!id) return;
  controllers().delete(id);
}
