/**
 * Authenticated client intents. Success requires an independent ACK with readback
 * from the targeted client. Queueing alone is never success.
 */

import { isLiveClient, noteLiveClient } from "./clientContextStore.js";

const globalStore = globalThis;

function intents() {
  if (!globalStore.__lycheeJarvisClientIntents) {
    globalStore.__lycheeJarvisClientIntents = new Map();
  }
  return globalStore.__lycheeJarvisClientIntents;
}

function waiters() {
  if (!globalStore.__lycheeJarvisClientIntentWaiters) {
    globalStore.__lycheeJarvisClientIntentWaiters = new Map();
  }
  return globalStore.__lycheeJarvisClientIntentWaiters;
}

let seq = 0;

export function resetClientIntentBus() {
  intents().clear();
  waiters().clear();
  seq = 0;
}

export function nextClientOperationId() {
  seq += 1;
  return `cli-op-${Date.now().toString(36)}-${seq}`;
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

export function enqueueClientIntent(intent) {
  const operationId = String(intent.operationId || nextClientOperationId());
  const row = {
    operationId,
    userId: String(intent.userId || ""),
    clientId: String(intent.clientId || ""),
    kind: String(intent.kind || ""),
    surface: String(intent.surface || ""),
    target: clone(intent.target || {}),
    expectedRevision: intent.expectedRevision ?? null,
    expectedState: clone(intent.expectedState || null),
    payload: clone(intent.payload || {}),
    status: "queued",
    createdAt: Date.now(),
    ack: null,
  };
  if (!row.userId || !row.clientId || !row.kind) {
    throw new Error("Client intent needs userId, clientId, and kind");
  }
  intents().set(operationId, row);
  return clone(row);
}

export function expireClientIntent(operationId) {
  const row = intents().get(String(operationId || ""));
  if (!row || row.status !== "queued") return row ? clone(row) : null;
  row.status = "expired";
  const waiter = waiters().get(row.operationId);
  if (waiter) {
    waiters().delete(row.operationId);
    waiter(clone(row));
  }
  return clone(row);
}

export function listPendingClientIntents({ userId, clientId }) {
  noteLiveClient({ userId, clientId });
  return [...intents().values()]
    .filter(
      (row) =>
        row.userId === String(userId) &&
        row.clientId === String(clientId) &&
        row.status === "queued",
    )
    .map(clone);
}

export function readClientIntent(operationId) {
  const row = intents().get(String(operationId || ""));
  return row ? clone(row) : null;
}

export function acknowledgeClientIntent({
  userId,
  clientId,
  operationId,
  applied,
  readback,
  error,
}) {
  const row = intents().get(String(operationId || ""));
  if (!row) return { ok: false, reason: "unknown_operation" };
  if (row.userId !== String(userId) || row.clientId !== String(clientId)) {
    return { ok: false, reason: "foreign_client" };
  }
  if (row.status !== "queued") return { ok: true, replay: true, intent: clone(row) };
  row.status = applied ? "acked" : "failed";
  row.ack = {
    applied: Boolean(applied),
    readback: clone(readback || null),
    error: error ? String(error).slice(0, 300) : "",
    at: Date.now(),
  };
  const waiter = waiters().get(row.operationId);
  if (waiter) {
    waiters().delete(row.operationId);
    waiter(clone(row));
  }
  return { ok: true, intent: clone(row) };
}

export function waitForClientAck(operationId, { timeoutMs = 4000 } = {}) {
  const existing = intents().get(String(operationId || ""));
  if (!existing) return Promise.resolve({ ok: false, reason: "unknown_operation" });
  if (existing.status !== "queued") {
    return Promise.resolve({
      ok: existing.status === "acked",
      intent: clone(existing),
    });
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiters().delete(existing.operationId);
      const latest = intents().get(existing.operationId);
      // Keep status "queued" so dashboard polling can still deliver and apply the mutation.
      resolve({ ok: false, reason: "ack_timeout", intent: latest ? clone(latest) : null });
    }, timeoutMs);
    waiters().set(existing.operationId, (intent) => {
      clearTimeout(timer);
      resolve({ ok: intent.status === "acked", intent });
    });
  });
}

export async function deliverClientIntent(
  intent,
  { timeoutMs = 4000, requireLive = true, liveStaleMs = 30000 } = {},
) {
  const queued = enqueueClientIntent(intent);
  if (
    requireLive &&
    intent.userId &&
    intent.clientId &&
    !isLiveClient({ userId: intent.userId, clientId: intent.clientId, staleMs: liveStaleMs })
  ) {
    return { ok: false, reason: "client_unavailable", intent: queued };
  }
  const waited = await waitForClientAck(queued.operationId, { timeoutMs });
  if (!waited.ok) {
    if (
      requireLive &&
      (waited.reason === "ack_timeout" || waited.reason === "unknown_operation") &&
      !isLiveClient({ userId: intent.userId, clientId: intent.clientId, staleMs: liveStaleMs })
    ) {
      return { ok: false, reason: "client_unavailable", intent: waited.intent };
    }
    return waited;
  }
  const readback = waited.intent?.ack?.readback;
  if (readback == null) {
    return { ok: false, reason: "missing_readback", intent: waited.intent };
  }
  return { ok: true, intent: waited.intent, readback };
}
