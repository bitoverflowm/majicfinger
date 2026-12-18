import { CentaurApiError, fetchCentaurAssets } from "@/lib/centaur/client";
import {
  centaurRestNotConfiguredMessage,
  isCentaurAssetClass,
  resolveCentaurRestConfig,
} from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

/**
 * GET /api/centaur/assets
 *
 * Proxies Centaur asset discovery (`GET /v2/assets`) using CENTAUR_REST_DEV
 * (dev) or CENTAUR_REST_PROD (production).
 * Query:
 * - assetClass — crypto | stocks | indices | commodities | fx (omit for all)
 * - search — typeahead term; keeps assetClass when a class is selected
 * - limit — 1..200 (default 20)
 * - cursor — `meta.nextCursor` from the previous page
 * - assetIds — comma-separated Centaur asset IDs, joined on data.results[].id
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-assets",
      max: 60,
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

  const search = String(Array.isArray(req.query.search) ? req.query.search[0] : req.query.search || "").trim();
  const cursor = String(Array.isArray(req.query.cursor) ? req.query.cursor[0] : req.query.cursor || "").trim();
  const limitRaw = Number(Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit);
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

  try {
    const data = await fetchCentaurAssets({
      assetClass: assetClass || null,
      search: search || null,
      limit: Number.isFinite(limitRaw) ? limitRaw : 20,
      cursor: cursor || null,
      assetIds,
    });
    res.setHeader("Cache-Control", "private, max-age=30");
    return res.status(200).json({
      success: true,
      data: {
        results: data.results,
        meta: data.meta,
        filter: { assetClass: assetClass || null, search: search || null },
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
    console.error("[centaur/assets]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not reach Centaur assets." },
    });
  }
}
