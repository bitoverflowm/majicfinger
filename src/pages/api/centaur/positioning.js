import { CentaurApiError, fetchCentaurAssetPositioning } from "@/lib/centaur/client";
import { normalizeAssetPositioning } from "@/lib/centaur/assetResearch";
import { centaurRestNotConfiguredMessage, resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

function readAssetId(req) {
  return Number(Array.isArray(req.query.assetId) ? req.query.assetId[0] : req.query.assetId);
}

function upstreamFailure(res, error, unavailableCode, unavailableMessage, fallbackMessage) {
  res.setHeader("Cache-Control", "no-store");
  if (error instanceof CentaurApiError) {
    const status = error.status >= 400 && error.status < 600 ? error.status : 502;
    const unavailable = status === 401 || status === 403;
    return res.status(unavailable ? 403 : status).json({
      success: false,
      error: {
        code: unavailable ? unavailableCode : error.code || "UPSTREAM_ERROR",
        message: unavailable ? unavailableMessage : fallbackMessage,
        requestId: error.requestId || undefined,
      },
    });
  }
  console.error("[centaur/positioning]", error);
  return res.status(502).json({
    success: false,
    error: { code: "UPSTREAM_ERROR", message: fallbackMessage },
  });
}

/**
 * GET /api/centaur/positioning?assetId=
 * Upstream: GET /v2/assets/positioning?assetIds=<one id>
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }
  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-positioning",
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
    const upstream = await fetchCentaurAssetPositioning({ assetId });
    const snapshot = normalizeAssetPositioning(upstream.body, assetId);
    res.setHeader("Cache-Control", "private, max-age=20, stale-while-revalidate=20");
    return res.status(200).json({
      success: true,
      data: { ...snapshot, fetchedAt },
      requestId: upstream.requestId,
    });
  } catch (error) {
    return upstreamFailure(
      res,
      error,
      "POSITIONING_UNAVAILABLE",
      "Positioning is unavailable for this asset.",
      "Could not load positioning.",
    );
  }
}
