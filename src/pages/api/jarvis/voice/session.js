import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { mintRealtimeClientSecret } from "@/lib/jarvis/ui/voiceServer";
import { resolveJarvisServerApiKey } from "@/lib/jarvis/ui/keys";
import { createJarvisId } from "@/lib/jarvis/ui/ids";
import {
  checkVoiceRateLimit,
  claimVoiceExecution,
  reserveVoiceUsage,
  settleVoiceUsage,
  waitForVoiceSettlement,
} from "@/lib/jarvis/ui/voiceMeter";
import {
  enforceRealtimeCallLimits,
  reserveRealtimeCall,
} from "@/lib/jarvis/ui/realtimeCalls";
import { getUiRuntimeForActor } from "@/lib/jarvis/ui/serverPlanner";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }
  const identityError = rejectClientIdentity(req.body);
  if (identityError) return res.status(400).json({ error: identityError });

  const auth = await resolveUiActor(req, { allowPreviewFixture: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const rate = checkVoiceRateLimit(auth.actor.userId, { kind: "session" });
  if (!rate.ok) return res.status(429).json({ error: "Voice rate limit exceeded", textFallback: true });

  const runtime = await getUiRuntimeForActor(auth.actor);
  const operationId = String(req.body?.operationId || createJarvisId("vses")).slice(0, 120);
  const reserved = await reserveVoiceUsage({
    actor: auth.actor,
    kind: "session",
    operationId,
    idempotencyKey: req.body?.idempotencyKey || operationId,
    credits: runtime.credits,
    store: runtime.store,
  });
  if (!reserved.ok) {
    return res.status(reserved.status || 402).json({ error: reserved.error, code: reserved.code, textFallback: true });
  }
  if (reserved.replay) {
    const settledReceipt = await waitForVoiceSettlement({ actor: auth.actor, operationId, store: runtime.store });
    return res.status(409).json({
      error: settledReceipt?.status === "settled" ? "This voice session was already minted." : "This voice operation is already running.",
      duplicate: true,
      textFallback: true,
      receipt: settledReceipt || reserved.receipt,
    });
  }
  const execution = await claimVoiceExecution({ actor: auth.actor, operationId, store: runtime.store, credits: runtime.credits });
  if (!execution.ok) {
    return res.status(409).json({ error: "This voice operation is already running.", duplicate: true, textFallback: true, receipt: reserved.receipt });
  }

  const { key } = resolveJarvisServerApiKey();
  await enforceRealtimeCallLimits({ apiKey: key });
  const call = reserveRealtimeCall({
    userId: auth.actor.userId,
    conversationId: req.body?.conversationId || null,
    operationId,
  });
  if (!call.ok) {
    await settleVoiceUsage({ actor: auth.actor, operationId, canceled: true, credits: runtime.credits, store: runtime.store });
    return res.status(409).json({ error: "A voice session is already reserved", textFallback: true });
  }

  const minted = await mintRealtimeClientSecret({
    userId: auth.actor.userId,
    conversationId: req.body?.conversationId || null,
  });
  if (!minted.available) {
    await settleVoiceUsage({ actor: auth.actor, operationId, canceled: true, credits: runtime.credits, store: runtime.store });
    return res.status(200).json({ ...minted, receipt: reserved.receipt, operationId });
  }
  await settleVoiceUsage({
    actor: auth.actor,
    operationId,
    actualCredits: reserved.receipt.estimatedCredits,
    credits: runtime.credits,
    store: runtime.store,
  });
  return res.status(200).json({
    ...minted,
    operationId,
    callReservation: { operationId, expiresAt: call.call.expiresAt },
    receipt: reserved.receipt,
    toolsEnabled: false,
    planner: "backend",
  });
}
