import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { synthesizeSpeech } from "@/lib/jarvis/ui/voiceServer";
import { createJarvisId } from "@/lib/jarvis/ui/ids";
import {
  checkVoiceRateLimit,
  claimVoiceExecution,
  reserveVoiceUsage,
  settleVoiceUsage,
  waitForVoiceSettlement,
  validateVoiceInput,
} from "@/lib/jarvis/ui/voiceMeter";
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

  const rate = checkVoiceRateLimit(auth.actor.userId, { kind: "speak" });
  if (!rate.ok) return res.status(429).json({ error: "Voice rate limit exceeded", browserSpeechFallback: true });

  const valid = validateVoiceInput({ kind: "speak", text: req.body?.text });
  if (!valid.ok) return res.status(valid.status).json({ error: valid.error, browserSpeechFallback: true });

  const runtime = await getUiRuntimeForActor(auth.actor);
  const operationId = String(req.body?.operationId || createJarvisId("vspk")).slice(0, 120);
  const reserved = await reserveVoiceUsage({
    actor: auth.actor,
    kind: "speak",
    operationId,
    idempotencyKey: req.body?.idempotencyKey || operationId,
    credits: runtime.credits,
    store: runtime.store,
  });
  if (!reserved.ok) {
    return res.status(reserved.status || 402).json({ error: reserved.error, code: reserved.code, browserSpeechFallback: true });
  }
  if (reserved.replay) {
    const settledReceipt = await waitForVoiceSettlement({ actor: auth.actor, operationId, store: runtime.store });
    if (settledReceipt?.status === "settled") {
      return res.status(409).json({ error: "This voice operation already completed.", duplicate: true, browserSpeechFallback: true, receipt: settledReceipt });
    }
    return res.status(409).json({ error: "This voice operation is already running.", duplicate: true, browserSpeechFallback: true, receipt: reserved.receipt });
  }
  const execution = await claimVoiceExecution({ actor: auth.actor, operationId, store: runtime.store, credits: runtime.credits });
  if (!execution.ok) {
    return res.status(409).json({ error: "This voice operation is already running.", duplicate: true, browserSpeechFallback: true, receipt: reserved.receipt });
  }

  const spoken = await synthesizeSpeech({ text: req.body?.text });
  if (!spoken.ok) {
    await settleVoiceUsage({ actor: auth.actor, operationId, canceled: true, credits: runtime.credits,
    store: runtime.store });
    return res.status(503).json({ ...spoken, browserSpeechFallback: true, receipt: reserved.receipt });
  }
  const settled = await settleVoiceUsage({
    actor: auth.actor,
    operationId,
    actualCredits: reserved.receipt.estimatedCredits,
    credits: runtime.credits,
    store: runtime.store,
  });
  res.setHeader("Content-Type", spoken.mimeType);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Jarvis-Voice-Receipt", settled.receipt?.operationId || operationId);
  return res.status(200).send(spoken.buffer);
}
