import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { parseJarvisEvent } from "../contract/event.js";
import { capabilityResultSchema } from "../contract/result.js";
import ACTOR from "../contract/fixtures/actor.json";
import COMMAND from "../contract/fixtures/command.json";
import RESULT from "../contract/fixtures/result.json";
import EVENT from "../contract/fixtures/event.json";
import METER from "../contract/fixtures/metering.json";
import { createJarvisId, nowIso } from "./ids.js";
import { createSubmitLog } from "./transcriptDedup.js";

function event(partial) {
  return parseJarvisEvent({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    occurredAt: nowIso(),
    actorUserId: ACTOR.userId,
    payload: {},
    ...partial,
  });
}

function needsApproval(text) {
  return /\b(publish|delete|unpublish|share publicly|post to x)\b/i.test(text);
}

function discoverLike(text) {
  return /\b(what can you do|discover|catalog|list registered)\b/i.test(text);
}

/**
 * Fixture replay of the published contract. This is not a planner.
 * It never invents market numbers, never calls a model, and never executes tools.
 */
export function createFixturePlannerPort() {
  const submits = createSubmitLog();
  const runs = new Map();

  function submitTurn(turn) {
    const idempotencyKey = String(turn?.idempotencyKey || "");
    const accepted = submits.accept(idempotencyKey, turn);
    if (!accepted.accepted) {
      const prior = [...runs.values()].find(
        (run) => run.idempotencyKey === idempotencyKey,
      );
      return {
        duplicate: true,
        runId: prior?.runId || null,
        events: prior?.events || [],
        conversationId: turn?.conversationId || null,
      };
    }

    const text = String(turn?.text || "").trim();
    const runId = createJarvisId("run");
    const commandId = createJarvisId("cmd");
    const clientId = turn?.clientId || ACTOR.clientId;
    const events = [];

    events.push(
      event({
        eventId: createJarvisId("evt"),
        type: "run.queued",
        runId,
        clientId,
        payload: { source: turn?.source || "text" },
      }),
    );
    events.push(
      event({
        eventId: createJarvisId("evt"),
        type: "run.started",
        runId,
        clientId,
        payload: { publicSummary: "Queued against the published contract fixtures." },
      }),
    );
    events.push(
      event({
        eventId: createJarvisId("evt"),
        type: "run.progress",
        runId,
        clientId,
        payload: {
          publicSummary: "Replaying checkpoint fixtures. No planner is running in this transport.",
          status: "running",
        },
      }),
    );

    const capabilityId = discoverLike(text)
      ? COMMAND.capabilityId
      : RESULT.capabilityId;

    events.push(
      event({
        ...EVENT,
        eventId: createJarvisId("evt"),
        type: "command.accepted",
        runId,
        commandId,
        clientId,
        occurredAt: nowIso(),
        payload: { capabilityId, status: "accepted" },
      }),
    );

    if (needsApproval(text)) {
      events.push(
        event({
          eventId: createJarvisId("evt"),
          type: "confirmation.requested",
          runId,
          commandId,
          clientId,
          payload: {
            confirmationId: createJarvisId("cfm"),
            title: "Approve this action?",
            operation: text,
            capabilityId,
            scope: "Current conversation",
            visibility: "private",
            estimatedCredits: METER.estimatedCredits,
            consequence:
              "This fixture asks for an explicit decision. Nothing is published or deleted.",
          },
        }),
      );
      const run = {
        runId,
        commandId,
        clientId,
        idempotencyKey,
        events,
        waiting: true,
        text,
      };
      runs.set(runId, run);
      return { duplicate: false, runId, events, conversationId: turn.conversationId };
    }

    const result = capabilityResultSchema.parse({
      ...RESULT,
      capabilityId,
      operationId: createJarvisId("op"),
      status: discoverLike(text) ? "unavailable" : RESULT.status,
      explanation: discoverLike(text)
        ? "Capability discovery is contract-only in this checkpoint. Executors are not wired yet."
        : RESULT.explanation,
    });

    events.push(
      event({
        eventId: createJarvisId("evt"),
        type: "command.completed",
        runId,
        commandId,
        clientId,
        payload: { result },
      }),
    );
    events.push(
      event({
        eventId: createJarvisId("evt"),
        type: "meter.settled",
        runId,
        clientId,
        payload: {
          estimatedCredits: METER.estimatedCredits,
          chargedCredits: METER.actualCredits ?? 0,
          reservationId: METER.reservationId,
        },
      }),
    );
    events.push(
      event({
        eventId: createJarvisId("evt"),
        type: "run.completed",
        runId,
        clientId,
        payload: {
          text: result.explanation,
          sources: result.sources,
        },
      }),
    );

    runs.set(runId, {
      runId,
      commandId,
      clientId,
      idempotencyKey,
      events,
      waiting: false,
      text,
    });
    return { duplicate: false, runId, events, conversationId: turn.conversationId };
  }

  function resolveApproval({ runId, decision }) {
    const run = runs.get(runId);
    if (!run || !run.waiting) {
      return { ok: false, events: [], reason: "no_pending_approval" };
    }
    const events = [
      event({
        eventId: createJarvisId("evt"),
        type: "confirmation.resolved",
        runId,
        commandId: run.commandId,
        clientId: run.clientId,
        payload: { decision: decision === "approved" ? "approved" : "denied" },
      }),
    ];
    if (decision === "approved") {
      events.push(
        event({
          eventId: createJarvisId("evt"),
          type: "run.completed",
          runId,
          clientId: run.clientId,
          payload: {
            text: "Approval recorded. The fixture transport does not execute the requested side effect.",
          },
        }),
      );
    } else {
      events.push(
        event({
          eventId: createJarvisId("evt"),
          type: "run.canceled",
          runId,
          clientId: run.clientId,
          payload: { reason: "denied" },
        }),
      );
    }
    run.waiting = false;
    run.events = run.events.concat(events);
    return { ok: true, events };
  }

  function cancelRun(runId) {
    if (!runId) return { ok: false, events: [] };
    const run = runs.get(runId);
    if (!run) return { ok: false, events: [] };
    const events = [
      event({
        eventId: createJarvisId("evt"),
        type: "run.canceled",
        runId,
        clientId: run.clientId,
        payload: { reason: "user_stop" },
      }),
    ];
    run.events = run.events.concat(events);
    run.waiting = false;
    return { ok: true, events };
  }

  return {
    kind: "fixture",
    submitTurn,
    resolveApproval,
    cancelRun,
    submitCount() {
      return submits.count();
    },
  };
}

export function fixtureActor() {
  return { ...ACTOR };
}
