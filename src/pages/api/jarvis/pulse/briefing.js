import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { markPulseInteractive, runPulseBriefing } from "@/lib/jarvis/pulse/briefing";
import { mongoDatabaseTarget } from "@/lib/resolveMongoUri";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (mongoDatabaseTarget() === "production" && process.env.JARVIS_PULSE_ENABLED !== "1") {
    return res.status(404).json({ error: "Pulse is not enabled." });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const projectId = String(req.body?.projectId || "");
  const generation = Number(req.body?.generation);
  if (!projectId || !Number.isFinite(generation)) {
    return res.status(400).json({ error: "projectId and generation are required." });
  }
  const clientId = String(req.body?.clientId || "").slice(0, 120);
  const result = await runPulseBriefing({
    actor: clientId ? { ...auth.actor, clientId } : auth.actor,
    projectId,
    generation,
  });
  if (req.body?.markInteractive) {
    await markPulseInteractive(auth.actor.userId);
  }
  const status = result.status === "permission_required" ? 403 : result.status === "error" ? 409 : 200;
  return res.status(status).json(result);
}
