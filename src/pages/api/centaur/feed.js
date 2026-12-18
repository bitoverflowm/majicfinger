import { CentaurApiError, fetchCentaurPartnerFeed } from "@/lib/centaur/client";
import {
  centaurRestNotConfiguredMessage,
  isCentaurAssetClass,
  resolveCentaurRestConfig,
} from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

/**
 * GET /api/centaur/feed
 *
 * Proxies Centaur curated partner feed (`GET /v2/feed`) using CENTAUR_REST_DEV
 * (dev) or CENTAUR_REST_PROD (production).
 * Query:
 * - assetClass — crypto | stocks | indices | commodities | fx (omit for all)
 * - assetIds — comma-separated Centaur numeric asset IDs
 * - limit — 1..100 (default 40)
 * - cursor — scroll-back cursor
 * - traderIds — comma-separated Centaur trader IDs
 * - kinds — trade, view, or trade,view (default trade,view)
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-feed",
      max: 45,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const assetClassRaw = Array.isArray(req.query.assetClass) ? req.query.assetClass[0] : req.query.assetClass;
  const assetClass = String(assetClassRaw || "")
    .trim()
    .toLowerCase();
  if (assetClass && !isCentaurAssetClass(assetClass)) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_ASSET_CLASS",
        message: "assetClass must be crypto, stocks, indices, commodities, or fx.",
      },
    });
  }

  const { configured } = resolveCentaurRestConfig();
  if (!configured) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({
      success: false,
      error: {
        code: "NOT_CONFIGURED",
        message: centaurRestNotConfiguredMessage(),
      },
    });
  }

  const limitRaw = Number(Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit);
  const cursor = String(Array.isArray(req.query.cursor) ? req.query.cursor[0] : req.query.cursor || "").trim();
  const assetIdsRaw = Array.isArray(req.query.assetIds) ? req.query.assetIds.join(",") : req.query.assetIds;
  const assetIds = String(assetIdsRaw || "")
    .split(",")
    .map((value) => Number(String(value).trim()))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  if (String(assetIdsRaw || "").trim() && !assetIds.length) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_ASSET_IDS",
        message: "assetIds must be positive Centaur asset IDs.",
      },
    });
  }

  const traderIdsRaw = Array.isArray(req.query.traderIds) ? req.query.traderIds.join(",") : req.query.traderIds;
  const traderIds = String(traderIdsRaw || "")
    .split(",")
    .map((value) => Number(String(value).trim()))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  if (String(traderIdsRaw || "").trim() && !traderIds.length) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_TRADER_IDS",
        message: "traderIds must be positive Centaur trader IDs.",
      },
    });
  }

  const kindsRaw = String(Array.isArray(req.query.kinds) ? req.query.kinds.join(",") : req.query.kinds || "")
    .trim()
    .toLowerCase();
  const kinds = kindsRaw
    ? [...new Set(kindsRaw.split(",").map((value) => value.trim()).filter(Boolean))]
    : [];
  if (kinds.some((kind) => kind !== "trade" && kind !== "view")) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_KINDS", message: "kinds must be trade, view, or trade,view." },
    });
  }

  try {
    const data = await fetchCentaurPartnerFeed({
      assetClass: assetClass || null,
      assetIds,
      traderIds,
      kinds: kinds.length ? kinds.join(",") : undefined,
      limit: Number.isFinite(limitRaw) ? limitRaw : 40,
      cursor: cursor || null,
    });
    res.setHeader("Cache-Control", "private, max-age=15, stale-while-revalidate=30");
    return res.status(200).json({
      success: true,
      data: {
        results: data.results,
        meta: data.meta,
        filter: { assetClass: assetClass || null, assetIds },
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
    console.error("[centaur/feed]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not reach Centaur feed." },
    });
  }
}
