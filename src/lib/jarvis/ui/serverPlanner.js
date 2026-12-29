import { createFixturePlannerPort } from "./fixtureTransport.js";
import { isJarvisFixtureTransport, isJarvisUiEnabled } from "./flag.js";
import { isJarvisFullPlatformEnabled } from "../core/flag.js";
import { createJarvisRuntime } from "../core/runtime.js";
import { createMemoryStore } from "../core/stores/memory.js";
import { createOpenAiCompatibleAdapter } from "../core/openaiAdapter.js";
import { createFixtureProvider, providerAvailable } from "../core/provider.js";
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

function pendingApprovals() {
  if (!globalStore.__lycheeJarvisPendingApprovals) globalStore.__lycheeJarvisPendingApprovals = new Map();
  return globalStore.__lycheeJarvisPendingApprovals;
}

function isMongoUserId(userId) {
  return /^[a-fA-F0-9]{24}$/.test(String(userId || ""));
}

async function uiRuntime(actor) {
  const useMemory = !isMongoUserId(actor?.userId);
  const key = useMemory ? "__lycheeJarvisUiRuntimeMemory" : "__lycheeJarvisUiRuntime";
  if (!globalStore[key]) {
    globalStore[key] = (async () => {
      let store;
      if (useMemory) {
        store = createMemoryStore();
        await store.putAccount(actor.userId, {
          userId: actor.userId,
          balance: 0,
          reserved: 0,
          unlimited: true,
          lifetimeSpent: 0,
        });
      } else {
        try {
          const { createMongoStore } = await import("../core/stores/mongo.js");
          store = await createMongoStore();
        } catch {
          store = createMemoryStore();
        }
      }
      const provider = providerAvailable()
        ? createOpenAiCompatibleAdapter()
        : createFixtureProvider({
            script: [
              {
                text: "Planner model is not configured. Discovery tools still work.",
                toolCalls: [{ id: "discover-1", name: "tool_discover", capabilityId: "tool.discover", args: {} }],
              },
              { text: "Discovery complete. Existing product tools still work.", toolCalls: [] },
            ],
          });
      return createJarvisRuntime({
        store,
        provider,
        flagEnabled: isJarvisUiEnabled() || isJarvisFullPlatformEnabled(),
      });
    })();
  }
  return globalStore[key];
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
    isOwner: Boolean(source.isOwner || turn.isOwner),
    hasMembership: source.hasMembership !== false,
    membershipTier: source.membershipTier,
    scopes: source.scopes?.length
      ? source.scopes
      : ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    locale: source.locale || "en-US",
    timezone: source.timezone || "UTC",
    authorizedProjectIds: source.authorizedProjectIds || turn.authorizedProjectIds || [],
  });
}

async function eventsFor(runtime, actor, runId) {
  return runtime.events.listForActor({ actor, runId });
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

  const idempotencyKey = String(turn?.idempotencyKey || "");
  const prior = idempotencyKey ? turnLog().get(`${actor.userId}:${idempotencyKey}`) : null;
  if (prior) {
    return { ...prior, duplicate: true };
  }

  const runtime = await uiRuntime(actor);
  const { session, conversation } = await runtime.sessions.create({
    actor,
    clientId: turn.clientId,
    locale: actor.locale,
    timezone: actor.timezone,
  });
  const run = await runtime.runs.create({
    actor: { ...actor, clientId: turn.clientId },
    sessionId: session.sessionId,
    goal: turn.text,
  });
  const outcome = await runtime.planner.executeTurn({
    actor: { ...actor, runId: run.runId, sessionId: session.sessionId, clientId: turn.clientId },
    run,
    userText: turn.text,
  });

  const needs = (outcome.receipts || []).find(
    (row) => row.status === "needs_confirmation" && row.data?.confirmationToken,
  );
  if (needs) {
    pendingApprovals().set(run.runId, {
      actor,
      command: {
        capabilityId: needs.capabilityId,
        args: {},
        confirmationToken: needs.data.confirmationToken,
      },
      confirmationToken: needs.data.confirmationToken,
      runId: run.runId,
    });
  }

  const events = await eventsFor(runtime, actor, run.runId);
  const result = {
    duplicate: false,
    runId: run.runId,
    conversationId: turn.conversationId || conversation.conversationId,
    events,
    status: outcome.status,
    text: outcome.text,
  };
  if (idempotencyKey) turnLog().set(`${actor.userId}:${idempotencyKey}`, result);
  return result;
}

export async function resolveUiApproval(input) {
  if (isJarvisFixtureTransport()) {
    return fixturePort().resolveApproval(input);
  }
  const runtime = await uiRuntime(input.actor || pendingApprovals().get(input.runId)?.actor);
  const pending = pendingApprovals().get(input.runId);
  if (!pending) {
    return { ok: false, events: [], reason: "no_pending_approval" };
  }
  const token = input.confirmationId || pending.confirmationToken;
  const approved = input.decision === "approved";
  await runtime.confirmations.resolve({
    token,
    actorUserId: pending.actor.userId,
    approve: approved,
  });
  if (approved) {
    await runtime.executor.execute(
      {
        schemaVersion: "1.0.0",
        commandId: `cmd-confirm-${String(input.runId).slice(-12)}`,
        idempotencyKey: `idem-confirm-${String(input.runId).slice(-12)}`,
        capabilityId: pending.command.capabilityId,
        actor: pending.actor,
        args: pending.command.args || {},
        confirmationToken: token,
      },
      pending.actor,
    );
  }
  pendingApprovals().delete(input.runId);
  const events = await eventsFor(runtime, pending.actor, input.runId);
  return { ok: true, events };
}

export async function cancelUiRun(runId, turn = {}) {
  if (isJarvisFixtureTransport()) {
    return fixturePort().cancelRun(runId);
  }
  const actor = actorFromTurn(turn);
  if (!actor) return { error: "Sign in to use Jarvis.", status: 401 };
  const runtime = await uiRuntime(actor);
  await runtime.runs.cancel({ actor, runId });
  const events = await eventsFor(runtime, actor, runId);
  return { ok: true, events };
}

export function uiPlannerTransportName() {
  return isJarvisFixtureTransport() ? "fixture" : "live";
}
