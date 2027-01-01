import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { describePreferences, parsePreferenceUtterance } from "@/lib/jarvis/pulse/preferences";
import { loadPulsePreferences, savePulsePreferences } from "@/lib/jarvis/pulse/store";
import { mongoDatabaseTarget } from "@/lib/resolveMongoUri";

export default async function handler(req, res) {
  if (mongoDatabaseTarget() === "production" && process.env.JARVIS_PULSE_ENABLED !== "1") {
    return res.status(404).json({ error: "Pulse is not enabled." });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  if (req.method === "GET") {
    const preferences = await loadPulsePreferences(auth.actor.userId);
    return res.status(200).json({ preferences, summary: describePreferences(preferences) });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const utterance = req.body?.utterance ? parsePreferenceUtterance(req.body.utterance) : null;
  const patch = utterance || req.body?.preferences || req.body || {};
  const preferences = await savePulsePreferences(auth.actor.userId, patch);
  return res.status(200).json({ preferences, summary: describePreferences(preferences) });
}
