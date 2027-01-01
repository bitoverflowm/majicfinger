import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { latestPulseBriefing } from "@/lib/jarvis/pulse/store";
import { markPulseBriefingViewed } from "@/lib/jarvis/pulse/briefing";
import { mongoDatabaseTarget } from "@/lib/resolveMongoUri";
import { rejectClientIdentity } from "@/lib/jarvis/ui/serverSession";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (mongoDatabaseTarget() === "production" && process.env.JARVIS_PULSE_ENABLED !== "1") {
    return res.status(404).json({ error: "Pulse is not enabled." });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  if (req.method === "POST") {
    const banned = rejectClientIdentity(req.body);
    if (banned) return res.status(400).json({ error: banned });
    if (req.body?.viewed) await markPulseBriefingViewed(auth.actor.userId);
    return res.status(200).json({ ok: true });
  }
  const briefing = await latestPulseBriefing(auth.actor.userId);
  if (!briefing || String(briefing.userId) !== String(auth.actor.userId)) {
    return res.status(200).json({ briefing: null });
  }
  return res.status(200).json({
    briefing: {
      generation: briefing.generation,
      projectId: briefing.projectId,
      status: briefing.status,
      window: briefing.window,
      coverage: briefing.coverage,
      findings: briefing.findings,
      greeting: briefing.greeting,
      preferenceVersion: briefing.preferenceVersion,
    },
  });
}
