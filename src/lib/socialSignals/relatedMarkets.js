import { resolveCentaurRestConfig } from "@/lib/centaur/config";
import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { fetchKalshiEmbeddingSearchSuggestions, isKalshiEmbeddingSearchEligible } from "@/lib/kalshiLive/kalshiLiveEmbeddingSearch";
import { normalizeKalshiTagsByCategories } from "@/lib/kalshiLive/seriesDiscovery";
import { normalizeFeedAsset, relatedAssetCacheKey, resolveAssetClassName } from "@/lib/socialSignals/assets";
import { keepPolymarketConditionId } from "@/lib/socialSignals/conditionId";
import { rankRelatedMarkets, verifyRelatedMarketMatch } from "@/lib/socialSignals/match";
import {
  kalshiImageUrl,
  kalshiNoPrice,
  kalshiVolume,
  kalshiYesPrice,
  polymarketImageUrl,
  polymarketOutcomePrices,
  polymarketNoTokenId,
  polymarketYesTokenId,
} from "@/lib/socialSignals/relatedMarketDisplay";
import { kalshiTagsForAsset, polymarketAssetTagSlugs, venueScopeForClass } from "@/lib/socialSignals/venueScope";

const GAMMA_BASE =
  (typeof process !== "undefined" && process.env.POLYMARKET_GAMMA_API_URL?.trim()) ||
  "https://gamma-api.polymarket.com";

const CACHE_TTL_MS = 8 * 60_000;
const TAG_TTL_MS = 30 * 60_000;
const MAX_PER_VENUE = 2;
const SERIES_EVENT_CAP = 4;

/** @type {Map<string, { at: number; value: unknown }>} */
const memo = new Map();

function cacheGet(key, ttl = CACHE_TTL_MS) {
  const hit = memo.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > ttl) {
    memo.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  memo.set(key, { at: Date.now(), value });
  if (memo.size > 400) {
    const first = memo.keys().next().value;
    if (first) memo.delete(first);
  }
}

async function fetchJson(url, { timeoutMs = 10_000 } = {}) {
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} for ${url}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

function gammaUrl(path) {
  return `${String(GAMMA_BASE).replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

async function resolvePolymarketTag(slug) {
  const key = `poly-tag:${slug}`;
  const cached = cacheGet(key, TAG_TTL_MS);
  if (cached !== null && cached !== undefined) return cached;
  try {
    const body = await fetchJson(gammaUrl(`/tags/slug/${encodeURIComponent(slug)}`));
    const id = body?.id != null ? String(body.id) : "";
    const value = id ? { id, slug: String(body.slug || slug), label: String(body.label || slug) } : null;
    cacheSet(key, value);
    return value;
  } catch (error) {
    if (error?.status === 404) {
      cacheSet(key, null);
      return null;
    }
    throw error;
  }
}

async function loadKalshiTagsByCategories() {
  const key = "kalshi-tags";
  const cached = cacheGet(key, TAG_TTL_MS);
  if (cached) return cached;
  const body = await fetchJson(kalshiLiveUrl("search/tags_by_categories"));
  const normalized = normalizeKalshiTagsByCategories(body?.tags_by_categories);
  cacheSet(key, normalized);
  return normalized;
}

/**
 * Enrich feed assets with Centaur discovery class when the key is present.
 * Feed OpenAPI AssetSummary has no class; discovery does.
 * @param {ReturnType<typeof normalizeFeedAsset>[]} assets
 */
export async function enrichCentaurAssetClasses(assets) {
  const list = Array.isArray(assets) ? assets : [];
  const missing = list.filter((asset) => asset && !asset.className && asset.id != null);
  if (!missing.length) {
    return list.map((asset) => ({
      ...asset,
      className: resolveAssetClassName(asset),
    }));
  }
  const { apiKey, baseUrl, configured } = resolveCentaurRestConfig();
  if (!configured) {
    return list.map((asset) => ({
      ...asset,
      className: resolveAssetClassName(asset),
    }));
  }
  const ids = [...new Set(missing.map((asset) => asset.id))].slice(0, 50);
  const cacheKey = `centaur-assets:${ids.join(",")}`;
  let discovered = cacheGet(cacheKey);
  if (!discovered) {
    try {
      const url = new URL("/v2/assets", `${baseUrl}/`);
      url.searchParams.set("assetIds", ids.join(","));
      url.searchParams.set("limit", String(Math.min(200, ids.length)));
      const res = await fetch(url, {
        headers: { "x-api-key": apiKey, accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      const body = await res.json().catch(() => null);
      discovered = Array.isArray(body?.data?.results) ? body.data.results : [];
      cacheSet(cacheKey, discovered);
    } catch {
      discovered = [];
    }
  }
  const byId = new Map();
  for (const row of discovered) {
    const id = Number(row?.id);
    if (!Number.isFinite(id)) continue;
    byId.set(id, row);
  }
  return list.map((asset) => {
    const extra = asset.id != null ? byId.get(asset.id) : null;
    const next = {
      ...asset,
      name: asset.name || String(extra?.name || ""),
      symbol: asset.symbol || String(extra?.symbol || ""),
      slug: asset.slug || extra?.slug || null,
      assetClass: extra?.assetClass ?? asset.assetClass,
      resolvedAssetClass: extra?.resolvedAssetClass ?? asset.resolvedAssetClass,
    };
    return {
      ...next,
      className: resolveAssetClassName(next),
    };
  });
}

function polyTimeWindow(market, event) {
  return (
    market?.endDate ||
    market?.end_date_iso ||
    event?.endDate ||
    event?.end_date_iso ||
    market?.closedTime ||
    null
  );
}

function flattenPolyEventMarkets(events) {
  const out = [];
  for (const event of Array.isArray(events) ? events : []) {
    const markets = Array.isArray(event?.markets) ? event.markets : [];
    for (const market of markets) {
      const conditionId = keepPolymarketConditionId(market?.conditionId || market?.condition_id);
      if (!conditionId) continue;
      if (market?.closed === true || market?.active === false) continue;
      out.push({
        venue: "polymarket",
        question: String(market.question || market.title || event.title || "").trim(),
        eventTitle: String(event.title || "").trim(),
        seriesTitle: "",
        conditionId,
        slug: String(market.slug || event.slug || "").trim() || null,
        ticker: null,
        closeAt: polyTimeWindow(market, event),
        volume: Number(market.volume24hr ?? market.volume ?? event.volume ?? 0) || 0,
        tags: event.tags || market.tags || [],
        category: null,
      });
    }
  }
  return out;
}

async function polymarketTaggedCandidates(asset) {
  const scope = venueScopeForClass(asset.className);
  const slugs = [...polymarketAssetTagSlugs(asset), ...(scope?.polymarketSlugs || [])];
  /** @type {ReturnType<typeof flattenPolyEventMarkets>} */
  const candidates = [];
  const seen = new Set();
  for (const slug of slugs) {
    const tag = await resolvePolymarketTag(slug);
    if (!tag?.id) continue;
    const specific = !scope?.polymarketSlugs?.includes(slug);
    const params = new URLSearchParams({
      tag_id: tag.id,
      closed: "false",
      limit: "50",
    });
    let pages = 0;
    let cursor = "";
    do {
      if (cursor) params.set("after_cursor", cursor);
      const body = await fetchJson(gammaUrl(`/events/keyset?${params}`));
      const rows = flattenPolyEventMarkets(body?.events);
      for (const row of rows) {
        if (seen.has(row.conditionId)) continue;
        seen.add(row.conditionId);
        candidates.push(row);
      }
      cursor = String(body?.next_cursor || "").trim();
      pages += 1;
      // One page for broad class tags; specific tags may take a second page.
    } while (specific && cursor && pages < 2);
    if (specific && candidates.length) break;
  }
  return candidates;
}

async function polymarketSearchCandidates(asset) {
  const queries = [asset.name, asset.symbol].map((q) => String(q || "").trim()).filter((q) => q.length >= 2);
  const out = [];
  const seen = new Set();
  for (const q of queries.slice(0, 2)) {
    const params = new URLSearchParams({
      q,
      limit_per_type: "20",
      search_tags: "false",
      search_profiles: "false",
      keep_closed_markets: "0",
      events_status: "active",
    });
    const body = await fetchJson(gammaUrl(`/public-search?${params}`));
    const fromEvents = flattenPolyEventMarkets(body?.events);
    for (const row of fromEvents) {
      if (seen.has(row.conditionId)) continue;
      seen.add(row.conditionId);
      out.push(row);
    }
    for (const market of Array.isArray(body?.markets) ? body.markets : []) {
      const conditionId = keepPolymarketConditionId(market?.conditionId || market?.condition_id);
      if (!conditionId || seen.has(conditionId)) continue;
      if (market?.closed === true) continue;
      seen.add(conditionId);
      out.push({
        venue: "polymarket",
        question: String(market.question || market.title || "").trim(),
        eventTitle: "",
        seriesTitle: "",
        conditionId,
        slug: String(market.slug || "").trim() || null,
        ticker: null,
        closeAt: market.endDate || market.end_date_iso || null,
        volume: Number(market.volume24hr ?? market.volume ?? 0) || 0,
        tags: market.tags || [],
        category: null,
      });
    }
  }
  return out;
}

function pickVerified(asset, candidates) {
  const verified = [];
  for (const row of candidates) {
    const verdict = verifyRelatedMarketMatch(asset, row);
    if (!verdict.ok) continue;
    verified.push({ ...row, priceLike: verdict.priceLike, matchReason: verdict.reason });
  }
  return rankRelatedMarkets(verified).slice(0, MAX_PER_VENUE);
}

/**
 * Holder Terminal needs the Gamma condition id. Keep a full venue id as-is.
 * If the candidate id is missing or not 64 hex chars, recover it from the market slug.
 * Never pad or rewrite a real id, including ids that end in zeros.
 * @param {Array<{ conditionId?: string | null; slug?: string | null }>} markets
 */
async function resolvePolymarketConditionIds(markets) {
  const out = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    let conditionId = keepPolymarketConditionId(market?.conditionId);
    const slug = String(market?.slug || "").trim();
    if (slug) {
      try {
        const body = await fetchJson(gammaUrl(`/markets?slug=${encodeURIComponent(slug)}&limit=1`));
        const row = Array.isArray(body) ? body[0] : body;
        const resolved = keepPolymarketConditionId(row?.conditionId || row?.condition_id);
        if (resolved) conditionId = resolved;
      } catch {
        /* keep the candidate id when slug lookup fails */
      }
    }
    if (!conditionId) continue;
    out.push({ ...market, conditionId });
  }
  return out;
}

async function discoverPolymarket(asset) {
  const scope = venueScopeForClass(asset.className)?.polymarketSlugs?.join(",") || "search";
  const key = `polymarket|display5|${relatedAssetCacheKey(asset)}|${scope}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  let unavailable = false;
  let error = null;
  try {
    let candidates = [];
    try {
      candidates = await polymarketTaggedCandidates(asset);
    } catch (err) {
      error = err instanceof Error ? err.message : "Polymarket tag discovery failed";
    }
    let picked = pickVerified(asset, candidates);
    if (!picked.length) {
      const searched = await polymarketSearchCandidates(asset);
      picked = pickVerified(asset, searched);
    }
    picked = await resolvePolymarketConditionIds(picked);
    picked = await enrichPolymarketDisplay(picked);
    const value = { venue: "polymarket", status: "ok", markets: picked, error: null };
    if (picked.length) cacheSet(key, value);
    return value;
  } catch (err) {
    unavailable = true;
    error = err instanceof Error ? err.message : "Polymarket unavailable";
  }
  return { venue: "polymarket", status: unavailable ? "unavailable" : "ok", markets: [], error };
}

function seriesLooksRelevant(asset, series) {
  const verdict = verifyRelatedMarketMatch(asset, {
    question: series?.title || "",
    eventTitle: series?.title || "",
    seriesTitle: series?.title || "",
    ticker: series?.ticker || "",
    tags: series?.tags || [],
    category: series?.category || "",
  });
  return verdict.ok;
}

async function kalshiOpenEvents(seriesTicker) {
  const params = new URLSearchParams({
    series_ticker: seriesTicker,
    status: "open",
    with_nested_markets: "true",
    limit: "20",
  });
  const body = await fetchJson(`${kalshiLiveUrl("events")}?${params}`);
  const events = Array.isArray(body?.events) ? body.events : [];
  const out = [];
  for (const event of events) {
    const markets = Array.isArray(event?.markets) ? event.markets : [];
    for (const market of markets) {
      const status = String(market?.status || "").toLowerCase();
      if (status && status !== "open" && status !== "active") continue;
      const ticker = String(market?.ticker || "").trim();
      if (!ticker) continue;
      out.push({
        venue: "kalshi",
        question: String(market.title || market.yes_sub_title || event.title || "").trim(),
        eventTitle: String(event.title || "").trim(),
        seriesTitle: String(event.series_ticker || seriesTicker),
        conditionId: null,
        slug: null,
        ticker,
        eventTicker: String(event.event_ticker || "").trim() || null,
        seriesTicker,
        closeAt: market.close_time || market.expected_expiration_time || event.strike_date || null,
        volume: Number(market.volume_24h ?? market.volume ?? 0) || 0,
        tags: event.tags || market.tags || [],
        category: event.category || null,
      });
    }
  }
  return out;
}

async function kalshiSearchCandidates(asset) {
  const q = String(asset.name || asset.symbol || "").trim();
  if (!isKalshiEmbeddingSearchEligible(q) && !isKalshiEmbeddingSearchEligible(asset.symbol)) return [];
  const query = isKalshiEmbeddingSearchEligible(q) ? q : String(asset.symbol || "");
  const body = await fetchKalshiEmbeddingSearchSuggestions(query);
  const suggestions = Array.isArray(body?.suggestions) ? body.suggestions : [];
  const out = [];
  for (const row of suggestions.slice(0, 8)) {
    const seriesTicker = String(row.ticker || "").trim();
    if (!seriesTicker) continue;
    const nested = Array.isArray(row.markets) ? row.markets : [];
    if (nested.length) {
      for (const market of nested) {
        const ticker = String(market.ticker || market.market_ticker || "").trim();
        if (!ticker) continue;
        out.push({
          venue: "kalshi",
          question: String(market.title || market.yes_sub_title || row.title || "").trim(),
          eventTitle: String(row.title || "").trim(),
          seriesTitle: String(row.title || seriesTicker),
          ticker,
          eventTicker: row.eventTicker || null,
          seriesTicker,
          closeAt: market.close_time || null,
          volume: Number(market.volume || 0) || 0,
          tags: [],
          category: row.category || null,
          conditionId: null,
          slug: null,
        });
      }
    } else {
      const events = await kalshiOpenEvents(seriesTicker);
      out.push(...events);
    }
  }
  return out;
}

async function discoverKalshi(asset) {
  const scope = venueScopeForClass(asset.className);
  const scopeKey = scope ? `${scope.kalshiCategory || "none"}` : "search";
  const key = `kalshi|display4|${relatedAssetCacheKey(asset)}|${scopeKey}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  try {
    let candidates = [];
    if (scope?.kalshiCategory) {
      const catalog = await loadKalshiTagsByCategories();
      const liveTags = catalog.tagsByCategory?.[scope.kalshiCategory] || [];
      const tags = kalshiTagsForAsset(asset, liveTags);
      const params = new URLSearchParams({ category: scope.kalshiCategory, include_volume: "false" });
      if (tags.length) params.set("tags", tags.join(","));
      const body = await fetchJson(`${kalshiLiveUrl("series")}?${params}`);
      const series = (Array.isArray(body?.series) ? body.series : []).filter((row) => seriesLooksRelevant(asset, row));
      for (const row of series.slice(0, SERIES_EVENT_CAP)) {
        const ticker = String(row.ticker || "").trim();
        if (!ticker) continue;
        const events = await kalshiOpenEvents(ticker);
        for (const event of events) {
          candidates.push({
            ...event,
            seriesTitle: String(row.title || ticker),
            tags: row.tags || [],
            category: row.category || scope.kalshiCategory,
          });
        }
      }
    }
    let picked = pickVerified(asset, candidates);
    if (!picked.length) {
      const searched = await kalshiSearchCandidates(asset);
      picked = pickVerified(asset, searched);
    }
    picked = await enrichKalshiDisplay(picked);
    const value = { venue: "kalshi", status: "ok", markets: picked, error: null };
    if (picked.length) cacheSet(key, value);
    return value;
  } catch (err) {
    return {
      venue: "kalshi",
      status: "unavailable",
      markets: [],
      error: err instanceof Error ? err.message : null,
    };
  }
}

async function enrichPolymarketDisplay(markets) {
  const out = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    const conditionId = keepPolymarketConditionId(market?.conditionId);
    let row = null;
    if (conditionId) {
      try {
        const body = await fetchJson(
          gammaUrl(`/markets?condition_ids=${encodeURIComponent(conditionId)}&limit=1`),
        );
        row = Array.isArray(body) ? body[0] : body;
      } catch {
        row = null;
      }
    }
    const event = Array.isArray(row?.events) ? row.events[0] : null;
    const prices = polymarketOutcomePrices(row);
    const volume = Number(row?.volume ?? row?.volumeNum ?? market.volume) || market.volume || 0;
    const gammaTags = Array.isArray(row?.tags) && row.tags.length ? row.tags : event?.tags;
    out.push({
      ...market,
      yesPrice: prices.yesPrice,
      noPrice: prices.noPrice,
      imageUrl: polymarketImageUrl(row, event),
      tokenId: polymarketYesTokenId(row),
      noTokenId: polymarketNoTokenId(row),
      closeAt: market.closeAt || row?.endDate || row?.end_date_iso || null,
      volume,
      tags: Array.isArray(gammaTags) && gammaTags.length ? gammaTags : market.tags || [],
    });
  }
  return out;
}

async function enrichKalshiDisplay(markets) {
  const out = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    const ticker = String(market?.ticker || "").trim();
    let row = null;
    if (ticker) {
      try {
        const body = await fetchJson(kalshiLiveUrl(`markets/${encodeURIComponent(ticker)}`));
        row = body?.market && typeof body.market === "object" ? body.market : body;
      } catch {
        row = null;
      }
    }
    const yesPrice = kalshiYesPrice(row);
    const noFromBook = row?.last_price_dollars || row?.last_price ? null : kalshiNoPrice(row, yesPrice);
    out.push({
      ...market,
      yesPrice,
      noPrice: yesPrice == null ? noFromBook : Math.max(0, Math.round((1 - yesPrice) * 10000) / 10000),
      imageUrl: kalshiImageUrl(row),
      closeAt: market.closeAt || row?.close_time || row?.expected_expiration_time || null,
      volume: kalshiVolume(row) || market.volume || 0,
    });
  }
  return out;
}

/**
 * Related open contracts for one Centaur asset. Venues fail independently.
 * @param {ReturnType<typeof normalizeFeedAsset>} asset
 */
export async function relatedMarketsForAsset(asset) {
  const [polymarket, kalshi] = await Promise.all([discoverPolymarket(asset), discoverKalshi(asset)]);
  return {
    asset,
    cacheKey: relatedAssetCacheKey(asset),
    polymarket,
    kalshi,
  };
}

export async function relatedMarketsForAssets(assets) {
  const enriched = await enrichCentaurAssetClasses(assets.map((row) => normalizeFeedAsset(row)).filter(Boolean));
  return Promise.all(enriched.map((asset) => relatedMarketsForAsset(asset)));
}

export function relatedMarketsCacheSize() {
  return memo.size;
}
