import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { normalizeFeedAsset } from "@/lib/socialSignals/assets";
import { relatedMarketsForAssets } from "@/lib/socialSignals/relatedMarkets";

/**
 * POST /api/social-signals/related-markets
 * Body: { assets: [{ id, name, symbol, slug, assetClass?, resolvedAssetClass? }], context?: { text?: string } }
 *
 * Server-side venue discovery with process cache. Does not call Centaur feed.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Use POST" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "social-related-markets",
      max: 60,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const raw = Array.isArray(req.body?.assets) ? req.body.assets : [];
  const assets = raw
    .slice(0, 12)
    .map((row) => normalizeFeedAsset(row, Number.isFinite(Number(row?.id)) ? Number(row.id) : null))
    .filter(Boolean);

  if (!assets.length) {
    return res.status(200).json({ results: [] });
  }

  const contextText = typeof req.body?.context?.text === "string" ? req.body.context.text.slice(0, 800) : "";

  try {
    const results = await relatedMarketsForAssets(assets, contextText);
    res.setHeader("Cache-Control", "private, max-age=30");
    return res.status(200).json({ results });
  } catch (error) {
    console.error("[social-signals/related-markets]", error);
    return res.status(502).json({
      error: error instanceof Error ? error.message : "Related market lookup failed",
      results: [],
    });
  }
}
