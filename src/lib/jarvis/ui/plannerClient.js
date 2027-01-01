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
    clientContext,
    clientId: turnClientId,
  }) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return { skipped: true, reason: "empty" };

    if (source === "voice") {
      const decision = transcriptGate.consider({
        text: trimmed,
        segmentId,
        turnId: turnId || createJarvisId("vturn"),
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
        clientId: turnClientId || clientId,
        idempotencyKey,
        clientContext: clientContext || null,
      });
    }

    return postJson("/api/jarvis/ui/turns", {
      text: trimmed,
      conversationId,
      source,
      segmentId: segmentId || null,
      turnId: turnId || null,
      clientId: turnClientId || clientId,
      idempotencyKey,
      clientContext: clientContext || null,
    });
  }

  async function resolveApproval({ runId, decision, confirmationId, clientId: confirmClientId }) {
    if (!runId || !confirmationId || (decision !== "approved" && decision !== "denied")) {
      return { ok: false, skipped: true, reason: "confirmation_required" };
    }
    if (transport?.resolveApproval) {
      return transport.resolveApproval({ runId, decision, confirmationId, clientId: confirmClientId });
    }
    return postJson("/api/jarvis/ui/confirm", {
      runId,
      confirmationId,
      decision,
      clientId: confirmClientId || clientId,
    });
  }

  async function cancelRun(runId, extra = {}) {
    if (transport?.cancelRun) return transport.cancelRun(runId, extra);
    return postJson("/api/jarvis/ui/cancel", { runId: runId || null, ...extra });
  }

  function cancelRunKeepalive({ runId, conversationId } = {}) {
    if (typeof fetch !== "function") return;
    const body = JSON.stringify({
      runId: runId || null,
      conversationId: conversationId || null,
    });
    try {
      void fetch("/api/jarvis/ui/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body,
        keepalive: true,
      });
    } catch {
      /* page is unloading */
    }
  }

  async function cancelOrphanedRuns(ownedRunIds = []) {
    if (transport?.cancelOrphanedRuns) return transport.cancelOrphanedRuns(ownedRunIds);
    return postJson("/api/jarvis/ui/cancel", {
      orphaned: true,
      ownedRunIds: ownedRunIds || [],
    });
  }

  return {
    clientId,
    submitTurn,
    resolveApproval,
    cancelRun,
    cancelRunKeepalive,
    cancelOrphanedRuns,
    transcriptGate,
  };
}
