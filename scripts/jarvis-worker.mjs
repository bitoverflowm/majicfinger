#!/usr/bin/env node
/**
 * Durable Jarvis worker. Not a Vercel request timer.
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/jarvis-worker.mjs
 *
 * Uses Mongo when MONGODB_URI / MONGODB_URI_DEV is set; otherwise an in-memory
 * store for local fixture runs. Feature flag defaults off, so the process
 * stays healthy and does not claim jobs until the owner enables it.
 */
import { createJarvisRuntime } from "../src/lib/jarvis/core/runtime.js";
import { isJarvisFullPlatformEnabled } from "../src/lib/jarvis/core/flag.js";
import { loadJarvisCoreStore, loadJarvisPlannerProvider } from "../src/lib/jarvis/core/storeConfig.js";

const workerId = process.env.JARVIS_WORKER_ID || `worker_${process.pid}`;
const store = await loadJarvisCoreStore();
const provider = loadJarvisPlannerProvider();

const runtime = createJarvisRuntime({
  store,
  provider,
  flagEnabled: isJarvisFullPlatformEnabled(),
});
const worker = runtime.makeWorker(workerId);
const { tickDurableWatches } = await import("../src/lib/jarvis/platform/watchEngine.js");
const { refreshLive } = await import("../src/lib/jarvis/data/live.js");

async function refreshWatchFeed(watch) {
  const result = await refreshLive({
    actor: { userId: watch.userId },
    args: { datasetId: watch.datasetId },
    capabilityId: "datasets.refresh",
    commandId: `watch-refresh-${watch.watchId}`,
  });
  if (result.status !== "success" && result.status !== "no_data") {
    throw new Error(result.explanation || "watch_refresh_failed");
  }
}

console.log(JSON.stringify({ msg: "jarvis_worker_start", ...worker.health(), store: store.kind }));

let stopped = false;
const shutdown = () => {
  stopped = true;
  worker.stop();
  console.log(JSON.stringify({ msg: "jarvis_worker_stop", workerId }));
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const intervalMs = Number(process.env.JARVIS_WORKER_POLL_MS) || 500;
while (!stopped) {
  await worker.tick();
  if (isJarvisFullPlatformEnabled()) {
    await tickDurableWatches({ workerId, refreshFeed: refreshWatchFeed });
  }
  await new Promise((resolve) => setTimeout(resolve, intervalMs));
}
