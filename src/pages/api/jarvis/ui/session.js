import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { resolveJarvisServerApiKey } from "@/lib/jarvis/ui/keys";
import { restoreUiConversation } from "@/lib/jarvis/ui/serverPlanner";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const { key } = resolveJarvisServerApiKey();
  let restored = { conversation: null, messages: [], workingContext: null };
  try {
    restored = await restoreUiConversation(auth.actor, req.query?.conversationId || null);
  } catch (err) {
    if (err.code === "TENANT_DENIED" || err.code === "NOT_FOUND") {
      restored = { conversation: null, messages: [], workingContext: null };
    } else {
      return res.status(503).json({ error: err.message || "Jarvis runtime is unavailable." });
    }
  }
  if (restored.status) return res.status(restored.status).json({ error: restored.error });
  return res.status(200).json({
    signedIn: !auth.preview,
    preview: Boolean(auth.preview),
    userId: auth.actor.userId,
    transport: process.env.JARVIS_FIXTURE_TRANSPORT ? "fixture" : "live",
    voiceConfigured: Boolean(key),
    textFallback: true,
    model: "Auto",
    conversation: restored.conversation || null,
    messages: restored.messages || [],
    workingContext: restored.workingContext || null,
    latestRun: restored.latestRun || null,
    runEvents: restored.runEvents || [],
  });
}
