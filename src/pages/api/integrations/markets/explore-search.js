import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import {
  fetchKalshiEmbeddingSearchSuggestions,
  isKalshiEmbeddingSearchEligible,
} from "@/lib/kalshiLive/kalshiLiveEmbeddingSearch";
import { dualVenueMarketsFromNlSearch } from "@/lib/markets/dualVenueExplore";
import { isPolymarketPublicSearchEligible } from "@/lib/polymarketLive/polymarketPublicSearch";
import {
  canonicalSportsSearchLabel,
  expandSportsSearchQueries,
} from "@/lib/sportsMatching";

const GAMMA_BASE =
  (typeof process !== "undefined" && process.env.POLYMARKET_GAMMA_API_URL?.trim()) ||
  "https://gamma-api.polymarket.com";

/**
 * Flatten Gamma `/public-search` payload into suggestion-shaped rows
 * (markets + events only — no profiles/tags for dual explore).
 * @param {Record<string, unknown> | null | undefined} body
 * @param {number} max
 */
function flattenPublicSearchMarketsEvents(body, max = 40) {
  if (!body || typeof body !== "object") return [];
  /** @type {Record<string, unknown>[]} */
  const out = [];
  const pushMarket = (row, parent) => {
    if (!row || typeof row !== "object") return;
    const market = /** @type {Record<string, unknown>} */ (row);
    const conditionId = String(market.conditionId || market.condition_id || market.id || "").trim();
    const slug = String(market.slug || "").trim();
    if (!conditionId && !slug) return;
    out.push({
      entity: "market",
      id: String(market.id || conditionId || slug),
      slug,
      title: String(market.question || market.title || slug || conditionId).trim(),
      conditionId: conditionId || undefined,
      parentEventId: parent?.id ? String(parent.id) : undefined,
      parentEventSlug: parent?.slug ? String(parent.slug) : undefined,
      volume: market.volume,
      volume24hr: market.volume24hr ?? market.volume24h,
      closed: market.closed,
      active: market.active,
      tagLabels: Array.isArray(market.tags)
        ? market.tags.map((tag) => (typeof tag === "string" ? tag : String(tag?.label || tag?.slug || ""))).filter(Boolean)
        : undefined,
      raw: market,
    });
  };

  const events = Array.isArray(body.events) ? body.events : [];
  for (const event of events) {
    if (!event || typeof event !== "object") continue;
    const row = /** @type {Record<string, unknown>} */ (event);
    const nested = Array.isArray(row.markets) ? row.markets : [];
    if (nested.length) {
      for (const market of nested) pushMarket(market, row);
    } else {
      out.push({
        entity: "event",
        id: String(row.id || "").trim(),
        slug: String(row.slug || "").trim(),
        title: String(row.title || row.slug || "").trim(),
        volume: row.volume,
        volume24hr: row.volume24hr,
        closed: row.closed,
        live: row.live,
        active: row.active,
        raw: row,
      });
    }
  }

  const markets = Array.isArray(body.markets) ? body.markets : [];
  for (const market of markets) pushMarket(market, null);

  return out.slice(0, Math.max(1, Math.floor(Number(max) || 40)));
}

async function fetchPolymarketNlSuggestions(q, limitPerType, signal) {
  if (!isPolymarketPublicSearchEligible(q)) return [];
  const cap = Math.min(50, Math.max(5, Math.floor(Number(limitPerType) || 16)));
  const params = new URLSearchParams({
    q,
    limit_per_type: String(cap),
    search_tags: "false",
    search_profiles: "false",
    keep_closed_markets: "0",
    events_status: "active",
  });
  const res = await fetch(`${String(GAMMA_BASE).replace(/\/$/, "")}/public-search?${params}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `Polymarket search failed (${res.status})`);
  }
  const body = await res.json().catch(() => ({}));
  return flattenPublicSearchMarketsEvents(body, cap * 3);
}

/**
 * GET /api/integrations/markets/explore-search?q=…&limit=48
 * Combined Polymarket NL (Gamma public-search) + Kalshi NL (embedding search)
 * → unified dual-venue browse markets for DualVenueMarketExplore.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "markets-dual-explore-search",
      max: 90,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const rawQ = Array.isArray(req.query.q) ? req.query.q[0] : req.query.q;
  const q = String(rawQ || "").trim();
  const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
  const limit = Math.max(8, Math.min(96, Math.floor(Number(rawLimit) || 48)));

  if (!q) {
    return res.status(200).json({ q: "", markets: [], counts: { polymarket: 0, kalshi: 0, shown: 0 } });
  }

  const sportsExpand = expandSportsSearchQueries(q);
  const searchQueries = sportsExpand.queries.slice(0, 3);
  const canonicalQueryLabel = canonicalSportsSearchLabel(q) || sportsExpand.displayName;

  const wantPoly = searchQueries.some((query) => isPolymarketPublicSearchEligible(query));
  const wantKalshi = searchQueries.some((query) => isKalshiEmbeddingSearchEligible(query));
  if (!wantPoly && !wantKalshi) {
    return res.status(200).json({
      q,
      markets: [],
      counts: { polymarket: 0, kalshi: 0, shown: 0 },
      hint: "Type a longer search (at least 2 characters; Kalshi needs a 5+ letter word).",
      ...(canonicalQueryLabel ? { sportsCanonicalName: canonicalQueryLabel } : {}),
    });
  }

  try {
    const polyJobs = wantPoly
      ? searchQueries
          .filter((query) => isPolymarketPublicSearchEligible(query))
          .slice(0, 2)
          .map((query) => fetchPolymarketNlSuggestions(query, Math.ceil(limit * 0.6)))
      : [];
    const kalshiJobs = wantKalshi
      ? searchQueries
          .filter((query) => isKalshiEmbeddingSearchEligible(query))
          .slice(0, 2)
          .map((query) => fetchKalshiEmbeddingSearchSuggestions(query))
      : [];

    const [polySettledList, kalshiSettledList] = await Promise.all([
      Promise.allSettled(polyJobs),
      Promise.allSettled(kalshiJobs),
    ]);

    /** @type {Record<string, unknown>[]} */
    const polySuggestions = [];
    const seenPoly = new Set();
    for (const settled of polySettledList) {
      if (settled.status !== "fulfilled" || !Array.isArray(settled.value)) continue;
      for (const row of settled.value) {
        const key = String(row?.conditionId || row?.id || row?.slug || "");
        if (!key || seenPoly.has(key)) continue;
        seenPoly.add(key);
        polySuggestions.push(row);
      }
    }

    /** @type {unknown[]} */
    const kalshiSuggestions = [];
    const seenKalshi = new Set();
    for (const settled of kalshiSettledList) {
      if (settled.status !== "fulfilled") continue;
      const suggestions = Array.isArray(settled.value?.suggestions) ? settled.value.suggestions : [];
      for (const row of suggestions) {
        const key = String(row?.ticker || row?.eventTicker || row?.title || "");
        if (!key || seenKalshi.has(key)) continue;
        seenKalshi.add(key);
        kalshiSuggestions.push(row);
      }
    }

    const markets = dualVenueMarketsFromNlSearch({
      polySuggestions,
      kalshiSuggestions,
      limit,
    });
    const polyCount = markets.filter((row) => row.venue === "polymarket").length;
    const kalshiCount = markets.filter((row) => row.venue === "kalshi").length;

    const errors = [];
    for (const settled of polySettledList) {
      if (settled.status === "rejected") {
        errors.push(settled.reason instanceof Error ? settled.reason.message : "Polymarket search failed");
      }
    }
    for (const settled of kalshiSettledList) {
      if (settled.status === "rejected") {
        errors.push(settled.reason instanceof Error ? settled.reason.message : "Kalshi search failed");
      }
    }

    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json({
      q,
      markets,
      counts: { polymarket: polyCount, kalshi: kalshiCount, shown: markets.length },
      ...(canonicalQueryLabel ? { sportsCanonicalName: canonicalQueryLabel } : {}),
      ...(sportsExpand.resolution?.status === "ambiguous" ? { sportsAmbiguous: true } : {}),
      ...(errors.length ? { partialErrors: errors } : {}),
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : "Dual-venue search failed",
      q,
      markets: [],
    });
  }
}
