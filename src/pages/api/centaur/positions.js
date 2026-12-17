import { CentaurApiError, fetchCentaurPositionMarks } from "@/lib/centaur/client";
import { resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

/**
 * GET /api/centaur/positions
 *
 * Server proxy for position entry price and P&L. The feed post does not include those fields.
 * Query:
 * - positionIds — comma-separated Centaur position IDs from feed events
 * - traderIds — comma-separated trader IDs, used to read open-position current return
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-positions",
      max: 60,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const { configured } = resolveCentaurRestConfig();
  if (!configured) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({
      success: false,
      error: {
        code: "NOT_CONFIGURED",
        message: "Centaur REST is not configured. Set CENTAUR_REST_DEV (API key) on the server.",
      },
    });
  }

  const parseIds = (raw) =>
    String(Array.isArray(raw) ? raw.join(",") : raw || "")
      .split(",")
      .map((value) => Number(String(value).trim()))
      .filter((value) => Number.isSafeInteger(value) && value > 0);

  const positionIds = parseIds(req.query.positionIds);
  const traderIds = parseIds(req.query.traderIds);
  if (!positionIds.length) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_POSITION_IDS", message: "positionIds must be positive Centaur position IDs." },
    });
  }

  try {
    const data = await fetchCentaurPositionMarks({ positionIds, traderIds });
    res.setHeader("Cache-Control", "private, max-age=15, stale-while-revalidate=30");
    return res.status(200).json({
      success: true,
      data: { results: data.results },
      requestId: data.requestId,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    if (error instanceof CentaurApiError) {
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      return res.status(status).json({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          requestId: error.requestId || undefined,
        },
      });
    }
    console.error("[centaur/positions]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not reach Centaur positions." },
    });
  }
}
