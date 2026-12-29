import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { resolveJarvisServerApiKey } from "@/lib/jarvis/ui/keys";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }
  const auth = await resolveUiActor(req, { allowPreviewFixture: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const { key } = resolveJarvisServerApiKey();
  return res.status(200).json({
    signedIn: !auth.preview,
    preview: Boolean(auth.preview),
    userId: auth.actor.userId,
    transport: process.env.JARVIS_FIXTURE_TRANSPORT ? "fixture" : "live",
    voiceConfigured: Boolean(key),
    textFallback: true,
    model: "Auto",
  });
}
