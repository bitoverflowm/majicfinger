import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { jarvisRunSchema } from "../contract/runtime.js";
import { authorizeOwnedRecord } from "./authorize.js";
import { newId, nowIso } from "./ids.js";

export function createRunService({ store, events, jobs, credits, now = () => Date.now() }) {
  async function create({ actor, sessionId, goal, conversationId, userText }) {
    if (!actor?.userId) {
      const err = new Error("Sign in to start a run");
      err.code = "SIGNED_OUT";
      throw err;
    }
    const stamp = nowIso(now());
    const run = jarvisRunSchema.parse({
      schemaVersion: JARVIS_CONTRACT_VERSION,
      runId: newId("run"),
      sessionId,
      userId: actor.userId,
      status: "queued",
      goal: String(goal || "").slice(0, 4000) || "Untitled run",
      generation: 1,
      cancelRequested: false,
      toolCallCount: 0,
      conversationId: conversationId || undefined,
      createdAt: stamp,
      updatedAt: stamp,
    });
    await store.putRun(run);
    await events.emit({
      type: "run.queued",
      actorUserId: actor.userId,
      runId: run.runId,
      clientId: actor.clientId,
      payload: { goal: run.goal },
    });
    if (jobs) {
      await jobs.enqueue({
        actor,
        runId: run.runId,
        type: "core.run",
        payload: {
          runId: run.runId,
          goal: run.goal,
          conversationId: conversationId || null,
          userText: userText || run.goal,
        },
      });
    }
    return run;
  }

  async function get({ actor, runId }) {
    const run = await store.getRun(runId);
    const auth = authorizeOwnedRecord(actor, run);
    if (!auth.ok) {
      const err = new Error(auth.explanation);
      err.code = auth.errorCode;
      throw err;
    }
    return run;
  }

  async function update(runId, patch) {
    const current = await store.getRun(runId);
    if (!current) return null;
    const next = { ...current, ...patch, updatedAt: nowIso(now()) };
    await store.putRun(next);
    return next;
  }

  async function markRunning(runId) {
    const run = await update(runId, { status: "running" });
    if (run) {
      await events.emit({
        type: "run.started",
        actorUserId: run.userId,
        runId,
        payload: { generation: run.generation },
      });
    }
    return run;
  }

  async function complete(runId, payload = {}) {
    const current = await store.getRun(runId);
    if (!current || current.status === "canceled") return current;
    const run = await update(runId, {
      status: "completed",
      resultText: payload.text || "",
      receipts: payload.receipts || [],
    });
    await events.emit({
      type: "run.completed",
      actorUserId: run.userId,
      runId,
      payload,
    });
    return run;
  }

  async function fail(runId, payload = {}) {
    const current = await store.getRun(runId);
    if (!current || current.status === "canceled") return current;
    const run = await update(runId, { status: "failed" });
    await events.emit({
      type: "run.failed",
      actorUserId: run.userId,
      runId,
      payload,
    });
    return run;
  }

  async function cancel({ actor, runId }) {
    const run = await get({ actor, runId });
    if (run.status === "completed" || run.status === "failed" || run.status === "canceled") {
      return run;
    }
    const next = await update(runId, {
      status: "canceled",
      cancelRequested: true,
      generation: run.generation + 1,
    });
    if (jobs) await jobs.cancelForRun({ actor, runId });
    if (credits?.release && store.listReservations) {
      const open = await store.listReservations({ status: "reserved" });
      for (const row of open) {
        if (row.actorUserId !== actor.userId) continue;
        const key = String(row.idempotencyKey || "");
        if (key === runId || key.startsWith(`${runId}:`)) {
          await credits.release({ actor, operationId: row.operationId, reason: "run_canceled" });
        }
      }
    }
    await events.emit({
      type: "run.canceled",
      actorUserId: actor.userId,
      runId,
      payload: { generation: next.generation },
    });
    return next;
  }

  async function incrementToolCalls(runId) {
    const current = await store.getRun(runId);
    if (!current) return null;
    return update(runId, { toolCallCount: (current.toolCallCount || 0) + 1 });
  }

  return { create, get, update, markRunning, complete, fail, cancel, incrementToolCalls };
}
