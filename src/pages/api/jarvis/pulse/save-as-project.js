import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { getPlatformWorkspaceStore } from "@/lib/jarvis/platform/stores";
import { loadPulseVisit } from "@/lib/jarvis/pulse/store";
import { mongoDatabaseTarget } from "@/lib/resolveMongoUri";
import { cloneJson } from "@/lib/jarvis/workspace/ids";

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
  const visit = await loadPulseVisit(auth.actor.userId);
  const projectId = String(req.body?.projectId || visit.pulseProjectId || "");
  const store = await getPlatformWorkspaceStore();
  const row = projectId ? await store.get(projectId) : null;
  if (!row || String(row.userId) !== String(auth.actor.userId)) {
    return res.status(403).json({ error: "Pulse workspace is not available." });
  }
  const document = cloneJson(row.document);
  document.name = String(req.body?.name || "Pulse research").slice(0, 120);
  const created = await store.insert({ actor: auth.actor, document });
  return res.status(200).json({ projectId: created.projectId, revision: created.revision, name: document.name });
}
