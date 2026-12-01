import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import {
  fetchKalshiLiveDiscoveryFeaturedMarkets,
  fetchKalshiLiveMarketsBySeriesCategories,
  fetchKalshiLiveTradableMarkets,
} from "@/lib/kalshiLive/fetchKalshiLiveFeaturedMarkets";
import {
  dualVenueFromKalshiFeatured,
  dualVenueFromPolymarketFeatured,
  filterDualVenueByCategory,
  interleaveDualVenueMarkets,
  kalshiCategoriesForExploreCategory,
  rankDualVenueExploreMarkets,
} from "@/lib/markets/dualVenueExplore";
import { normalizeCategory, normalizeExploreFeed } from "@/lib/markets/exploreCategories";
import {
  fetchPolymarketLiveFeaturedMarkets,
  fetchPolymarketMarketsByExploreFeed,
  fetchPolymarketMarketsByTagSlug,
} from "@/lib/polymarketLive/fetchPolymarketLiveFeaturedMarkets";
import { CATEGORIES } from "@/lib/markets/exploreCategories";

/**
 * GET /api/integrations/markets/explore?feed=volume&category=sports&limit=48
 * Unified Kalshi + Polymarket explore feed for shared DualVenueMarketExplore.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "markets-dual-explore",
      max: 30,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const feed = normalizeExploreFeed(
    Array.isArray(req.query.feed) ? req.query.feed[0] : req.query.feed,
  );
  const category = normalizeCategory(
    Array.isArray(req.query.category) ? req.query.category[0] : req.query.category,
  );
  const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
  const limit = Math.max(8, Math.min(96, Math.floor(Number(rawLimit) || 48)));
  const perVenue = Math.max(8, Math.ceil(limit * 0.75));

  try {
    const [polyRows, kalshiRows] = await Promise.all([
      loadPolymarketHalf({ feed, category, limit: perVenue }),
      loadKalshiHalf({ feed, category, limit: perVenue }),
    ]);

    const poly = polyRows.map(dualVenueFromPolymarketFeatured).filter(Boolean);
    const kalshi = kalshiRows.map(dualVenueFromKalshiFeatured).filter(Boolean);
    let merged = [...poly, ...kalshi];
    if (category) merged = filterDualVenueByCategory(merged, category);
    const ranked = rankDualVenueExploreMarkets(merged, limit, feed);
    const markets = interleaveDualVenueMarkets(ranked);

    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
    return res.status(200).json({
      feed,
      category: category || null,
      markets,
      counts: { polymarket: poly.length, kalshi: kalshi.length, shown: markets.length },
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : "Failed to load dual-venue markets",
      markets: [],
    });
  }
}

async function loadPolymarketHalf({ feed, category, limit }) {
  if (category) {
    const tags = CATEGORIES.find((row) => row.id === category)?.tags || [category];
    const pools = await Promise.all(
      tags.slice(0, 3).map((tag) =>
        fetchPolymarketMarketsByTagSlug(tag, { limit }).catch(() => []),
      ),
    );
    const seen = new Set();
    const out = [];
    for (const pool of pools) {
      for (const row of pool || []) {
        const id = String(row?.conditionId || row?.id || "").trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(row);
      }
    }
    if (out.length) return out.slice(0, limit);
  }
  if (feed && feed !== "tradable") {
    const byFeed = await fetchPolymarketMarketsByExploreFeed(feed, { limit }).catch(() => []);
    if (byFeed.length) return byFeed;
  }
  return fetchPolymarketLiveFeaturedMarkets({ limit }).catch(() => []);
}

async function loadKalshiHalf({ feed, category, limit }) {
  if (category) {
    const seriesCats = kalshiCategoriesForExploreCategory(category);
    if (seriesCats.length) {
      const byCat = await fetchKalshiLiveMarketsBySeriesCategories({
        categories: seriesCats,
        limit,
      }).catch(() => []);
      if (byCat.length) return byCat;
    }
  }
  if (feed === "new" || feed === "closed") {
    // Kalshi discovery pool is the densest open set we have client-reachable today.
    return fetchKalshiLiveDiscoveryFeaturedMarkets({ limit }).catch(() => []);
  }
  if (feed === "volume" || feed === "liquidity" || feed === "trending" || feed === "competitive") {
    const tradable = await fetchKalshiLiveTradableMarkets({ limit, wait: true }).catch(() => []);
    if (tradable.length) return tradable;
  }
  const tradable = await fetchKalshiLiveTradableMarkets({ limit, wait: false }).catch(() => []);
  if (tradable.length) return tradable;
  return fetchKalshiLiveDiscoveryFeaturedMarkets({ limit }).catch(() => []);
}
