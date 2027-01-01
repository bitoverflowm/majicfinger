import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiClient } from "@/lib/jarvis/ui/serverSession";
import { noteLiveClient, putClientContext } from "@/lib/jarvis/ui/clientContextStore";
import { sanitizeClientContext } from "@/lib/jarvis/ui/clientContext";
import { listPendingClientIntents } from "@/lib/jarvis/ui/clientIntentBus";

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
  const auth = await resolveUiClient(req, { allowPreviewFixture: true });
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const clientId = String(req.body?.clientId || "").slice(0, 120);
  if (!clientId) return res.status(400).json({ error: "clientId is required" });
  const context = putClientContext({
    userId: auth.actor.userId,
    clientId,
    context: sanitizeClientContext(req.body?.context || {}, { clientId }),
  });
  noteLiveClient({ userId: auth.actor.userId, clientId });
  const intents = listPendingClientIntents({ userId: auth.actor.userId, clientId });
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  return res.status(200).json({ ok: true, context, intents });
}
