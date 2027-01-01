import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { cancelUiRun } from "@/lib/jarvis/ui/serverPlanner";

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

  const result = await cancelUiRun(req.body?.runId, {
    actor: auth.actor,
    actorUserId: auth.actor.userId,
    conversationId: req.body?.conversationId || null,
    orphaned: Boolean(req.body?.orphaned),
    ownedRunIds: Array.isArray(req.body?.ownedRunIds) ? req.body.ownedRunIds : [],
  });
  if (result?.status === 503) {
    return res.status(503).json({ error: result.error });
  }
  if (result?.status && result.status >= 400) {
    return res.status(result.status).json(result);
  }
  return res.status(200).json(result);
}
