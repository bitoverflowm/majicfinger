import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { jarvisJobSchema } from "../contract/runtime.js";
import { authorizeOwnedRecord } from "./authorize.js";
import { JARVIS_CORE_LIMITS } from "./limits.js";
import { newId, nowIso } from "./ids.js";

export function createJobService({ store, now = () => Date.now() }) {
  async function enqueue({ actor, runId, type, payload = {}, maxAttempts }) {
    const stamp = nowIso(now());
    const job = {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      jobId: newId("job"),
      userId: actor.userId,
      runId,
      type,
      status: "queued",
      attempts: 0,
      maxAttempts: maxAttempts || JARVIS_CORE_LIMITS.jobMaxAttempts,
      leaseOwner: null,
      leaseUntil: null,
      checkpoint: {
        ...(payload || {}),
        actor: {
          userId: actor.userId,
          authKind: actor.authKind,
          sessionId: actor.sessionId,
          clientId: actor.clientId,
          isOwner: !!actor.isOwner,
          hasMembership: !!actor.hasMembership,
          membershipTier: actor.membershipTier,
          scopes: actor.scopes || [],
          locale: actor.locale,
          timezone: actor.timezone,
          authorizedProjectIds: actor.authorizedProjectIds || [],
        },
      },
      createdAt: stamp,
      updatedAt: stamp,
    };
    jarvisJobSchema.parse({
      ...job,
      leaseOwner: null,
      leaseUntil: null,
    });
    await store.putJob(job);
    return job;
  }

  async function get({ actor, jobId }) {
    const job = await store.getJob(jobId);
    const auth = authorizeOwnedRecord(actor, job);
    if (!auth.ok) {
      const err = new Error(auth.explanation);
      err.code = auth.errorCode;
      throw err;
    }
    return job;
  }

  async function claim({ workerId, leaseMs = JARVIS_CORE_LIMITS.jobLeaseMs }) {
    return store.claimJob({ workerId, now: now(), leaseMs });
  }

  async function heartbeat({ jobId, workerId, leaseMs = JARVIS_CORE_LIMITS.jobLeaseMs }) {
    return store.heartbeatJob({ jobId, workerId, now: now(), leaseMs });
  }

  async function complete({ jobId, workerId, checkpoint }) {
    const job = await store.getJob(jobId);
    if (!job || job.leaseOwner !== workerId) return null;
    job.status = "completed";
    job.leaseOwner = null;
    job.leaseUntil = null;
    if (checkpoint) job.checkpoint = checkpoint;
    job.updatedAt = nowIso(now());
    await store.putJob(job);
    return job;
  }

  async function fail({ jobId, workerId, error, retry = true }) {
    const job = await store.getJob(jobId);
    if (!job || job.leaseOwner !== workerId) return null;
    const exhausted = !retry || job.attempts >= job.maxAttempts;
    job.status = exhausted ? "dead" : "queued";
    job.error = String(error || "job_failed").slice(0, 500);
    job.leaseOwner = null;
    job.leaseUntil = null;
    job.updatedAt = nowIso(now());
    await store.putJob(job);
    return job;
  }

  async function checkpoint({ jobId, workerId, checkpoint }) {
    const job = await store.getJob(jobId);
    if (!job || job.leaseOwner !== workerId) return null;
    job.checkpoint = checkpoint;
    job.updatedAt = nowIso(now());
    await store.putJob(job);
    return job;
  }

  async function recoverExpiredLeases({ maxAttempts = JARVIS_CORE_LIMITS.jobMaxAttempts } = {}) {
    return store.recoverExpiredLeases({ now: now(), maxAttempts });
  }

  async function cancelForRun({ actor, runId }) {
    const jobs = await store.listJobs({ runId });
    const canceled = [];
    for (const job of jobs) {
      if (job.userId !== actor.userId && !actor.isOwner) continue;
      if (job.status === "completed" || job.status === "dead" || job.status === "canceled") continue;
      job.status = "canceled";
      job.leaseOwner = null;
      job.leaseUntil = null;
      job.updatedAt = nowIso(now());
      await store.putJob(job);
      canceled.push(job);
    }
    return canceled;
  }

  return {
    enqueue,
    get,
    claim,
    heartbeat,
    complete,
    fail,
    checkpoint,
    recoverExpiredLeases,
    cancelForRun,
  };
}
