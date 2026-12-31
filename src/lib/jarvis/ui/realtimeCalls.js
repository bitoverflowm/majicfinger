/**
 * Server-owned Realtime call reservations. A client secret is not a duration cap.
 * Hangup uses the documented WebRTC hangup operation when a call id is known.
 */

import { VOICE_LIMITS } from "./voiceMeter.js";

const globalStore = globalThis;

function calls() {
  if (!globalStore.__lycheeJarvisRealtimeCalls) globalStore.__lycheeJarvisRealtimeCalls = new Map();
  return globalStore.__lycheeJarvisRealtimeCalls;
}

export function resetRealtimeCalls() {
  calls().clear();
}

export function reserveRealtimeCall({
  userId,
  conversationId,
  operationId,
  now = Date.now(),
  maxMs = VOICE_LIMITS.sessionMaxMs,
  idleMs = VOICE_LIMITS.sessionIdleMs,
} = {}) {
  const existingOpen = [...calls().values()].find(
    (row) => row.userId === userId && row.status === "reserved" && !row.callId,
  );
  if (existingOpen) {
    return { ok: false, reason: "reservation_pending", call: existingOpen };
  }
  const row = {
    userId: String(userId || ""),
    conversationId: conversationId || null,
    operationId: String(operationId || ""),
    callId: "",
    status: "reserved",
    createdAt: now,
    lastActivityAt: now,
    expiresAt: now + maxMs,
    idleMs,
    maxMs,
  };
  calls().set(row.operationId, row);
  return { ok: true, call: row };
}

export function bindRealtimeCallId({ operationId, callId, userId, now = Date.now() }) {
  const row = calls().get(String(operationId || ""));
  if (!row || row.userId !== String(userId)) return { ok: false, reason: "unknown_reservation" };
  if (row.callId && row.callId !== callId) return { ok: false, reason: "call_already_bound" };
  const duplicate = [...calls().values()].find((item) => item.callId && item.callId === callId && item.operationId !== row.operationId);
  if (duplicate) return { ok: false, reason: "duplicate_call" };
  row.callId = String(callId || "");
  row.status = "active";
  row.lastActivityAt = now;
  return { ok: true, call: row };
}

export function noteRealtimeActivity(operationId, now = Date.now()) {
  const row = calls().get(String(operationId || ""));
  if (!row) return null;
  row.lastActivityAt = now;
  return row;
}

export function listExpiredRealtimeCalls(now = Date.now()) {
  return [...calls().values()].filter((row) => {
    if (row.status === "ended" || row.status === "hung_up") return false;
    if (now >= row.expiresAt) return true;
    if (now - row.lastActivityAt >= row.idleMs) return true;
    return false;
  });
}

export async function hangupRealtimeCall({
  callId,
  apiKey,
  fetchImpl = fetch,
} = {}) {
  if (!callId) return { ok: false, reason: "missing_call_id" };
  if (!apiKey) return { ok: false, reason: "voice_not_configured" };
  const response = await fetchImpl(`https://api.openai.com/v1/realtime/calls/${encodeURIComponent(callId)}/hangup`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  return { ok: response.ok, status: response.status };
}

export async function enforceRealtimeCallLimits({
  now = Date.now(),
  apiKey,
  fetchImpl = fetch,
  hangup = hangupRealtimeCall,
} = {}) {
  const expired = listExpiredRealtimeCalls(now);
  const results = [];
  for (const row of expired) {
    if (row.callId) {
      results.push(await hangup({ callId: row.callId, apiKey, fetchImpl }));
    } else {
      results.push({ ok: true, reason: "orphan_reservation" });
    }
    row.status = "hung_up";
    row.endedAt = now;
  }
  return { expired: expired.map((row) => row.operationId), results };
}

export function endRealtimeCall(operationId, now = Date.now()) {
  const row = calls().get(String(operationId || ""));
  if (!row) return null;
  row.status = "ended";
  row.endedAt = now;
  return row;
}

export function readRealtimeCall(operationId) {
  return calls().get(String(operationId || "")) || null;
}
