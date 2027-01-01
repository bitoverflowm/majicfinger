import { parseJarvisEvent } from "../contract/event.js";
import { capabilityResultSchema } from "../contract/result.js";
import { createJarvisId, nowIso } from "./ids.js";
import { capabilityLabel } from "./publicLabels.js";

function asResult(payload) {
  if (!payload || typeof payload !== "object") return null;
  try {
    return capabilityResultSchema.parse(payload.result || payload);
  } catch {
    return null;
  }
}

function settleRunningSteps(steps, status) {
  return (steps || []).map((step) =>
    step.status === "running" || step.status === "queued" ? { ...step, status } : step,
  );
}

export function isOpenRunStatus(status) {
  return status === "queued" || status === "running";
}

/** Leave Working even when the run already finished or Stop has no terminal event yet. */
export function clearWorkingRun(conversation, status = "canceled") {
  const nextStatus = status || "canceled";
  return {
    ...conversation,
    runStatus: nextStatus,
    steps: settleRunningSteps(conversation?.steps, nextStatus === "completed" ? "completed" : nextStatus),
    streamingText: "",
    updatedAt: nowIso(),
  };
}

function lastMessage(messages) {
  return messages?.[messages.length - 1] || null;
}

/** Keep one copy of the user line when a reused conversation already recorded this turn. */
export function appendTurnUserMessage(conversation, text) {
  const messages = [...(conversation.messages || [])];
  const last = lastMessage(messages);
  const previous = messages[messages.length - 2];
  if (last?.role === "user" && last.content === text) {
    return { ...conversation, messages };
  }
  if (previous?.role === "user" && previous.content === text && last?.role === "assistant") {
    return { ...conversation, messages };
  }
  messages.push({
    id: createJarvisId("msg"),
    role: "user",
    content: text,
    createdAt: nowIso(),
  });
  return { ...conversation, messages };
}

export function reduceJarvisEvents(conversation, events = []) {
  const next = {
    ...conversation,
    messages: [...(conversation.messages || [])],
    receipts: [...(conversation.receipts || [])],
    steps: [...(conversation.steps || [])],
    pendingApproval: conversation.pendingApproval || null,
    runId: conversation.runId || null,
    runStatus: conversation.runStatus || "idle",
    streamingText: conversation.streamingText || "",
    appliedEventIds: [...(conversation.appliedEventIds || [])],
  };
  const seen = new Set(next.appliedEventIds);

  for (const raw of events) {
    const event = parseJarvisEvent(raw);
    if (event.eventId && seen.has(event.eventId)) continue;
    if (event.eventId) {
      seen.add(event.eventId);
      next.appliedEventIds.push(event.eventId);
    }
    next.runId = event.runId || next.runId;
    const payload = event.payload || {};

    if (event.type === "run.queued" || event.type === "run.started") {
      next.runStatus = event.type === "run.queued" ? "queued" : "running";
      if (event.type === "run.queued") next.steps = [];
    }
    if (event.type === "run.progress") {
      next.runStatus = "running";
      if (typeof payload.textDelta === "string") {
        next.streamingText += payload.textDelta;
      }
      if (typeof payload.publicSummary === "string") {
        next.steps.push({
          id: event.eventId,
          label: payload.publicSummary,
          status: payload.status || "running",
        });
      }
    }
    if (event.type === "command.accepted") {
      next.steps.push({
        id: event.commandId || event.eventId,
        label: payload.capabilityId
          ? capabilityLabel(payload.capabilityId)
          : "Command accepted",
        status: "running",
      });
    }
    if (event.type === "command.completed" || event.type === "command.rejected") {
      const result = asResult(payload);
      if (result) {
        next.receipts.push({
          id: result.operationId,
          status: result.status,
          capabilityId: result.capabilityId,
          explanation: result.explanation,
          sources: result.sources || [],
          refs: result.refs || [],
          cost: result.cost || null,
          followUp: result.followUp || null,
          revision: result.revision,
          data: result.data || null,
        });
      }
      next.steps = next.steps.map((step) =>
        step.id === event.commandId
          ? { ...step, status: event.type === "command.rejected" ? "error" : "completed" }
          : step,
      );
    }
    if (event.type === "confirmation.requested" && payload.confirmationId) {
      next.pendingApproval = {
        confirmationId: payload.confirmationId,
        title: payload.title || "Approve this action?",
        operation: payload.operation || payload.capabilityId || "Requested action",
        scope: payload.scope || "Current selection",
        visibility: payload.visibility || "private",
        estimatedCredits: payload.estimatedCredits ?? 0,
        consequence: payload.consequence || "This action needs an explicit decision.",
        expiresAt: payload.expiresAt || null,
        status: "pending",
      };
    }
    if (event.type === "confirmation.resolved") {
      next.pendingApproval = next.pendingApproval
        ? {
            ...next.pendingApproval,
            status: payload.decision === "approved" ? "approved" : "denied",
          }
        : null;
    }
    if (event.type === "run.completed") {
      next.runStatus = "completed";
      next.steps = settleRunningSteps(next.steps, "completed");
      const text =
        (typeof payload.text === "string" && payload.text) ||
        next.streamingText ||
        "";
      const last = lastMessage(next.messages);
      if (text && !(last?.role === "assistant" && last.content === text)) {
        next.messages.push({
          id: event.eventId,
          role: "assistant",
          content: text,
          createdAt: event.occurredAt || nowIso(),
          sources: payload.sources || [],
        });
      }
      next.streamingText = "";
    }
    if (event.type === "run.failed") {
      next.runStatus = "error";
      next.steps = settleRunningSteps(next.steps, "error");
      next.messages.push({
        id: event.eventId,
        role: "assistant",
        content:
          payload.explanation ||
          "The run failed. Your last message is preserved so you can retry.",
        createdAt: event.occurredAt || nowIso(),
        error: true,
      });
      next.streamingText = "";
    }
    if (event.type === "run.canceled") {
      next.runStatus = "canceled";
      next.steps = settleRunningSteps(next.steps, "canceled");
      next.streamingText = "";
    }
    if (event.type === "meter.settled" && payload.chargedCredits != null) {
      next.lastCharge = payload.chargedCredits;
    }
  }

  next.updatedAt = nowIso();
  return next;
}
