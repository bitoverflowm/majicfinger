import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { CentaurApiError, fetchCentaurMessage } from "@/lib/centaur/client";

/**
 * POST /api/social-signals/centaur-message
 * Hydrates one Centaur source message for a chart stamp click.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Use POST" });
  }
  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "social-centaur-message",
      max: 40,
      windowMs: 60_000,
    })
  ) {
    return;
  }
  const messageId = String(req.body?.messageId || "").trim();
  if (!messageId) return res.status(400).json({ error: "messageId is required" });
  try {
    const result = await fetchCentaurMessage({ messageId });
    const message = result.message;
    if (!message) return res.status(200).json({ status: "missing", message: null });
    return res.status(200).json({
      status: "ok",
      message: {
        id: message.id || messageId,
        traderId: Number(message.traderId) || null,
        writtenAt: message.source?.preview?.writtenAt || null,
        url: message.source?.preview?.url || null,
        text: message.source?.preview?.text || null,
        displayName: message.source?.identity?.displayName || null,
        avatarUrl: message.source?.identity?.avatarUrl || null,
      },
    });
  } catch (error) {
    const denied =
      error instanceof CentaurApiError &&
      (error.status === 401 || error.status === 403 || /UNAUTHORIZED|FORBIDDEN/i.test(String(error.code || "")));
    return res.status(200).json({
      status: denied ? "denied" : "unavailable",
      error: denied ? "Centaur source access was denied." : error instanceof Error ? error.message : "Source message unavailable.",
    });
  }
}
