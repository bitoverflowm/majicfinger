import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { resolveUiApproval } from "@/lib/jarvis/ui/serverPlanner";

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

  const decision = req.body?.decision === "approved" ? "approved" : "denied";
  const clientId = String(req.body?.clientId || "").slice(0, 120) || undefined;
  const result = await resolveUiApproval({
    runId: req.body?.runId,
    confirmationId: req.body?.confirmationId,
    decision,
    actor: clientId ? { ...auth.actor, clientId } : auth.actor,
    actorUserId: auth.actor.userId,
    clientId,
  });
  if (result?.status === 503) {
    return res.status(503).json({ error: result.error });
  }
  if (result?.status && result.status >= 400) {
    return res.status(result.status).json(result);
  }
  if (result?.ok === false) {
    return res.status(409).json(result);
  }
  return res.status(200).json(result);
}
