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
import { createMemoryStore } from "../src/lib/jarvis/core/stores/memory.js";
import { isJarvisFullPlatformEnabled } from "../src/lib/jarvis/core/flag.js";
import { createOpenAiCompatibleAdapter } from "../src/lib/jarvis/core/openaiAdapter.js";
import { createFixtureProvider, providerAvailable } from "../src/lib/jarvis/core/provider.js";

const workerId = process.env.JARVIS_WORKER_ID || `worker_${process.pid}`;
const useMemory =
  process.env.JARVIS_CORE_STORE === "memory" ||
  (!process.env.MONGODB_URI_DEV && !process.env.MONGODB_URI);

async function loadStore() {
  if (useMemory) return createMemoryStore();
  const { createMongoStore } = await import("../src/lib/jarvis/core/stores/mongo.js");
  return createMongoStore();
}

const store = await loadStore();
const provider = providerAvailable()
  ? createOpenAiCompatibleAdapter()
  : createFixtureProvider({ script: [{ text: "Worker fixture provider.", toolCalls: [] }] });

const runtime = createJarvisRuntime({
  store,
  provider,
  flagEnabled: isJarvisFullPlatformEnabled(),
});
const worker = runtime.makeWorker(workerId);
const { tickDurableWatches } = await import("../src/lib/jarvis/platform/watchEngine.js");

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
    await tickDurableWatches({ workerId });
  }
  await new Promise((resolve) => setTimeout(resolve, intervalMs));
}
