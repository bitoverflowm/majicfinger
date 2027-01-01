import { JARVIS_CORE_LIMITS } from "./limits.js";
import { isJarvisFullPlatformEnabled } from "./flag.js";
import { actorFromJobCheckpoint } from "./actor.js";
import { revalidateJobActor } from "./revalidateActor.js";
import { clearRunAbort, signalForRun } from "./runAbort.js";

/**
 * Durable worker loop. Claims Mongo/memory jobs with a lease, heartbeats,
 * checkpoints, and recovers stale leases after a crash or restart.
 */
export function createWorker({
  workerId,
  jobs,
  credits,
  runs,
  planner,
  store,
  sessions,
  flagEnabled = isJarvisFullPlatformEnabled(),
  handlers = {},
  now = () => Date.now(),
  revalidateActor = revalidateJobActor,
}) {
  let stopped = false;

  async function handleJob(job) {
    if (handlers[job.type]) {
      return handlers[job.type](job);
    }
    if (job.type === "core.run") {
      const run = await store.getRun(job.runId);
      if (!run) throw new Error("run_missing");
      if (run.status === "canceled" || run.cancelRequested) {
        return { skipped: "canceled" };
      }
      if (run.status === "completed") {
        return { skipped: "already_completed", text: run.resultText || "" };
      }
      const storedActor = job.checkpoint?.actor;
      if (!storedActor || storedActor.userId !== job.userId) {
        throw new Error("job_actor_mismatch");
      }
      const actor = await revalidateActor(storedActor, { runId: run.runId, sessionId: run.sessionId });
      if (!actor) throw new Error("job_actor_unauthorized");
      if (actor.userId !== job.userId) throw new Error("job_actor_mismatch");
      if (!planner) return { skipped: "no_planner" };
      const signal = signalForRun(run.runId);
      try {
        return await planner.executeTurn({
          actor,
          run,
          userText: job.checkpoint?.userText || run.goal,
          conversationId: job.checkpoint?.conversationId || run.conversationId,
          skipUserAppend: true,
          signal,
        });
      } finally {
        clearRunAbort(run.runId);
      }
    }
    if (job.type === "core.reconcile_credits") {
      return credits.reconcileOrphans({ olderThanMs: JARVIS_CORE_LIMITS.reservationOrphanMs, nowMs: now() });
    }
    return { skipped: "unknown_type" };
  }

  async function tick() {
    await jobs.recoverExpiredLeases();
    await credits.reconcileOrphans({
      olderThanMs: JARVIS_CORE_LIMITS.reservationOrphanMs,
      nowMs: now(),
    });
    if (!flagEnabled) {
      return { claimed: false, reason: "flag_off" };
    }
    const job = await jobs.claim({ workerId });
    if (!job) return { claimed: false };
    const beat = setInterval(() => {
      jobs.heartbeat({ jobId: job.jobId, workerId }).catch(() => {});
    }, JARVIS_CORE_LIMITS.jobHeartbeatMs);
    try {
      const result = await handleJob(job);
      await jobs.complete({ jobId: job.jobId, workerId, checkpoint: { ...(job.checkpoint || {}), result } });
      return { claimed: true, jobId: job.jobId, status: "completed" };
    } catch (err) {
      await jobs.fail({ jobId: job.jobId, workerId, error: err.message || "job_failed" });
      return { claimed: true, jobId: job.jobId, status: "failed", error: err.message };
    } finally {
      clearInterval(beat);
    }
  }

  async function runLoop({ intervalMs = 250, signal } = {}) {
    stopped = false;
    while (!stopped && !signal?.aborted) {
      const result = await tick();
      const idleMs = result?.claimed ? intervalMs : Math.max(intervalMs, 1000);
      await new Promise((resolve) => setTimeout(resolve, idleMs));
    }
  }

  function stop() {
    stopped = true;
  }

  function health() {
    return {
      ok: true,
      workerId,
      flagEnabled,
      store: store.kind,
      sessions: !!sessions,
      runs: !!runs,
    };
  }

  return { tick, runLoop, stop, health, handleJob };
}
