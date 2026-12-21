import {
  CentaurApiError,
  fetchCentaurTraderIdentities,
  fetchCentaurTraderRankings,
} from "@/lib/centaur/client";
import { normalizeRankedTraders } from "@/lib/centaur/assetResearch";
import { centaurRestNotConfiguredMessage, resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

function readAssetId(req) {
  return Number(Array.isArray(req.query.assetId) ? req.query.assetId[0] : req.query.assetId);
}

/**
 * GET /api/centaur/rankings?assetId=
 * Upstream: GET /v2/traders/rankings?assetIds=<id>&metric=median_return&timeBasedPerformanceWindow=30D&minPositions=10&limit=5
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }
  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-rankings",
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
      error: { code: "NOT_CONFIGURED", message: centaurRestNotConfiguredMessage() },
    });
  }
  const assetId = readAssetId(req);
  if (!Number.isSafeInteger(assetId) || assetId <= 0 || assetId > 2147483647) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_ASSET_ID", message: "assetId must be a positive Centaur asset ID." },
    });
  }
  try {
    const fetchedAt = new Date().toISOString();
    const ranked = await fetchCentaurTraderRankings({
      assetIds: [assetId],
      metric: "median_return",
      timeBasedPerformanceWindow: "30D",
      minPositions: 10,
      limit: 5,
    });
    const traderIds = (ranked.results || []).map((row) => Number(row?.traderId || row?.id)).filter((id) => id > 0);
    let identities = [];
    if (traderIds.length) {
      try {
        const identity = await fetchCentaurTraderIdentities({ traderIds });
        identities = identity.results;
      } catch (error) {
        if (!(error instanceof CentaurApiError)) throw error;
      }
    }
    const traders = normalizeRankedTraders(ranked.results, identities);
    res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=30");
    return res.status(200).json({
      success: true,
      data: { assetId, traders, fetchedAt },
      requestId: ranked.requestId,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    if (error instanceof CentaurApiError) {
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      const unavailable = status === 401 || status === 403;
      return res.status(unavailable ? 403 : status).json({
        success: false,
        error: {
          code: unavailable ? "RANKINGS_UNAVAILABLE" : error.code || "UPSTREAM_ERROR",
          message: unavailable ? "Trader rankings are unavailable for this asset." : "Could not load trader rankings.",
          requestId: error.requestId || undefined,
        },
      });
    }
    console.error("[centaur/rankings]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not load trader rankings." },
    });
  }
}
