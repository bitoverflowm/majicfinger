import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { rejectClientIdentity, resolveUiClient } from "@/lib/jarvis/ui/serverSession";
import { acknowledgeClientIntent, listPendingClientIntents } from "@/lib/jarvis/ui/clientIntentBus";

export default async function handler(req, res) {
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }

  if (req.method === "GET") {
    const auth = await resolveUiClient(req, { allowPreviewFixture: true });
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const clientId = String(req.query?.clientId || "").slice(0, 120);
    if (!clientId) return res.status(400).json({ error: "clientId is required" });
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    const intents = listPendingClientIntents({ userId: auth.actor.userId, clientId });
    return res.status(200).json({ intents });
  }

  if (req.method === "POST") {
    const identityError = rejectClientIdentity(req.body);
    if (identityError) return res.status(400).json({ error: identityError });
    const auth = await resolveUiClient(req, { allowPreviewFixture: true });
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
    const result = acknowledgeClientIntent({
      userId: auth.actor.userId,
      clientId: String(req.body?.clientId || "").slice(0, 120),
      operationId: String(req.body?.operationId || ""),
      applied: req.body?.applied === true,
      readback: req.body?.readback || null,
      error: req.body?.error || "",
    });
    if (!result.ok) return res.status(result.reason === "foreign_client" ? 403 : 404).json(result);
    return res.status(200).json(result);
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed" });
}
