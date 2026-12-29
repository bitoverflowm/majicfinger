import { createJarvisId } from "./ids.js";
import { createTranscriptGate } from "./transcriptDedup.js";

/**
 * Browser/client adapter for the backend planner contract.
 * Text and finalized voice transcripts use the same submit path.
 */
export function createPlannerClient({ transport, gate } = {}) {
  const transcriptGate = gate || createTranscriptGate();
  const clientId = createJarvisId("cli");

  async function postJson(url, body) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data?.error || `Request failed (${response.status})`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async function submitTurn({
    text,
    conversationId,
    source = "text",
    segmentId,
    turnId,
    isFinal = true,
  }) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return { skipped: true, reason: "empty" };

    if (source === "voice") {
      const decision = transcriptGate.consider({
        text: trimmed,
        segmentId,
        turnId: turnId || conversationId,
        isFinal,
        source,
      });
      if (!decision.submit) {
        return { skipped: true, reason: decision.reason, duplicate: true };
      }
    }

    const idempotencyKey = segmentId
      ? `voice:${segmentId}`
      : createJarvisId("idem");

    if (transport?.submitTurn) {
      return transport.submitTurn({
        text: trimmed,
        conversationId,
        source,
        segmentId,
        turnId,
        clientId,
        idempotencyKey,
      });
    }

    return postJson("/api/jarvis/ui/turns", {
      text: trimmed,
      conversationId,
      source,
      segmentId: segmentId || null,
      turnId: turnId || null,
      clientId,
      idempotencyKey,
    });
  }

  async function resolveApproval({ runId, decision, confirmationId }) {
    if (transport?.resolveApproval) {
      return transport.resolveApproval({ runId, decision, confirmationId });
    }
    return postJson("/api/jarvis/ui/confirm", { runId, decision, confirmationId });
  }

  async function cancelRun(runId) {
    if (transport?.cancelRun) return transport.cancelRun(runId);
    return postJson("/api/jarvis/ui/cancel", { runId });
  }

  return {
    clientId,
    submitTurn,
    resolveApproval,
    cancelRun,
    transcriptGate,
  };
}
