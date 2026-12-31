import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { transcribeAudioBuffer } from "@/lib/jarvis/ui/voiceServer";
import { createJarvisId } from "@/lib/jarvis/ui/ids";
import {
  checkVoiceRateLimit,
  reserveVoiceUsage,
  settleVoiceUsage,
  validateVoiceInput,
} from "@/lib/jarvis/ui/voiceMeter";
import { getUiRuntimeForActor } from "@/lib/jarvis/ui/serverPlanner";

export const config = {
  api: {
    bodyParser: false,
  },
};

function readBody(req, limit = 4_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Audio payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }
  const auth = await resolveUiActor(req, { allowPreviewFixture: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const rate = checkVoiceRateLimit(auth.actor.userId, { kind: "transcribe" });
  if (!rate.ok) return res.status(429).json({ error: "Voice rate limit exceeded", textFallback: true });

  try {
    const buffer = await readBody(req);
    const valid = validateVoiceInput({
      kind: "transcribe",
      bytes: buffer.length,
      durationMs: Number(req.headers["x-jarvis-audio-duration-ms"] || 0) || undefined,
    });
    if (!valid.ok) return res.status(valid.status).json({ error: valid.error });

    const runtime = await getUiRuntimeForActor(auth.actor);
    const operationId = String(req.headers["x-jarvis-operation-id"] || createJarvisId("vtr")).slice(0, 120);
    const reserved = await reserveVoiceUsage({
      actor: auth.actor,
      kind: "transcribe",
      operationId,
      idempotencyKey: String(req.headers["x-jarvis-idempotency-key"] || operationId),
      credits: runtime.credits,
      store: runtime.store,
    });
    if (!reserved.ok) {
      return res.status(reserved.status || 402).json({ error: reserved.error, code: reserved.code, textFallback: true });
    }
    if (reserved.replay && reserved.receipt?.status === "settled") {
      return res.status(200).json({ ok: true, duplicate: true, receipt: reserved.receipt, text: reserved.receipt.text || "" });
    }

    const result = await transcribeAudioBuffer({
      buffer,
      mimeType: req.headers["content-type"] || "audio/webm",
    });
    if (!result.ok) {
      await settleVoiceUsage({ actor: auth.actor, operationId, canceled: true, credits: runtime.credits,
      store: runtime.store });
      return res.status(503).json({ ...result, textFallback: true, receipt: reserved.receipt });
    }
    const settled = await settleVoiceUsage({
      actor: auth.actor,
      operationId,
      actualCredits: reserved.receipt.estimatedCredits,
      credits: runtime.credits,
      store: runtime.store,
    });
    return res.status(200).json({ ...result, operationId, receipt: settled.receipt });
  } catch (error) {
    return res.status(400).json({ error: error.message || "Invalid audio" });
  }
}
