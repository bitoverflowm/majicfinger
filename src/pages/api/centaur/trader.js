import { CentaurApiError, fetchCentaurTraderProfile } from "@/lib/centaur/client";
import { resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

/**
 * GET /api/centaur/trader
 *
 * Server proxy for Inspect Trader. Reads Centaur trader identity and stats.
 * Query:
 * - traderId — positive Centaur trader ID
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-trader",
      max: 40,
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

  const traderId = Number(Array.isArray(req.query.traderId) ? req.query.traderId[0] : req.query.traderId);
  if (!Number.isSafeInteger(traderId) || traderId <= 0) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_TRADER_ID", message: "traderId must be a positive Centaur trader ID." },
    });
  }

  try {
    const data = await fetchCentaurTraderProfile({ traderId });
    res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
    return res.status(200).json({
      success: true,
      data: {
        trader: data.trader,
        stats: data.stats,
        statsError: data.statsError,
        sampleRange: data.sampleRange,
      },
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
    console.error("[centaur/trader]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not reach Centaur trader." },
    });
  }
}
