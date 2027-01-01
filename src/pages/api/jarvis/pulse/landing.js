import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { resolvePulseLanding } from "@/lib/jarvis/pulse/briefing";
import { mongoDatabaseTarget } from "@/lib/resolveMongoUri";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (mongoDatabaseTarget() === "production" && process.env.JARVIS_PULSE_ENABLED !== "1") {
    return res.status(404).json({ error: "Pulse is not enabled." });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
  const landing = await resolvePulseLanding({
    actor: auth.actor,
    searchParams: req.query || {},
  });
  return res.status(200).json(landing);
}
