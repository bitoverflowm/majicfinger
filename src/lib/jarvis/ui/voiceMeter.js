/**
 * Voice endpoint metering. Uses the existing credit service; does not rewrite it.
 */

import { createCreditService } from "../core/credits.js";
import { createMemoryStore } from "../core/stores/memory.js";
import { JARVIS_PRICE_WEIGHTS } from "../core/priceSchedule.js";

export const VOICE_LIMITS = Object.freeze({
  transcribeMaxBytes: 4_000_000,
  transcribeMaxDurationMs: 60_000,
  speakMaxChars: 1200,
  sessionMaxMs: 60_000,
  sessionIdleMs: 15_000,
  rateWindowMs: 60_000,
  rateMax: 20,
});

const VOICE_CAPABILITIES = Object.freeze({
  session: { id: "voice.session", usageCategory: "voice" },
  transcribe: { id: "voice.transcribe", usageCategory: "voice" },
  speak: { id: "voice.speak", usageCategory: "voice" },
});

const globalStore = globalThis;

function rateMap() {
  if (!globalStore.__lycheeJarvisVoiceRate) globalStore.__lycheeJarvisVoiceRate = new Map();
  return globalStore.__lycheeJarvisVoiceRate;
}

function receipts() {
  if (!globalStore.__lycheeJarvisVoiceReceipts) globalStore.__lycheeJarvisVoiceReceipts = new Map();
  return globalStore.__lycheeJarvisVoiceReceipts;
}

let creditRuntime = null;

export function resetVoiceMeter() {
  rateMap().clear();
  receipts().clear();
  creditRuntime = null;
}

export function setVoiceCreditRuntime(runtime) {
  creditRuntime = runtime;
}

async function defaultCredits() {
  if (creditRuntime?.credits) return creditRuntime;
  const store = createMemoryStore();
  creditRuntime = { store, credits: createCreditService({ store }) };
  return creditRuntime;
}

export function checkVoiceRateLimit(userId, { now = Date.now(), kind = "voice" } = {}) {
  const key = `${userId}:${kind}`;
  const windowStart = now - VOICE_LIMITS.rateWindowMs;
  const hits = (rateMap().get(key) || []).filter((stamp) => stamp > windowStart);
  if (hits.length >= VOICE_LIMITS.rateMax) {
    rateMap().set(key, hits);
    return { ok: false, reason: "rate_limited", retryAfterMs: hits[0] + VOICE_LIMITS.rateWindowMs - now };
  }
  hits.push(now);
  rateMap().set(key, hits);
  return { ok: true };
}

export function estimateTranscribeDurationMs(byteLength) {
  const bytes = Math.max(0, Number(byteLength) || 0);
  return Math.ceil(bytes / 16);
}

export function validateVoiceInput({ kind, bytes = 0, text = "", durationMs } = {}) {
  if (kind === "transcribe") {
    if (bytes <= 0) return { ok: false, status: 400, error: "Audio payload is required" };
    if (bytes > VOICE_LIMITS.transcribeMaxBytes) return { ok: false, status: 413, error: "Audio payload too large" };
    const duration = durationMs == null ? estimateTranscribeDurationMs(bytes) : Number(durationMs);
    if (duration > VOICE_LIMITS.transcribeMaxDurationMs) {
      return { ok: false, status: 413, error: "Audio duration exceeds the voice limit" };
    }
  }
  if (kind === "speak") {
    const input = String(text || "").trim();
    if (!input) return { ok: false, status: 400, error: "Text is required" };
    if (input.length > VOICE_LIMITS.speakMaxChars) return { ok: false, status: 400, error: "Spoken text is too long" };
  }
  return { ok: true };
}

function receiptKey(userId, operationId) {
  return `${userId}:${operationId}`;
}

function voiceReceiptStoreKey(userId, operationId) {
  return `voice:${userId}:${operationId}`;
}

async function readDurableVoiceReceipt(store, userId, operationId) {
  const local = receipts().get(receiptKey(userId, operationId));
  if (local) return local;
  if (!store?.getReceipt) return null;
  const stored = await store.getReceipt(voiceReceiptStoreKey(userId, operationId));
  if (stored?.receipt) {
    receipts().set(receiptKey(userId, operationId), stored.receipt);
    return stored.receipt;
  }
  return null;
}

async function writeDurableVoiceReceipt(store, receipt) {
  receipts().set(receiptKey(receipt.userId, receipt.operationId), receipt);
  if (store?.putReceipt) await store.putReceipt(voiceReceiptStoreKey(receipt.userId, receipt.operationId), { receipt });
}

export async function reserveVoiceUsage({
  actor,
  kind,
  operationId,
  idempotencyKey,
  credits,
  store,
  payloadHash,
} = {}) {
  const existing = await readDurableVoiceReceipt(store, actor.userId, operationId);
  if (existing) {
    if (payloadHash && existing.payloadHash && existing.payloadHash !== payloadHash) {
      return { ok: false, status: 409, error: "This voice operation was already used with a different request.", code: "IDEMPOTENCY_PAYLOAD_MISMATCH" };
    }
    return { ok: true, replay: true, receipt: existing };
  }

  const runtime = credits ? { credits } : await defaultCredits();
  const capability = VOICE_CAPABILITIES[kind] || VOICE_CAPABILITIES.session;
  const reserved = await runtime.credits.reserve({
    actor,
    operationId,
    idempotencyKey: idempotencyKey || operationId,
    capability,
    estimatedCredits: JARVIS_PRICE_WEIGHTS.voice,
  });
  if (!reserved.ok) {
    return {
      ok: false,
      status: reserved.code === "IDEMPOTENCY_PAYLOAD_MISMATCH" ? 409 : 402,
      error: reserved.message || "Not enough credits for this voice action.",
      code: reserved.code || "CREDITS_EXHAUSTED",
    };
  }
  if (reserved.replay) {
    const current = await readDurableVoiceReceipt(store, actor.userId, operationId);
    if (current) return { ok: true, replay: true, receipt: current, reservation: reserved.reservation };
  }
  const receipt = {
    operationId,
    kind,
    userId: actor.userId,
    reservationId: reserved.reservation.reservationId,
    estimatedCredits: reserved.reservation.estimatedCredits,
    status: "reserved",
    payloadHash: payloadHash || "",
    createdAt: reserved.reservation.createdAt,
  };
  await writeDurableVoiceReceipt(store, receipt);
  return { ok: true, replay: Boolean(reserved.replay), receipt, reservation: reserved.reservation };
}

/** One funded voice operation may enter the provider once. A pending replay waits and does not call again. */
export async function claimVoiceExecution({ actor, operationId, store, credits }) {
  if (credits?.claimExecution) {
    const claimed = await credits.claimExecution({ actor, operationId, leaseOwner: operationId });
    if (!claimed.claimed) return { ok: false, replay: true, receipt: await readDurableVoiceReceipt(store, actor.userId, operationId) };
  }
  return { ok: true, replay: false };
}

export async function waitForVoiceSettlement({ actor, operationId, store, timeoutMs = 2000 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const receipt = await readDurableVoiceReceipt(store, actor.userId, operationId);
    if (receipt && (receipt.status === "settled" || receipt.status === "released" || receipt.status === "unknown")) return receipt;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return readDurableVoiceReceipt(store, actor.userId, operationId);
}

export async function settleVoiceUsage({
  actor,
  operationId,
  actualCredits,
  unknownActual = false,
  canceled = false,
  credits,
  store,
  text,
} = {}) {
  const key = receiptKey(actor.userId, operationId);
  const existing = await readDurableVoiceReceipt(store, actor.userId, operationId);
  if (!existing) return { ok: false, reason: "missing_receipt" };
  if (existing.status === "settled" || existing.status === "released") {
    return { ok: true, replay: true, receipt: existing };
  }
  const runtime = credits ? { credits } : await defaultCredits();
  if (canceled && (actualCredits == null || actualCredits === 0)) {
    const released = await runtime.credits.release?.({ actor, operationId }).catch(() => null);
    if (!released) {
      await runtime.credits.settle({ actor, operationId, actualCredits: 0 });
    }
    existing.status = "released";
    existing.actualCredits = 0;
    await writeDurableVoiceReceipt(store, existing);
    return { ok: true, receipt: existing };
  }
  const settled = await runtime.credits.settle({
    actor,
    operationId,
    actualCredits: actualCredits == null ? existing.estimatedCredits : actualCredits,
    unknownActual,
  });
  existing.status = unknownActual ? "unknown" : "settled";
  existing.actualCredits = settled.reservation?.actualCredits ?? actualCredits;
  if (text != null) existing.text = String(text);
  await writeDurableVoiceReceipt(store, existing);
  return { ok: true, receipt: existing, reservation: settled.reservation };
}

export function readVoiceReceipt(userId, operationId) {
  return receipts().get(receiptKey(userId, operationId)) || null;
}

export async function reconcileAbsentVoiceReceipts({ actor, credits, operationIds = [] } = {}) {
  const runtime = credits ? { credits } : await defaultCredits();
  const reconciled = [];
  for (const operationId of operationIds) {
    const receipt = readVoiceReceipt(actor.userId, operationId);
    if (receipt && receipt.status !== "reserved") continue;
    try {
      await runtime.credits.settle({
        actor,
        operationId,
        unknownActual: true,
      });
      reconciled.push(operationId);
    } catch {
      /* reservation already gone */
    }
  }
  return reconciled;
}
