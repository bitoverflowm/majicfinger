import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import {
  enrichKalshiFeaturedWithEventMetadata,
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
      // Feed/category chips remount often; 30/min blanked local + busy sessions.
      max: 90,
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
  /** @type {Awaited<ReturnType<typeof fetchKalshiLiveTradableMarkets>>} */
  let rows = [];
  if (category) {
    const seriesCats = kalshiCategoriesForExploreCategory(category);
    if (seriesCats.length) {
      const byCat = await fetchKalshiLiveMarketsBySeriesCategories({
        categories: seriesCats,
        limit,
      }).catch(() => []);
      if (byCat.length) rows = byCat;
    }
  }
  if (!rows.length && (feed === "new" || feed === "closed")) {
    // Kalshi discovery pool is the densest open set we have client-reachable today.
    rows = await fetchKalshiLiveDiscoveryFeaturedMarkets({ limit }).catch(() => []);
  }
  if (!rows.length && (feed === "volume" || feed === "liquidity" || feed === "trending" || feed === "competitive")) {
    rows = await fetchKalshiLiveTradableMarkets({ limit, wait: true }).catch(() => []);
  }
  if (!rows.length) {
    rows = await fetchKalshiLiveTradableMarkets({ limit, wait: false }).catch(() => []);
  }
  if (!rows.length) {
    rows = await fetchKalshiLiveDiscoveryFeaturedMarkets({ limit }).catch(() => []);
  }
  // Tradable / by-category paths skip event joins; enrich the explore slice so
  // MarketCards get real matchup titles + event images instead of "NBA Game" + logo.
  return enrichKalshiFeaturedWithEventMetadata(rows.slice(0, limit)).catch(() => rows.slice(0, limit));
}
