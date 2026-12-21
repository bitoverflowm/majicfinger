import { resolveCentaurRestConfig } from "@/lib/centaur/config";
import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { fetchKalshiEmbeddingSearchSuggestions, isKalshiEmbeddingSearchEligible } from "@/lib/kalshiLive/kalshiLiveEmbeddingSearch";
import { normalizeKalshiTagsByCategories } from "@/lib/kalshiLive/seriesDiscovery";
import { normalizeFeedAsset, relatedAssetCacheKey, resolveAssetClassName } from "@/lib/socialSignals/assets";
import { keepPolymarketConditionId } from "@/lib/socialSignals/conditionId";
import { normalizePolymarketSeries } from "@/lib/socialSignals/seriesWindows";
import { verifyRelatedMarketMatch } from "@/lib/socialSignals/match";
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
import {
  contextCacheKey,
  extractPostContext,
  kalshiContractLabel,
  orderEventChildren,
  polymarketContractLabel,
  preferContextDates,
  scoreEventChild,
  scoreEventGroup,
  scoreKalshiSeries,
} from "@/lib/socialSignals/eventGroups";

const GAMMA_BASE =
  (typeof process !== "undefined" && process.env.POLYMARKET_GAMMA_API_URL?.trim()) ||
  "https://gamma-api.polymarket.com";

const CACHE_TTL_MS = 8 * 60_000;
const TAG_TTL_MS = 30 * 60_000;
const SERIES_EVENT_CAP = 6;
const EVENT_PAGE_CAP = 2;
const EVENTS_PER_VENUE = 6;
const MARKET_PAGE_CAP = 4;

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

function finiteMarketStat(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function polySeriesTitle(event) {
  const series = normalizePolymarketSeries(event);
  return series?.title || "";
}

function mapPolyChild(market, event) {
  const conditionId = keepPolymarketConditionId(market?.conditionId || market?.condition_id);
  if (!conditionId) return null;
  if (market?.closed === true || market?.active === false) return null;
  const prices = polymarketOutcomePrices(market);
  const question = String(market.question || market.title || event?.title || "").trim();
  const series = normalizePolymarketSeries(event);
  const outcomes = (() => {
    const raw = market?.outcomes;
    if (Array.isArray(raw)) return raw.map((row) => String(row || "").trim()).filter(Boolean);
    if (typeof raw !== "string" || !raw.trim()) return null;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((row) => String(row || "").trim()).filter(Boolean) : null;
    } catch {
      return null;
    }
  })();
  return {
    venue: "polymarket",
    question,
    contractLabel: polymarketContractLabel(market) || question,
    groupItemTitle: String(market.groupItemTitle || "").trim() || null,
    eventTitle: String(event?.title || "").trim(),
    eventId: event?.id != null ? String(event.id) : null,
    seriesTitle: series?.title || null,
    seriesId: series?.id || null,
    seriesSlug: series?.slug || null,
    seriesFrequency: series?.recurrence || null,
    conditionId,
    slug: String(market.slug || "").trim() || null,
    ticker: null,
    openAt: market.eventStartTime || market.event_start_time || market.startDate || event?.startDate || null,
    closeAt: polyTimeWindow(market, event),
    tradingStatus: "open",
    acceptingOrders: market?.acceptingOrders !== false,
    resolutionStatus: String(market?.resolutionStatus || "").trim() || null,
    resolutionConfirmed: String(market?.resolutionStatus || "").toLowerCase() === "resolved",
    outcomes,
    volume: Number(market.volume24hr ?? market.volume ?? event?.volume ?? 0) || 0,
    volume24h: finiteMarketStat(market.volume24hr ?? market.volume24h),
    liquidity: finiteMarketStat(market.liquidityNum ?? market.liquidity),
    yesPrice: prices.yesPrice,
    noPrice: prices.noPrice,
    tokenId: polymarketYesTokenId(market),
    noTokenId: polymarketNoTokenId(market),
    imageUrl: polymarketImageUrl(market, event),
    tags: event?.tags || market.tags || [],
    category: null,
  };
}

async function hydratePolyEvent(event) {
  if (Array.isArray(event?.markets) && event.markets.length && normalizePolymarketSeries(event)) return event;
  const id = event?.id != null ? String(event.id).trim() : "";
  const slug = String(event?.slug || "").trim();
  try {
    if (id) return await fetchJson(gammaUrl(`/events/${encodeURIComponent(id)}`));
    if (slug) return await fetchJson(gammaUrl(`/events/slug/${encodeURIComponent(slug)}`));
  } catch {
    return event;
  }
  return event;
}

async function parentEventFromMarket(market) {
  const embedded = Array.isArray(market?.events) ? market.events[0] : null;
  if (embedded?.id != null || embedded?.slug) return hydratePolyEvent(embedded);
  const conditionId = keepPolymarketConditionId(market?.conditionId || market?.condition_id);
  if (!conditionId) return null;
  try {
    const body = await fetchJson(gammaUrl(`/markets?condition_ids=${encodeURIComponent(conditionId)}&limit=1`));
    const row = Array.isArray(body) ? body[0] : body;
    const parent = Array.isArray(row?.events) ? row.events[0] : null;
    if (!parent) return null;
    return hydratePolyEvent(parent);
  } catch {
    return null;
  }
}

function rememberPolyEvent(events, seen, event) {
  const id = event?.id != null ? String(event.id) : String(event?.slug || "").trim();
  if (!id || seen.has(id)) return;
  seen.add(id);
  events.push(event);
}

async function polymarketTaggedEvents(asset) {
  const scope = venueScopeForClass(asset.className);
  const slugs = [...polymarketAssetTagSlugs(asset), ...(scope?.polymarketSlugs || [])];
  const events = [];
  const seen = new Set();
  for (const slug of slugs) {
    const tag = await resolvePolymarketTag(slug);
    if (!tag?.id) continue;
    const specific = !scope?.polymarketSlugs?.includes(slug);
    const params = new URLSearchParams({
      tag_id: tag.id,
      closed: "false",
      limit: "40",
    });
    let pages = 0;
    let cursor = "";
    do {
      if (cursor) params.set("after_cursor", cursor);
      const body = await fetchJson(gammaUrl(`/events/keyset?${params}`));
      for (const event of Array.isArray(body?.events) ? body.events : []) rememberPolyEvent(events, seen, event);
      cursor = String(body?.next_cursor || "").trim();
      pages += 1;
    } while (specific && cursor && pages < EVENT_PAGE_CAP);
    if (specific && events.length) break;
  }
  return events;
}

async function polymarketSearchEvents(asset) {
  const queries = [asset.name, asset.symbol].map((q) => String(q || "").trim()).filter((q) => q.length >= 2);
  const events = [];
  const seen = new Set();
  for (const q of queries.slice(0, 2)) {
    const params = new URLSearchParams({
      q,
      limit_per_type: "12",
      search_tags: "false",
      search_profiles: "false",
      keep_closed_markets: "0",
      events_status: "active",
    });
    const body = await fetchJson(gammaUrl(`/public-search?${params}`));
    for (const event of Array.isArray(body?.events) ? body.events : []) rememberPolyEvent(events, seen, event);
    for (const market of Array.isArray(body?.markets) ? body.markets : []) {
      if (market?.closed === true) continue;
      const parent = await parentEventFromMarket(market);
      if (parent) rememberPolyEvent(events, seen, parent);
    }
  }
  return events;
}

function buildPolyGroup(asset, event, context) {
  const children = [];
  for (const market of Array.isArray(event?.markets) ? event.markets : []) {
    const child = mapPolyChild(market, event);
    if (child) children.push(child);
  }
  if (!children.length) return null;
  const scored = scoreEventGroup(
    asset,
    {
      title: event.title,
      window: event.endDate || event.end_date_iso || "",
      seriesTitle: polySeriesTitle(event),
      tags: event.tags,
      category: event.category,
    },
    children,
    context,
  );
  if (!scored.ok) return null;
  const best = [...children].sort((a, b) => scoreEventChild(b, context) - scoreEventChild(a, context))[0];
  const markets = orderEventChildren("polymarket", children, best?.conditionId);
  return {
    venue: "polymarket",
    eventId: event?.id != null ? String(event.id) : String(event?.slug || ""),
    slug: String(event?.slug || "").trim() || null,
    title: String(event?.title || "").trim(),
    seriesTitle: polySeriesTitle(event) || null,
    window: event?.endDate || event?.end_date_iso || null,
    matchReason: scored.reason,
    score: scored.score,
    markets,
  };
}

async function discoverPolymarket(asset, context) {
  const scope = venueScopeForClass(asset.className)?.polymarketSlugs?.join(",") || "search";
  const key = `polymarket|events6|${relatedAssetCacheKey(asset)}|${scope}|${contextCacheKey(context)}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  try {
    let raw = [];
    try {
      raw = await polymarketTaggedEvents(asset);
    } catch {
      raw = [];
    }
    if (!raw.length) raw = await polymarketSearchEvents(asset);
    const hydrated = [];
    for (const event of raw.slice(0, 40)) hydrated.push(await hydratePolyEvent(event));
    let groups = hydrated.map((event) => buildPolyGroup(asset, event, context)).filter(Boolean);
    if (!groups.length) {
      const searched = await polymarketSearchEvents(asset);
      const searchedHydrated = [];
      for (const event of searched.slice(0, 24)) searchedHydrated.push(await hydratePolyEvent(event));
      groups = searchedHydrated.map((event) => buildPolyGroup(asset, event, context)).filter(Boolean);
    }
    groups = preferContextDates(groups, context);
    groups.sort((a, b) => b.score - a.score || String(a.window || "").localeCompare(String(b.window || "")));
    groups = groups.slice(0, EVENTS_PER_VENUE);
    const markets = groups.flatMap((group) => group.markets);
    const value = { venue: "polymarket", status: "ok", events: groups, markets, error: null };
    cacheSet(key, value);
    return value;
  } catch (err) {
    return {
      venue: "polymarket",
      status: "unavailable",
      events: [],
      markets: [],
      error: err instanceof Error ? err.message : "Polymarket unavailable",
    };
  }
}

function kalshiMarketOpen(market) {
  const status = String(market?.status || "").toLowerCase();
  return !status || status === "open" || status === "active";
}

function mapKalshiChild(market, event, seriesTitle, seriesFrequency) {
  const ticker = String(market?.ticker || "").trim();
  if (!ticker || !kalshiMarketOpen(market)) return null;
  const eventTicker = String(event?.event_ticker || market?.event_ticker || "").trim();
  const seriesTicker = String(event?.series_ticker || "").trim();
  const yesPrice = kalshiYesPrice(market);
  const question = String(market.title || market.yes_sub_title || event?.title || "").trim();
  return {
    venue: "kalshi",
    question,
    contractLabel: kalshiContractLabel(market) || question,
    yesSubTitle: String(market.yes_sub_title || "").trim() || null,
    noSubTitle: String(market.no_sub_title || "").trim() || null,
    strikeType: String(market.strike_type || "").trim() || null,
    floorStrike: market.floor_strike ?? null,
    capStrike: market.cap_strike ?? null,
    eventTitle: String(event?.title || "").trim(),
    eventTicker: eventTicker || null,
    seriesTitle: seriesTitle || seriesTicker,
    seriesTicker: seriesTicker || null,
    seriesFrequency: String(seriesFrequency || "").trim() || null,
    conditionId: null,
    slug: null,
    ticker,
    openAt: market.open_time || null,
    closeAt: market.close_time || market.expected_expiration_time || event?.strike_date || null,
    tradingStatus: String(market.status || "").trim() || null,
    result: "",
    resolutionConfirmed: false,
    volume: kalshiVolume(market),
    volume24h: finiteMarketStat(market.volume_24h_fp ?? market.volume_24h ?? market.volume24h),
    liquidity: finiteMarketStat(market.liquidity_dollars ?? market.liquidity),
    yesPrice,
    noPrice: yesPrice == null ? kalshiNoPrice(market, yesPrice) : Math.max(0, Math.round((1 - yesPrice) * 10000) / 10000),
    imageUrl: kalshiImageUrl(market, event),
    tags: event?.tags || [],
    category: event?.category || null,
  };
}

async function fetchKalshiEventMarkets(eventTicker) {
  const markets = [];
  let cursor = "";
  let pages = 0;
  do {
    const params = new URLSearchParams({
      event_ticker: eventTicker,
      status: "open",
      limit: "200",
    });
    if (cursor) params.set("cursor", cursor);
    const body = await fetchJson(`${kalshiLiveUrl("markets")}?${params}`);
    for (const market of Array.isArray(body?.markets) ? body.markets : []) markets.push(market);
    cursor = String(body?.cursor || "").trim();
    pages += 1;
  } while (cursor && pages < MARKET_PAGE_CAP);
  return markets;
}

async function hydrateKalshiEvent(event) {
  const eventTicker = String(event?.event_ticker || "").trim();
  let next = event;
  const nested = Array.isArray(event?.markets) ? event.markets : null;
  if ((!nested || !nested.length) && eventTicker) {
    try {
      const body = await fetchJson(
        `${kalshiLiveUrl(`events/${encodeURIComponent(eventTicker)}`)}?with_nested_markets=true`,
      );
      next = body?.event && typeof body.event === "object" ? { ...event, ...body.event } : { ...event, ...(body || {}) };
    } catch {
      next = event;
    }
  }
  const markets = Array.isArray(next?.markets) ? next.markets : [];
  if (!markets.length && eventTicker) {
    try {
      next = { ...next, markets: await fetchKalshiEventMarkets(eventTicker) };
    } catch {
      next = { ...next, markets: [] };
    }
  }
  return next;
}

async function kalshiSeriesEvents(seriesTicker) {
  const events = [];
  let cursor = "";
  let pages = 0;
  do {
    const params = new URLSearchParams({
      series_ticker: seriesTicker,
      status: "open",
      with_nested_markets: "true",
      limit: "50",
    });
    if (cursor) params.set("cursor", cursor);
    const body = await fetchJson(`${kalshiLiveUrl("events")}?${params}`);
    for (const event of Array.isArray(body?.events) ? body.events : []) events.push(event);
    cursor = String(body?.cursor || "").trim();
    pages += 1;
  } while (cursor && pages < EVENT_PAGE_CAP);
  return events;
}

async function kalshiSearchEvents(asset) {
  const q = String(asset.name || asset.symbol || "").trim();
  if (!isKalshiEmbeddingSearchEligible(q) && !isKalshiEmbeddingSearchEligible(asset.symbol)) return [];
  const query = isKalshiEmbeddingSearchEligible(q) ? q : String(asset.symbol || "");
  const body = await fetchKalshiEmbeddingSearchSuggestions(query);
  const suggestions = Array.isArray(body?.suggestions) ? body.suggestions : [];
  const events = [];
  const seen = new Set();
  for (const row of suggestions.slice(0, 6)) {
    const eventTicker = String(row.event_ticker || row.eventTicker || "").trim();
    const seriesTicker = String(row.series_ticker || row.ticker || "").trim();
    if (eventTicker) {
      try {
        const detail = await fetchJson(
          `${kalshiLiveUrl(`events/${encodeURIComponent(eventTicker)}`)}?with_nested_markets=true`,
        );
        const event = detail?.event && typeof detail.event === "object" ? detail.event : detail;
        const id = String(event?.event_ticker || "").trim();
        if (id && !seen.has(id)) {
          seen.add(id);
          events.push({ ...event, seriesTitle: String(row.title || event.series_ticker || "") });
        }
      } catch {
        /* try the series next */
      }
    }
    if (!seriesTicker) continue;
    try {
      const seriesEvents = await kalshiSeriesEvents(seriesTicker);
      for (const event of seriesEvents) {
        const id = String(event?.event_ticker || "").trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        events.push({ ...event, seriesTitle: String(row.title || seriesTicker) });
      }
    } catch {
      /* candidate series unavailable */
    }
  }
  return events;
}

async function buildKalshiGroup(asset, event, context, seriesMeta) {
  const hydrated = await hydrateKalshiEvent(event);
  const eventTicker = String(hydrated?.event_ticker || "").trim();
  const seriesTicker = String(hydrated?.series_ticker || "").trim();
  if (!eventTicker) return null;
  const seriesTitle = String(seriesMeta?.title || hydrated.seriesTitle || seriesTicker).trim();
  const children = [];
  for (const market of Array.isArray(hydrated.markets) ? hydrated.markets : []) {
    const child = mapKalshiChild(market, hydrated, seriesTitle, seriesMeta?.frequency);
    if (child) children.push(child);
  }
  if (!children.length) return null;
  const scored = scoreEventGroup(
    asset,
    {
      title: hydrated.title,
      window: hydrated.sub_title || hydrated.strike_date || "",
      seriesTitle,
      tags: seriesMeta?.tags || hydrated.tags,
      category: seriesMeta?.category || hydrated.category,
    },
    children,
    context,
  );
  if (!scored.ok) return null;
  const best = [...children].sort((a, b) => scoreEventChild(b, context) - scoreEventChild(a, context))[0];
  return {
    venue: "kalshi",
    eventId: eventTicker,
    eventTicker,
    seriesTicker: seriesTicker || null,
    title: String(hydrated.title || "").trim(),
    seriesTitle: seriesTitle || null,
    window: hydrated.sub_title || hydrated.strike_date || null,
    matchReason: scored.reason,
    score: scored.score,
    markets: orderEventChildren("kalshi", children, best?.ticker),
  };
}

async function discoverKalshi(asset, context) {
  const scope = venueScopeForClass(asset.className);
  const scopeKey = scope ? `${scope.kalshiCategory || "none"}` : "search";
  const key = `kalshi|events6|${relatedAssetCacheKey(asset)}|${scopeKey}|${contextCacheKey(context)}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  try {
    const raw = [];
    const seen = new Set();
    if (scope?.kalshiCategory) {
      const catalog = await loadKalshiTagsByCategories();
      const liveTags = catalog.tagsByCategory?.[scope.kalshiCategory] || [];
      const tags = kalshiTagsForAsset(asset, liveTags);
      const params = new URLSearchParams({ category: scope.kalshiCategory, include_volume: "false" });
      if (tags.length) params.set("tags", tags.join(","));
      const body = await fetchJson(`${kalshiLiveUrl("series")}?${params}`);
      const series = (Array.isArray(body?.series) ? body.series : [])
        .map((row) => ({ row, rank: scoreKalshiSeries(asset, row, context) }))
        .filter((item) => item.rank.ok)
        .sort((a, b) => b.rank.score - a.rank.score)
        .map((item) => item.row);
      for (const row of series.slice(0, SERIES_EVENT_CAP * 2)) {
        const ticker = String(row.ticker || "").trim();
        if (!ticker) continue;
        let events = [];
        try {
          events = await kalshiSeriesEvents(ticker);
        } catch {
          continue;
        }
        const datedEvents = preferContextDates(
          events.map((event) => ({
            event,
            title: event?.title,
            window: event?.sub_title || event?.strike_date || "",
            markets: event?.markets,
          })),
          context,
        ).map((row) => row.event);
        for (const event of datedEvents.slice(0, 16)) {
          const id = String(event?.event_ticker || "").trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          raw.push({ event, series: row });
        }
      }
    }
    const addSearchEvents = async () => {
      const searched = await kalshiSearchEvents(asset);
      for (const event of searched) {
        const id = String(event?.event_ticker || "").trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        raw.push({ event, series: { title: event.seriesTitle, tags: [], category: event.category } });
      }
    };
    if (!raw.length) await addSearchEvents();

    let groups = [];
    for (const row of raw) {
      const group = await buildKalshiGroup(asset, row.event, context, row.series);
      if (group) groups.push(group);
    }
    if (!groups.length) {
      await addSearchEvents();
      for (const row of raw) {
        const group = await buildKalshiGroup(asset, row.event, context, row.series);
        if (group && !groups.some((item) => item.eventId === group.eventId)) groups.push(group);
      }
    }
    groups = preferContextDates(groups, context);
    groups.sort((a, b) => b.score - a.score || String(a.window || "").localeCompare(String(b.window || "")));
    groups = groups.slice(0, EVENTS_PER_VENUE);
    const markets = groups.flatMap((group) => group.markets);
    const value = { venue: "kalshi", status: "ok", events: groups, markets, error: null };
    cacheSet(key, value);
    return value;
  } catch (err) {
    return {
      venue: "kalshi",
      status: "unavailable",
      events: [],
      markets: [],
      error: err instanceof Error ? err.message : null,
    };
  }
}

/**
 * Related open contracts for one Centaur asset. Venues fail independently.
 * @param {ReturnType<typeof normalizeFeedAsset>} asset
 */
export async function relatedMarketsForAsset(asset, context = extractPostContext("")) {
  const [polymarket, kalshi] = await Promise.all([
    discoverPolymarket(asset, context),
    discoverKalshi(asset, context),
  ]);
  return {
    asset,
    cacheKey: relatedAssetCacheKey(asset),
    polymarket,
    kalshi,
  };
}

export async function relatedMarketsForAssets(assets, contextText = "") {
  const context = extractPostContext(contextText);
  const enriched = await enrichCentaurAssetClasses(assets.map((row) => normalizeFeedAsset(row)).filter(Boolean));
  return Promise.all(enriched.map((asset) => relatedMarketsForAsset(asset, context)));
}

export function relatedMarketsCacheSize() {
  return memo.size;
}
