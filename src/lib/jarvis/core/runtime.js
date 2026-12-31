import { createMemoryStore } from "./stores/memory.js";
import { createLiveRegistry } from "./registry.js";
import { createCreditService } from "./credits.js";
import { createIdempotencyService } from "./idempotency.js";
import { createConfirmationService } from "./confirm.js";
import { createEventLog } from "./events.js";
import { createExecutor } from "./executor.js";
import { createSessionService } from "./sessions.js";
import { createJobService } from "./jobs.js";
import { createRunService } from "./runs.js";
import { createPlanner } from "./planner.js";
import { createRunStreamer } from "./stream.js";
import { createWorker } from "./worker.js";
import { createFixtureProvider } from "./provider.js";
import { isJarvisFullPlatformEnabled } from "./flag.js";

export function createJarvisRuntime({
  store = createMemoryStore(),
  provider = createFixtureProvider(),
  flagEnabled = isJarvisFullPlatformEnabled(),
  now,
  registry = createLiveRegistry(),
} = {}) {
  const credits = createCreditService({ store, now });
  const idempotency = createIdempotencyService({ store });
  const confirmations = createConfirmationService({ store, now });
  const events = createEventLog({ store, now });
  const jobs = createJobService({ store, now });
  const sessions = createSessionService({ store, now });
  const runs = createRunService({ store, events, jobs, credits, now });
  const executor = createExecutor({
    registry,
    store,
    credits,
    idempotency,
    confirmations,
    events,
    flagEnabled,
  });
  const planner = createPlanner({ registry, executor, provider, runs, events, credits, sessions });
  const streamer = createRunStreamer({ events, runs });

  function makeWorker(workerId = "worker-1") {
    return createWorker({
      workerId,
      jobs,
      credits,
      runs,
      planner,
      store,
      sessions,
      flagEnabled,
      now,
    });
  }

  return {
    store,
    registry,
    credits,
    idempotency,
    confirmations,
    events,
    jobs,
    sessions,
    runs,
    executor,
    planner,
    streamer,
    provider,
    flagEnabled,
    makeWorker,
  };
}
