import { createFixturePlannerPort } from "./fixtureTransport.js";
import { isJarvisFixtureTransport, isJarvisUiEnabled } from "./flag.js";
import { isJarvisFullPlatformEnabled } from "../core/flag.js";
import { createJarvisRuntime } from "../core/runtime.js";
import { loadJarvisCoreStore, loadJarvisPlannerProvider, isJarvisFixtureMode } from "../core/storeConfig.js";
import { buildActorContext } from "../core/actor.js";

const globalStore = globalThis;

function fixturePort() {
  if (!globalStore.__lycheeJarvisFixturePort) {
    globalStore.__lycheeJarvisFixturePort = createFixturePlannerPort();
  }
  return globalStore.__lycheeJarvisFixturePort;
}

function turnLog() {
  if (!globalStore.__lycheeJarvisTurnLog) globalStore.__lycheeJarvisTurnLog = new Map();
  return globalStore.__lycheeJarvisTurnLog;
}

async function uiRuntime() {
  if (!globalStore.__lycheeJarvisUiRuntime) {
    globalStore.__lycheeJarvisUiRuntime = (async () => {
      const store = await loadJarvisCoreStore();
      const provider = loadJarvisPlannerProvider();
      const runtime = createJarvisRuntime({
        store,
        provider,
        flagEnabled: isJarvisUiEnabled() || isJarvisFullPlatformEnabled(),
      });
      if (!globalStore.__lycheeJarvisUiWorker) {
        const worker = runtime.makeWorker(`ui-worker-${process.pid}`);
        globalStore.__lycheeJarvisUiWorker = worker;
        void worker.runLoop({ intervalMs: 50 });
      }
      return runtime;
    })();
  }
  return globalStore.__lycheeJarvisUiRuntime;
}

function actorFromTurn(turn) {
  const source = turn?.actor || {};
  const userId = source.userId || turn?.actorUserId;
  if (!userId) return null;
  return buildActorContext({
    userId,
    authKind: source.authKind || (turn.preview ? "preview_fixture" : "session"),
    sessionId: source.sessionId,
    clientId: turn.clientId || source.clientId,
    isOwner: Boolean(source.isOwner),
    hasMembership: Boolean(source.hasMembership),
    membershipTier: source.membershipTier,
    scopes: source.scopes,
    locale: source.locale || "en-US",
    timezone: source.timezone || "UTC",
    authorizedProjectIds: source.authorizedProjectIds || [],
  });
}

async function eventsFor(runtime, actor, runId) {
  return runtime.events.listForActor({ actor, runId });
}

async function waitForRun(runtime, actor, runId, { timeoutMs = 15_000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const run = await runtime.runs.get({ actor, runId });
    if (["completed", "failed", "canceled", "budget_exhausted", "needs_confirmation", "needs_clarification"].includes(run.status)) {
      return run;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return runtime.runs.get({ actor, runId });
}

/**
 * UI adapter onto the live core planner and executor.
 * Fixture transport remains available only when explicitly requested.
 * Voice and text share this same submit path.
 */
export async function submitUiTurn(turn) {
  if (isJarvisFixtureTransport()) {
    return fixturePort().submitTurn(turn);
  }

  const actor = actorFromTurn(turn);
  if (!actor) {
    return { error: "Sign in to use Jarvis.", status: 401 };
  }
  if (turn.preview && !isJarvisFixtureMode()) {
    return { error: "Preview fixture mode is not enabled.", status: 403 };
  }

  const idempotencyKey = String(turn?.idempotencyKey || "");

  let runtime;
  try {
    runtime = await uiRuntime();
  } catch (err) {
    return { error: err.message || "Jarvis runtime is unavailable.", status: 503 };
  }

  const turnReceiptKey = idempotencyKey ? `ui-turn:${actor.userId}:${idempotencyKey}` : "";
  if (turnReceiptKey) {
    const prior = await runtime.store.getReceipt(turnReceiptKey);
    if (prior?.result) return { ...prior.result, duplicate: true };
    if (runtime.store.claimReceipt) {
      const claimed = await runtime.store.claimReceipt(turnReceiptKey, { pending: true });
      if (!claimed.claimed) {
        if (claimed.receipt?.result) return { ...claimed.receipt.result, duplicate: true };
        const started = Date.now();
        while (Date.now() - started < 4000) {
          const waited = await runtime.store.getReceipt(turnReceiptKey);
          if (waited?.result) return { ...waited.result, duplicate: true };
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return { error: "The same turn is already running.", status: 409 };
      }
    }
  }
  if (idempotencyKey) {
    const memoryPrior = turnLog().get(`${actor.userId}:${idempotencyKey}`);
    if (memoryPrior) return { ...memoryPrior, duplicate: true };
  }

  try {
    let resolved;
    try {
      resolved = await runtime.sessions.resolveOwnedConversation({
        actor,
        conversationId: turn.conversationId || null,
        clientId: turn.clientId,
        locale: actor.locale,
        timezone: actor.timezone,
      });
    } catch (err) {
      const failed = { error: err.message || "Conversation is not available.", status: err.code === "TENANT_DENIED" ? 403 : 404 };
      if (turnReceiptKey) await runtime.store.putReceipt(turnReceiptKey, { result: failed });
      return failed;
    }

    await runtime.sessions.appendMessage({
      actor,
      conversationId: resolved.conversation.conversationId,
      role: "user",
      text: turn.text,
    });

    if (turn.clientContext) {
      await runtime.sessions.saveWorkingContext({
        actor,
        conversationId: resolved.conversation.conversationId,
        workingContext: { clientContext: turn.clientContext },
      });
    }

    const run = await runtime.runs.create({
      actor: { ...actor, clientId: turn.clientId },
      sessionId: resolved.session.sessionId,
      conversationId: resolved.conversation.conversationId,
      goal: turn.text,
      userText: turn.text,
    });

    if (turn.wait !== false) {
      await waitForRun(runtime, actor, run.runId);
    }

    const events = await eventsFor(runtime, actor, run.runId);
    const latest = await runtime.runs.get({ actor, runId: run.runId });
    const result = {
      duplicate: false,
      runId: run.runId,
      conversationId: resolved.conversation.conversationId,
      sessionId: resolved.session.sessionId,
      streamUrl: `/api/jarvis/ui/events?runId=${encodeURIComponent(run.runId)}`,
      events,
      status: latest.status,
      text: latest.resultText || "",
    };
    if (idempotencyKey) {
      turnLog().set(`${actor.userId}:${idempotencyKey}`, result);
      if (turnReceiptKey) await runtime.store.putReceipt(turnReceiptKey, { result });
    }
    return result;
  } catch (err) {
    if (turnReceiptKey) {
      await runtime.store.putReceipt(turnReceiptKey, {
        result: { error: err.message || "Jarvis turn failed.", status: 500 },
      });
    }
    throw err;
  }
}

export async function resolveUiApproval(input) {
  if (isJarvisFixtureTransport()) {
    return fixturePort().resolveApproval(input);
  }
  const actor = actorFromTurn(input);
  if (!actor) return { ok: false, events: [], reason: "signed_out", status: 401 };
  if (!input.confirmationId) {
    return { ok: false, events: [], reason: "confirmation_required" };
  }

  let runtime;
  try {
    runtime = await uiRuntime();
  } catch (err) {
    return { error: err.message || "Jarvis runtime is unavailable.", status: 503 };
  }

  let run;
  try {
    run = await runtime.runs.get({ actor, runId: input.runId });
  } catch (err) {
    return { ok: false, events: [], reason: err.code || "not_found", status: err.code === "TENANT_DENIED" ? 403 : 404 };
  }

  const pending = await runtime.store.getConfirmation(input.confirmationId);
  if (!pending || pending.userId !== actor.userId) {
    return { ok: false, events: [], reason: "confirmation_not_found", status: 404 };
  }
  if (pending.runId && pending.runId !== run.runId) {
    return { ok: false, events: [], reason: "confirmation_mismatch", status: 409 };
  }

  const approved = input.decision === "approved";
  try {
    await runtime.confirmations.resolve({
      token: input.confirmationId,
      actorUserId: actor.userId,
      approve: approved,
    });
  } catch (err) {
    return { ok: false, events: [], reason: err.code || "confirmation_invalid" };
  }

  await runtime.events.emit({
    type: "confirmation.resolved",
    actorUserId: actor.userId,
    runId: run.runId,
    payload: { confirmationId: input.confirmationId, decision: approved ? "approved" : "denied" },
  });

  if (approved) {
    const executed = await runtime.executor.execute(
      {
        schemaVersion: "1.0.0",
        commandId: pending.commandId || `cmd-confirm-${String(input.runId).slice(-12)}`,
        idempotencyKey: `idem-confirm-${input.confirmationId}`,
        capabilityId: pending.capabilityId,
        actor,
        args: pending.args || {},
        target: pending.target || undefined,
        expectedRevision: pending.expectedRevision ?? undefined,
        confirmationToken: input.confirmationId,
      },
      { ...actor, runId: run.runId },
      { run },
    );
    if (executed.status !== "success" && executed.status !== "partial" && executed.status !== "no_data") {
      const events = await eventsFor(runtime, actor, run.runId);
      return { ok: false, events, reason: executed.errorCode || executed.status, result: executed };
    }
  }

  const events = await eventsFor(runtime, actor, run.runId);
  return { ok: true, events };
}

export async function cancelUiRun(runId, turn = {}) {
  if (isJarvisFixtureTransport()) {
    return fixturePort().cancelRun(runId);
  }
  const actor = actorFromTurn(turn);
  if (!actor) return { error: "Sign in to use Jarvis.", status: 401 };
  try {
    const runtime = await uiRuntime();
    await runtime.runs.cancel({ actor, runId });
    const events = await eventsFor(runtime, actor, runId);
    return { ok: true, events };
  } catch (err) {
    return {
      ok: false,
      error: err.message || "Run is not available.",
      status: err.code === "TENANT_DENIED" ? 403 : 404,
    };
  }
}

export async function restoreUiConversation(actorInput, conversationId) {
  const actor = actorFromTurn({ actor: actorInput, actorUserId: actorInput?.userId });
  if (!actor) return { error: "Sign in to use Jarvis.", status: 401 };
  const runtime = await uiRuntime();
  try {
    return await runtime.sessions.restore({ actor, conversationId: conversationId || null });
  } catch (err) {
    return { error: err.message, status: err.code === "TENANT_DENIED" ? 403 : 404 };
  }
}

export async function listUiEvents({ actor: actorInput, runId, afterCursor }) {
  const actor = actorFromTurn({ actor: actorInput, actorUserId: actorInput?.userId });
  if (!actor) return { error: "Sign in to use Jarvis.", status: 401 };
  const runtime = await uiRuntime();
  await runtime.runs.get({ actor, runId });
  const events = await runtime.events.listForActor({ actor, runId, afterCursor });
  return { events };
}

export function uiPlannerTransportName() {
  return isJarvisFixtureTransport() ? "fixture" : "live";
}

export function resetUiRuntimeForTests() {
  if (globalStore.__lycheeJarvisUiWorker) {
    globalStore.__lycheeJarvisUiWorker.stop();
  }
  globalStore.__lycheeJarvisUiRuntime = null;
  globalStore.__lycheeJarvisUiWorker = null;
  globalStore.__lycheeJarvisTurnLog = new Map();
}

export async function getUiRuntimeForTests() {
  return uiRuntime();
}

/** Call site for voice metering. Does not change session or conversation stores. */
export async function getUiRuntimeForActor() {
  return uiRuntime();
}
