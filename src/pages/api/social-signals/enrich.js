import { CentaurApiError, fetchCentaurSignalEnrichment } from "@/lib/centaur/client";
import { centaurRestNotConfiguredMessage, resolveCentaurRestConfig } from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { uniquePositiveIds } from "@/lib/socialSignals/enrichment";

/**
 * POST /api/social-signals/enrich
 * Body: { positionIds: number[], traderIds: number[], assetIds: number[] }
 *
 * One cached server-side batch: open returns, historical 30D returns, and rankings.
 * The feed itself stays on GET /api/centaur/feed.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use POST" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "social-signals-enrich",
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

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const positionIds = uniquePositiveIds(body.positionIds);
  const traderIds = uniquePositiveIds(body.traderIds);
  const assetIds = uniquePositiveIds(body.assetIds);

  try {
    const data = await fetchCentaurSignalEnrichment({ positionIds, traderIds, assetIds });
    res.setHeader("Cache-Control", "private, max-age=15, stale-while-revalidate=30");
    return res.status(200).json({
      success: true,
      data: {
        positions: data.positions,
        traders: data.traders,
        assets: data.assets,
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
    console.error("[social-signals/enrich]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not enrich social signals." },
    });
  }
}
