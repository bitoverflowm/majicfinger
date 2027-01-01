import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { submitUiTurn } from "@/lib/jarvis/ui/serverPlanner";
import { putClientContext } from "@/lib/jarvis/ui/clientContextStore";
import { sanitizeClientContext } from "@/lib/jarvis/ui/clientContext";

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

  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Text is required" });
  if (text.length > 4000) return res.status(400).json({ error: "Text is too long" });

  const clientId = String(req.body?.clientId || "ui-client").slice(0, 120);
  const clientContext = req.body?.clientContext
    ? sanitizeClientContext(req.body.clientContext, { clientId })
    : null;
  if (clientContext) {
    putClientContext({
      userId: auth.actor.userId,
      clientId,
      context: clientContext,
    });
  }

  const result = await submitUiTurn({
    text,
    conversationId: req.body?.conversationId || null,
    source: req.body?.source === "voice" ? "voice" : "text",
    segmentId: req.body?.segmentId || null,
    turnId: req.body?.turnId || null,
    clientId,
    idempotencyKey: String(req.body?.idempotencyKey || "").slice(0, 160),
    actorUserId: auth.actor.userId,
    actor: { ...auth.actor, clientId },
    preview: Boolean(auth.preview),
    clientContext,
    wait: false,
  });

  if (result?.status === 503) {
    return res.status(503).json({ error: result.error, textFallback: true });
  }
  if (result?.status && result.status >= 400) {
    return res.status(result.status).json({ error: result.error, textFallback: true });
  }
  return res.status(200).json({
    ...result,
    actorUserId: auth.actor.userId,
    transport: result.transport || (process.env.JARVIS_FIXTURE_TRANSPORT ? "fixture" : "live"),
  });
}
