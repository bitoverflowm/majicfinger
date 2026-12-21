import { CentaurApiError, fetchCentaurAssetThesisBundle } from "@/lib/centaur/client";
import { centaurRestNotConfiguredMessage, resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

/**
 * GET /api/centaur/theses
 *
 * Server proxy for Centaur asset theses.
 * Upstream: GET /v2/assets/{assetId}/theses and, when a live thesis exists,
 * GET /v2/theses/{thesisId}. Requires theses.read.
 * Query:
 * - assetId — positive Centaur asset ID
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-theses",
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
        message: centaurRestNotConfiguredMessage(),
      },
    });
  }

  const assetId = Number(Array.isArray(req.query.assetId) ? req.query.assetId[0] : req.query.assetId);
  if (!Number.isSafeInteger(assetId) || assetId <= 0 || assetId > 2147483647) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_ASSET_ID", message: "assetId must be a positive Centaur asset ID." },
    });
  }

  try {
    const data = await fetchCentaurAssetThesisBundle({ assetId });
    if (data.mismatch) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(502).json({
        success: false,
        error: { code: "ASSET_MISMATCH", message: "Centaur returned theses for a different asset." },
      });
    }
    res.setHeader("Cache-Control", "private, max-age=20, stale-while-revalidate=20");
    return res.status(200).json({
      success: true,
      data: {
        assetId: data.assetId,
        generation: data.generation,
        theses: data.theses,
        lead: data.lead,
        backers: data.backers,
        contextNote: data.contextNote,
      },
      requestId: data.requestId,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    if (error instanceof CentaurApiError) {
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      const unavailable = status === 401 || status === 403;
      return res.status(unavailable ? 403 : status).json({
        success: false,
        error: {
          code: unavailable ? "THESIS_UNAVAILABLE" : error.code,
          message: unavailable ? "Thesis unavailable for this asset." : error.message,
          requestId: error.requestId || undefined,
        },
      });
    }
    console.error("[centaur/theses]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not reach Centaur theses." },
    });
  }
}
