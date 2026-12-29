import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { synthesizeSpeech } from "@/lib/jarvis/ui/voiceServer";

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

  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const spoken = await synthesizeSpeech({ text: req.body?.text });
  if (!spoken.ok) {
    return res.status(503).json({ ...spoken, browserSpeechFallback: true });
  }
  res.setHeader("Content-Type", spoken.mimeType);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(spoken.buffer);
}
