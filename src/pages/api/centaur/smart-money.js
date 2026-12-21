import { CentaurApiError, fetchCentaurSmartMoney } from "@/lib/centaur/client";
import { matchSmartMoney } from "@/lib/centaur/assetResearch";
import { centaurRestNotConfiguredMessage, resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

function readAssetId(req) {
  return Number(Array.isArray(req.query.assetId) ? req.query.assetId[0] : req.query.assetId);
}

/**
 * GET /api/centaur/smart-money?assetId=
 * Upstream ranking is fetched once and matched by exact asset ID.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }
  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-smart-money",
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
    const upstream = await fetchCentaurSmartMoney();
    const match = matchSmartMoney(upstream.body, assetId);
    res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=30");
    return res.status(200).json({
      success: true,
      data: { ...match, fetchedAt },
      requestId: upstream.requestId,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    if (error instanceof CentaurApiError) {
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      const unavailable = status === 401 || status === 403;
      return res.status(unavailable ? 403 : status).json({
        success: false,
        error: {
          code: unavailable ? "DIVERGENCE_UNAVAILABLE" : error.code || "UPSTREAM_ERROR",
          message: unavailable ? "Divergence unavailable." : "Could not load divergence.",
          requestId: error.requestId || undefined,
        },
      });
    }
    console.error("[centaur/smart-money]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not load divergence." },
    });
  }
}
