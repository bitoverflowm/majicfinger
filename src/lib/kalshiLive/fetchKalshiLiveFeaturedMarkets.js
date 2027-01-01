import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { readDurableMemo, writeDurableMemo } from "@/lib/warRoom/durableMemo";

const FEATURED_LIMIT_DEFAULT = 5;
const FEATURED_POOL_SIZE = 48;
const FEATURED_PER_SERIES = 2;
const FEATURED_CACHE_TTL_MS = 5 * 60_000;

/** One discovery GET /markets page; Kalshi max page size is 1000. */
const DISCOVERY_PAGE_LIMIT = 1000;
/** Sequential pages — API has no min-volume filter, so we paginate then rank. */
const DISCOVERY_MAX_PAGES = 10;
const DISCOVERY_POOL_SIZE = 20;
const DISCOVERY_LIMIT_DEFAULT = 10;
const DISCOVERY_CACHE_TTL_MS = 24 * 60 * 60_000;
const DISCOVERY_CACHE_VERSION = 3;
const DISCOVERY_PER_EVENT = 1;
const DISCOVERY_PER_SERIES = 2;

/**
 * Kalshi GET /markets has no server-side volume sort. We probe open markets on
 * known high-volume series, then rank by volume_24h. Series list ranking would
 * require downloading ~12k series and is too slow for a marketing-page cold start.
 */
const SEED_SERIES = [
  "KXBTC15M",
  "KXBTCD",
  "KXETH15M",
  "KXETHD",
  "KXNFLGAME",
  "KXNBAGAME",
  "KXMLBGAME",
  "KXNCAAMBGAME",
  "KXATPMATCH",
  "KXWCGAME",
  "KXWTAMATCH",
  "KXFED",
  "KXPRES",
  "KXGDP",
  "KXCPI",
  "KXUNEMP",
  "KXDJT",
  "KXINX",
  "KXGOLD",
  "KXGOLDH",
];

/** @type {{ at: number; markets: FeaturedKalshiMarket[] } | null} */
let featuredCache = null;
/** @type {{ at: number; v?: number; markets: FeaturedKalshiMarket[] } | null} */
let discoveryCache = null;
/** @type {Promise<FeaturedKalshiMarket[]> | null} */
let discoveryInflight = null;

/**
 * @typedef {{
 *   ticker: string;
 *   eventTicker: string;
 *   seriesTicker: string;
 *   title: string;
 *   subtitle?: string;
 *   status: string;
 *   lastPriceDollars: number | null;
 *   volume24h: number | null;
 *   volume: number | null;
 *   openInterest: number | null;
 *   liquidity?: number | null;
 *   bestBid?: number | null;
 *   bestAsk?: number | null;
 *   imageUrl?: string;
 *   seriesTitle?: string;
 *   category?: string;
 *   featured?: boolean;
 *   eventTitle?: string;
 *   tags?: string[];
 *   raw: Record<string, unknown>;
 *   closeTime?: string;
 * }} FeaturedKalshiMarket
 */

/**
 * Kalshi GET /markets has no documented `featured` query param. Prefer a boolean
 * if the payload ever includes one, otherwise rank by 24h volume.
 *
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {boolean}
 */
export function isKalshiDiscoveryFeaturedFlag(market) {
  if (!market || typeof market !== "object") return false;
  return market.featured === true || market.is_featured === true;
}

/**
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {number}
 */
export function kalshiDiscoveryVolumeScore(market) {
  const vol24 = toNum(market?.volume_24h_fp);
  if (vol24 != null) return vol24;
  return toNum(market?.volume_fp) ?? 0;
}

/**
 * Event title plus market subtitle, so "Over 2.5 1H points" includes the game name.
 *
 * @param {Record<string, unknown>} market
 * @param {Record<string, unknown> | null | undefined} event
 * @returns {string}
 */
export function composeKalshiFeaturedTitle(market, event) {
  const ticker = String(market?.ticker || "").trim().toUpperCase();
  const marketTitle = String(market?.title || market?.yes_sub_title || "").trim();
  const eventTitle = String(event?.title || event?.sub_title || "").trim();
  if (eventTitle && marketTitle) {
    const hay = marketTitle.toLowerCase();
    const needle = eventTitle.toLowerCase().slice(0, 18);
    if (needle && hay.includes(needle)) return marketTitle;
    return `${eventTitle} — ${marketTitle}`;
  }
  return eventTitle || marketTitle || ticker;
}

/**
 * @param {Record<string, unknown> | null | undefined} series
 * @returns {string[]}
 */
export function tagsFromKalshiSeries(series) {
  /** @type {string[]} */
  const tags = [];
  const category = String(series?.category || "").trim();
  if (category) tags.push(category);
  const raw = series?.tags;
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string" && raw.trim().startsWith("[")
      ? (() => {
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })()
      : [];
  for (const item of list) {
    const tag = String(item || "").trim();
    if (tag && !tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
      tags.push(tag);
    }
  }
  return tags.slice(0, 4);
}

/**
 * Keep the pool from collapsing into one game's totals/spreads.
 *
 * @param {Record<string, unknown>[]} markets
 * @param {number} [limit]
 * @returns {Record<string, unknown>[]}
 */
export function diversifyKalshiDiscoveryFeatured(markets, limit = DISCOVERY_POOL_SIZE) {
  const take = Math.max(1, Math.floor(Number(limit) || DISCOVERY_POOL_SIZE));
  const byEvent = new Map();
  const bySeries = new Map();
  /** @type {Record<string, unknown>[]} */
  const out = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    if (!market || typeof market !== "object") continue;
    const event = String(market.event_ticker || "").trim().toUpperCase();
    const series = String(market.series_ticker || "").trim().toUpperCase();
    if (event && (byEvent.get(event) || 0) >= DISCOVERY_PER_EVENT) continue;
    if (series && (bySeries.get(series) || 0) >= DISCOVERY_PER_SERIES) continue;
    out.push(market);
    if (event) byEvent.set(event, (byEvent.get(event) || 0) + 1);
    if (series) bySeries.set(series, (bySeries.get(series) || 0) + 1);
    if (out.length >= take) break;
  }
  return out;
}

/**
 * Rank discovery markets: featured flag first, then highest volume.
 *
 * @param {unknown} markets
 * @param {number} [limit]
 * @returns {Record<string, unknown>[]}
 */
export function rankKalshiMarketsForDiscoveryFeatured(markets, limit = DISCOVERY_POOL_SIZE) {
  const take = Math.max(1, Math.floor(Number(limit) || DISCOVERY_POOL_SIZE));
  const list = Array.isArray(markets) ? markets : [];
  return list
    .filter((row) => row && typeof row === "object" && String(row.ticker || "").trim())
    .map((row) => {
      const market = /** @type {Record<string, unknown>} */ (row);
      return {
        market,
        featured: isKalshiDiscoveryFeaturedFlag(market),
        vol: kalshiDiscoveryVolumeScore(market),
      };
    })
    .filter((row) => row.vol > 0)
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.vol - a.vol;
    })
    .slice(0, take)
    .map((row) => row.market);
}

function toNum(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {string} path
 * @param {Record<string, string | number | undefined | null>} [query]
 */
async function kalshiGet(path, query = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v == null || v === "") continue;
    qs.set(k, String(v));
  }
  const url = `${kalshiLiveUrl(path)}${qs.toString() ? `?${qs}` : ""}`;
  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const message =
      typeof body?.message === "string"
        ? body.message
        : typeof body?.error === "string"
          ? body.error
          : res.statusText || `Kalshi ${path} failed`;
    lastError = new Error(message);
    if ((res.status === 429 || /too many requests/i.test(message)) && attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt));
      continue;
    }
    throw lastError;
  }
  throw lastError || new Error(`Kalshi ${path} failed`);
}

/**
 * @param {string} seriesTicker
 * @param {number} [take]
 * @returns {Promise<Record<string, unknown>[]>}
 */
async function fetchTopOpenMarketsForSeries(seriesTicker, take = FEATURED_PER_SERIES) {
  const body = await kalshiGet("markets", {
    series_ticker: seriesTicker,
    status: "open",
    mve_filter: "exclude",
    limit: 100,
  });
  const markets = Array.isArray(body?.markets) ? body.markets : [];
  if (!markets.length) return [];

  return markets
    .filter((m) => m && typeof m === "object")
    .map((m) => ({
      market: /** @type {Record<string, unknown>} */ (m),
      vol: toNum(m.volume_24h_fp) ?? toNum(m.volume_fp) ?? 0,
    }))
    .sort((a, b) => b.vol - a.vol)
    .slice(0, Math.max(1, take))
    .map((row) => row.market);
}

/**
 * @param {string} eventTicker
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchEventMetadata(eventTicker) {
  if (!eventTicker) return null;
  try {
    const body = await kalshiGet(`events/${encodeURIComponent(eventTicker)}/metadata`);
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

/**
 * @param {Record<string, unknown> | null | undefined} body
 * @param {string} marketTicker
 */
function imageFromEventMetadata(body, marketTicker) {
  if (!body) return "";
  const ticker = String(marketTicker || "").trim().toUpperCase();
  const details = Array.isArray(body.market_details) ? body.market_details : [];
  const match = details.find(
    (d) =>
      String(d?.market_ticker || "")
        .trim()
        .toUpperCase() === ticker,
  );
  return (
    String(match?.image_url || "").trim() ||
    String(body.featured_image_url || "").trim() ||
    String(body.image_url || "").trim() ||
    ""
  );
}

/**
 * @param {string} eventTicker
 * @param {string} marketTicker
 */
async function fetchEventImage(eventTicker, marketTicker) {
  const body = await fetchEventMetadata(eventTicker);
  return imageFromEventMetadata(body, marketTicker);
}

/**
 * @param {Record<string, unknown>} market
 * @param {{
 *   seriesTicker?: string;
 *   imageUrl?: string;
 *   featured?: boolean;
 *   title?: string;
 *   eventTitle?: string;
 *   tags?: string[];
 *   seriesTitle?: string;
 *   category?: string;
 * }} extra
 * @returns {FeaturedKalshiMarket}
 */
function toFeaturedMarket(market, extra = {}) {
  const ticker = String(market.ticker || "").trim().toUpperCase();
  const imageUrl =
    extra.imageUrl ||
    String(market.image_url || market.featured_image_url || "").trim() ||
    undefined;
  const eventTitle = String(extra.eventTitle || "").trim() || undefined;
  const tags = Array.isArray(extra.tags)
    ? extra.tags.map((tag) => String(tag || "").trim()).filter(Boolean).slice(0, 4)
    : [];
  return {
    ticker,
    eventTicker: String(market.event_ticker || "").trim().toUpperCase(),
    seriesTicker: String(
      extra.seriesTicker || market.series_ticker || "",
    )
      .trim()
      .toUpperCase(),
    title:
      String(extra.title || "").trim() ||
      String(market.title || market.yes_sub_title || ticker).trim() ||
      ticker,
    subtitle: String(market.yes_sub_title || "").trim() || undefined,
    status: String(market.status || "").trim() || "open",
    lastPriceDollars: toNum(market.last_price_dollars),
    volume24h: toNum(market.volume_24h_fp),
    volume: toNum(market.volume_fp),
    openInterest: toNum(market.open_interest_fp ?? market.open_interest),
    liquidity: toNum(market.liquidity_dollars ?? market.liquidity),
    bestBid: toNum(market.yes_bid_dollars ?? market.yes_bid),
    bestAsk: toNum(market.yes_ask_dollars ?? market.yes_ask),
    imageUrl,
    featured: extra.featured === true || isKalshiDiscoveryFeaturedFlag(market),
    eventTitle,
    tags,
    seriesTitle: extra.seriesTitle || undefined,
    category: extra.category || undefined,
    closeTime:
      String(market.close_time || market.close_ts || market.expiration_time || "").trim() ||
      undefined,
    raw: market,
  };
}

/**
 * Single-market Kalshi lookup by ticker (War Room globe / deep links).
 *
 * @param {string} ticker
 * @returns {Promise<FeaturedKalshiMarket | null>}
 */
export async function fetchKalshiLiveMarketByTicker(ticker) {
  const id = String(ticker || "").trim().toUpperCase();
  if (!id) return null;
  try {
    const body = await kalshiGet(`markets/${encodeURIComponent(id)}`);
    const raw =
      body?.market && typeof body.market === "object"
        ? /** @type {Record<string, unknown>} */ (body.market)
        : body && typeof body === "object" && String(body.ticker || "").trim()
          ? /** @type {Record<string, unknown>} */ (body)
          : null;
    if (!raw || !String(raw.ticker || "").trim()) return null;
    return toFeaturedMarket(raw, {
      seriesTicker: String(raw.series_ticker || "").trim().toUpperCase(),
    });
  } catch {
    return null;
  }
}

/**
 * @param {FeaturedKalshiMarket[]} pool
 * @param {{ limit: number; excludeTickers?: string[] }} opts
 * @returns {FeaturedKalshiMarket[]}
 */
function pickFromFeaturedPool(pool, opts) {
  const limit = opts.limit;
  const exclude = new Set(
    (Array.isArray(opts.excludeTickers) ? opts.excludeTickers : [])
      .map((t) => String(t || "").trim().toUpperCase())
      .filter(Boolean),
  );
  if (!pool.length) return [];
  const preferred = exclude.size
    ? pool.filter((m) => !exclude.has(String(m.ticker || "").toUpperCase()))
    : pool;
  const source = preferred.length >= Math.min(limit, pool.length) ? preferred : pool;
  return source.slice(0, limit);
}

/**
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
async function getFeaturedPool() {
  if (featuredCache && Date.now() - featuredCache.at < FEATURED_CACHE_TTL_MS) {
    return featuredCache.markets;
  }

  const marketHits = await Promise.all(
    SEED_SERIES.map(async (seriesTicker) => {
      try {
        const markets = await fetchTopOpenMarketsForSeries(seriesTicker, FEATURED_PER_SERIES);
        return markets.map((market) => ({ seriesTicker, market }));
      } catch {
        return [];
      }
    }),
  );

  /** @type {Map<string, { seriesTicker: string; market: Record<string, unknown>; vol: number }>} */
  const byTicker = new Map();
  for (const hit of marketHits.flat()) {
    if (!hit?.market) continue;
    const ticker = String(hit.market.ticker || "").trim().toUpperCase();
    if (!ticker) continue;
    const vol =
      toNum(hit.market.volume_24h_fp) ?? toNum(hit.market.volume_fp) ?? 0;
    const prev = byTicker.get(ticker);
    if (!prev || vol > prev.vol) {
      byTicker.set(ticker, { seriesTicker: hit.seriesTicker, market: hit.market, vol });
    }
  }

  const scored = [...byTicker.values()]
    .sort((a, b) => b.vol - a.vol)
    .slice(0, FEATURED_POOL_SIZE);

  const withImages = await Promise.all(
    scored.map(async ({ seriesTicker, market }) => {
      const ticker = String(market.ticker || "").trim().toUpperCase();
      const eventTicker = String(market.event_ticker || "").trim().toUpperCase();
      const imageUrl = await fetchEventImage(eventTicker, ticker);
      return toFeaturedMarket(market, { seriesTicker, imageUrl });
    }),
  );

  featuredCache = { at: Date.now(), markets: withImages };
  return withImages;
}

/**
 * Highest-volume live Kalshi markets for hub demo initial state.
 * Cached in-process (~5 min) as a larger pool so refresh can rotate results.
 *
 * @param {{
 *   limit?: number;
 *   excludeTickers?: string[];
 * }} [opts]
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
export async function fetchKalshiLiveFeaturedMarkets(opts = {}) {
  // War Room asks for denser desks; hub demos stay small.
  const requested = Math.floor(Number(opts.limit) || FEATURED_LIMIT_DEFAULT);
  const limit = Math.max(1, Math.min(48, Number.isFinite(requested) ? requested : FEATURED_LIMIT_DEFAULT));
  const pool = await getFeaturedPool();
  return pickFromFeaturedPool(pool, { limit, excludeTickers: opts.excludeTickers });
}

/**
 * Volume-ranked open markets for one or more Kalshi series categories
 * (GET /series?category=… then GET /markets?series_ticker=…).
 *
 * @param {{
 *   categories: string[];
 *   limit?: number;
 * }} opts
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
export async function fetchKalshiLiveMarketsBySeriesCategories(opts) {
  const categories = [
    ...new Set(
      (Array.isArray(opts?.categories) ? opts.categories : [])
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  ];
  const limit = Math.max(1, Math.min(120, Math.floor(Number(opts?.limit) || 80)));
  if (!categories.length) return [];

  /** @type {Map<string, { ticker: string; vol: number; category: string; title: string }>} */
  const seriesByTicker = new Map();
  await Promise.all(
    categories.map(async (category) => {
      try {
        const body = await kalshiGet("series", {
          category,
          include_volume: "true",
          include_product_metadata: "false",
        });
        const rows = Array.isArray(body?.series) ? body.series : [];
        for (const row of rows) {
          if (!row || typeof row !== "object") continue;
          const ticker = String(row.ticker || "").trim().toUpperCase();
          if (!ticker) continue;
          const vol =
            toNum(row.volume_fp) ??
            toNum(row.volume_24h) ??
            toNum(row.volume) ??
            toNum(row.total_volume) ??
            0;
          const prev = seriesByTicker.get(ticker);
          if (prev && prev.vol >= vol) continue;
          seriesByTicker.set(ticker, {
            ticker,
            vol,
            category: String(row.category || category).trim() || category,
            title: String(row.title || ticker).trim() || ticker,
          });
        }
      } catch {
        /* try remaining categories */
      }
    }),
  );

  const rankedSeries = [...seriesByTicker.values()].sort((a, b) => b.vol - a.vol).slice(0, 28);
  if (!rankedSeries.length) return [];

  /** @type {FeaturedKalshiMarket[]} */
  const out = [];
  const seenMarkets = new Set();

  await Promise.all(
    rankedSeries.map(async (series) => {
      try {
        const markets = await fetchTopOpenMarketsForSeries(series.ticker, 3);
        for (const market of markets) {
          const ticker = String(market.ticker || "").trim().toUpperCase();
          if (!ticker || seenMarkets.has(ticker)) continue;
          seenMarkets.add(ticker);
          out.push(
            toFeaturedMarket(market, {
              seriesTicker: series.ticker,
              seriesTitle: series.title,
              category: series.category,
              tags: [series.category, series.ticker].filter(Boolean),
              title: String(market.title || market.yes_sub_title || ticker).trim() || ticker,
            }),
          );
        }
      } catch {
        /* skip series */
      }
    }),
  );

  return out
    .sort((a, b) => (Number(b.volume24h) || 0) - (Number(a.volume24h) || 0))
    .slice(0, limit);
}

/** War Room “all tradable” desk — denser than featured, capped for globe/rail. */
const TRADABLE_LIMIT_DEFAULT = 220;
const TRADABLE_LIMIT_MAX = 300;
const TRADABLE_SERIES_CAP = 80;
const TRADABLE_MARKETS_PER_SERIES = 200;
const TRADABLE_SERIES_CONCURRENCY = 10;
const TRADABLE_CACHE_TTL_MS = 5 * 60_000;
const TRADABLE_CACHE_VERSION = 1;

/** @type {{ at: number; v: number; markets: FeaturedKalshiMarket[] } | null} */
let tradableCache = null;
/** @type {Promise<FeaturedKalshiMarket[]> | null} */
let tradableInflight = null;

const TRADABLE_MEMO_KEY = "kalshi-tradable-pool-v1";

function readTradableDurable() {
  try {
    const hit = readDurableMemo(TRADABLE_MEMO_KEY, TRADABLE_CACHE_TTL_MS * 6);
    if (hit?.v === TRADABLE_CACHE_VERSION && Array.isArray(hit.markets) && hit.markets.length) {
      return hit;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function writeTradableDurable(markets) {
  if (!markets?.length) return;
  try {
    writeDurableMemo(TRADABLE_MEMO_KEY, {
      at: Date.now(),
      v: TRADABLE_CACHE_VERSION,
      markets,
    });
  } catch {
    /* ignore */
  }
}

/**
 * Volume-ranked open Kalshi markets for War Room “all tradable”.
 * GET /series?include_volume=true (volume_fp) → top series → open markets,
 * then rank by market 24h volume. Cached in-process (~5 min) with
 * stale-while-revalidate so cold pagination does not block every snapshot.
 *
 * @param {{ limit?: number }} [opts]
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
export async function fetchKalshiLiveTradableMarkets(opts = {}) {
  const limit = Math.max(
    1,
    Math.min(TRADABLE_LIMIT_MAX, Math.floor(Number(opts.limit) || TRADABLE_LIMIT_DEFAULT)),
  );
  // wait:false → return cached/partial immediately (progressive mid-tiers); still kicks a fill.
  const pool = await getTradablePool({ wait: opts.wait !== false });
  return pool.slice(0, limit);
}

/**
 * @param {{ wait?: boolean }} [opts]
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
async function getTradablePool(opts = {}) {
  const wait = opts.wait !== false;
  const now = Date.now();
  if (
    tradableCache &&
    tradableCache.v === TRADABLE_CACHE_VERSION &&
    now - tradableCache.at < TRADABLE_CACHE_TTL_MS
  ) {
    return tradableCache.markets;
  }
  if (!tradableCache?.markets?.length) {
    const durable = readTradableDurable();
    if (durable?.markets?.length) {
      tradableCache = durable;
      if (now - durable.at < TRADABLE_CACHE_TTL_MS) return durable.markets;
    }
  }
  if (tradableInflight) {
    if (tradableCache?.markets?.length) return tradableCache.markets;
    if (!wait) return [];
    return tradableInflight;
  }
  const previous = tradableCache?.markets?.length ? tradableCache.markets : null;
  tradableInflight = loadTradablePool()
    .then((markets) => {
      if (markets.length) {
        tradableCache = { at: Date.now(), v: TRADABLE_CACHE_VERSION, markets };
        writeTradableDurable(markets);
      }
      return markets.length ? markets : previous || [];
    })
    .catch((err) => {
      if (previous?.length) return previous;
      throw err;
    })
    .finally(() => {
      tradableInflight = null;
    });
  if (previous?.length) return previous;
  if (!wait) return [];
  return tradableInflight;
}

/**
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
async function loadTradablePool() {
  const body = await kalshiGet("series", {
    include_volume: "true",
    include_product_metadata: "false",
  });
  const seriesRows = Array.isArray(body?.series) ? body.series : [];
  /** @type {Array<{ ticker: string; vol: number; category: string; title: string }>} */
  const rankedSeries = [];
  for (const row of seriesRows) {
    if (!row || typeof row !== "object") continue;
    const ticker = String(row.ticker || "").trim().toUpperCase();
    if (!ticker) continue;
    const vol =
      toNum(row.volume_fp) ??
      toNum(row.volume_24h) ??
      toNum(row.volume) ??
      toNum(row.total_volume) ??
      0;
    if (!(vol > 0)) continue;
    rankedSeries.push({
      ticker,
      vol,
      category: String(row.category || "").trim(),
      title: String(row.title || ticker).trim() || ticker,
    });
  }
  rankedSeries.sort((a, b) => b.vol - a.vol);
  const topSeries = rankedSeries.slice(0, TRADABLE_SERIES_CAP);
  if (!topSeries.length) return [];

  /** @type {FeaturedKalshiMarket[]} */
  const out = [];
  const seen = new Set();

  for (let i = 0; i < topSeries.length; i += TRADABLE_SERIES_CONCURRENCY) {
    const chunk = topSeries.slice(i, i + TRADABLE_SERIES_CONCURRENCY);
    await Promise.all(
      chunk.map(async (series) => {
        try {
          const marketsBody = await kalshiGet("markets", {
            series_ticker: series.ticker,
            status: "open",
            mve_filter: "exclude",
            limit: TRADABLE_MARKETS_PER_SERIES,
          });
          const markets = Array.isArray(marketsBody?.markets) ? marketsBody.markets : [];
          for (const market of markets) {
            if (!market || typeof market !== "object") continue;
            const ticker = String(market.ticker || "").trim().toUpperCase();
            if (!ticker || seen.has(ticker)) continue;
            const vol = toNum(market.volume_24h_fp) ?? toNum(market.volume_fp) ?? 0;
            if (!(vol > 0)) continue;
            seen.add(ticker);
            out.push(
              toFeaturedMarket(market, {
                seriesTicker: series.ticker,
                seriesTitle: series.title,
                category: series.category || undefined,
                tags: [series.category, series.ticker].filter(Boolean),
                title:
                  String(market.title || market.yes_sub_title || ticker).trim() || ticker,
              }),
            );
          }
        } catch {
          /* skip series */
        }
      }),
    );
    if (out.length) {
      // Publish mid-pull so progressive tiers / polls can paint before all series finish.
      tradableCache = {
        at: Date.now(),
        v: TRADABLE_CACHE_VERSION,
        markets: out.slice().sort((a, b) => (Number(b.volume24h) || 0) - (Number(a.volume24h) || 0)),
      };
    }
  }

  return out.sort((a, b) => (Number(b.volume24h) || 0) - (Number(a.volume24h) || 0));
}

/**
 * @returns {Promise<Record<string, unknown>[]>}
 */
async function fetchAllOpenDiscoveryMarkets() {
  /** @type {Record<string, unknown>[]} */
  const all = [];
  let cursor = "";
  for (let page = 0; page < DISCOVERY_MAX_PAGES; page += 1) {
    const body = await kalshiGet("markets", {
      status: "open",
      mve_filter: "exclude",
      limit: DISCOVERY_PAGE_LIMIT,
      cursor: cursor || undefined,
    });
    const batch = Array.isArray(body?.markets) ? body.markets : [];
    for (const row of batch) {
      if (row && typeof row === "object") all.push(row);
    }
    cursor = String(body?.cursor || "").trim();
    if (!cursor || batch.length === 0) break;
  }
  return all;
}

/**
 * @param {string} eventTicker
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchEvent(eventTicker) {
  if (!eventTicker) return null;
  try {
    const body = await kalshiGet(`events/${encodeURIComponent(eventTicker)}`);
    const event = body?.event;
    return event && typeof event === "object" ? event : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} seriesTicker
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchSeries(seriesTicker) {
  if (!seriesTicker) return null;
  try {
    const body = await kalshiGet(`series/${encodeURIComponent(seriesTicker)}`);
    const series = body?.series;
    return series && typeof series === "object" ? series : null;
  } catch {
    return null;
  }
}

/**
 * Fill missing eventTitle / imageUrl / composed title from GET /events + /metadata.
 * Used by DualVenue explore so tradable/series paths (no event join) still show
 * matchups like "Minnesota vs Indiana" and real event art instead of "NBA Game" + logo.
 *
 * @param {FeaturedKalshiMarket[]} markets
 * @param {{ concurrency?: number }} [opts]
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
export async function enrichKalshiFeaturedWithEventMetadata(markets, opts = {}) {
  const list = Array.isArray(markets) ? markets.filter((row) => row && typeof row === "object") : [];
  if (!list.length) return [];

  const eventTickers = [
    ...new Set(
      list
        .filter((row) => !String(row.eventTitle || "").trim() || !String(row.imageUrl || "").trim())
        .map((row) =>
          String(row.eventTicker || row.raw?.event_ticker || "")
            .trim()
            .toUpperCase(),
        )
        .filter(Boolean),
    ),
  ];
  if (!eventTickers.length) return list;

  const concurrency = Math.max(1, Math.min(12, Math.floor(Number(opts.concurrency) || 8)));
  /** @type {Map<string, Record<string, unknown> | null>} */
  const eventByTicker = new Map();
  /** @type {Map<string, Record<string, unknown> | null>} */
  const metadataByEvent = new Map();

  for (let i = 0; i < eventTickers.length; i += concurrency) {
    const chunk = eventTickers.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async (eventTicker) => {
        const [event, metadata] = await Promise.all([
          fetchEvent(eventTicker),
          fetchEventMetadata(eventTicker),
        ]);
        eventByTicker.set(eventTicker, event);
        metadataByEvent.set(eventTicker, metadata);
      }),
    );
  }

  return list.map((row) => {
    const ticker = String(row.ticker || "").trim().toUpperCase();
    const eventTicker = String(row.eventTicker || row.raw?.event_ticker || "")
      .trim()
      .toUpperCase();
    const event = eventByTicker.get(eventTicker) || null;
    const eventTitle = String(event?.title || event?.sub_title || "").trim();
    const imageUrl =
      String(row.imageUrl || "").trim() ||
      imageFromEventMetadata(metadataByEvent.get(eventTicker), ticker) ||
      "";
    const marketLike =
      row.raw && typeof row.raw === "object"
        ? row.raw
        : {
            ticker,
            title: row.title,
            yes_sub_title: row.subtitle,
          };
    const composed = event ? composeKalshiFeaturedTitle(marketLike, event) : "";
    const titleIsOutcomeOnly =
      String(row.title || "").trim() &&
      String(row.subtitle || "").trim() &&
      String(row.title || "").trim().toLowerCase() === String(row.subtitle || "").trim().toLowerCase();
    const nextTitle =
      (composed && (titleIsOutcomeOnly || !String(row.eventTitle || "").trim()) ? composed : "") ||
      String(row.title || "").trim();

    if (!eventTitle && !imageUrl) return row;

    return {
      ...row,
      eventTitle: String(row.eventTitle || "").trim() || eventTitle || undefined,
      title: nextTitle || row.title,
      imageUrl: imageUrl || row.imageUrl || undefined,
      seriesTicker:
        String(row.seriesTicker || event?.series_ticker || "")
          .trim()
          .toUpperCase() || row.seriesTicker,
    };
  });
}

/**
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
async function loadDiscoveryFeaturedPool() {
  const openMarkets = await fetchAllOpenDiscoveryMarkets();
  const ranked = rankKalshiMarketsForDiscoveryFeatured(openMarkets, 200);
  const picked = diversifyKalshiDiscoveryFeatured(ranked, DISCOVERY_POOL_SIZE);

  const eventTickers = [
    ...new Set(
      picked
        .map((market) => String(market.event_ticker || "").trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  /** @type {Map<string, Record<string, unknown> | null>} */
  const eventByTicker = new Map();
  /** @type {Map<string, Record<string, unknown> | null>} */
  const metadataByEvent = new Map();
  await Promise.all(
    eventTickers.map(async (eventTicker) => {
      const [event, metadata] = await Promise.all([
        fetchEvent(eventTicker),
        fetchEventMetadata(eventTicker),
      ]);
      eventByTicker.set(eventTicker, event);
      metadataByEvent.set(eventTicker, metadata);
    }),
  );

  const seriesTickers = [
    ...new Set(
      picked
        .map((market) => {
          const eventTicker = String(market.event_ticker || "").trim().toUpperCase();
          const event = eventByTicker.get(eventTicker);
          return String(
            market.series_ticker || event?.series_ticker || "",
          )
            .trim()
            .toUpperCase();
        })
        .filter(Boolean),
    ),
  ];
  /** @type {Map<string, Record<string, unknown> | null>} */
  const seriesByTicker = new Map();
  await Promise.all(
    seriesTickers.map(async (seriesTicker) => {
      seriesByTicker.set(seriesTicker, await fetchSeries(seriesTicker));
    }),
  );

  const markets = picked.map((market) => {
    const ticker = String(market.ticker || "").trim().toUpperCase();
    const eventTicker = String(market.event_ticker || "").trim().toUpperCase();
    const event = eventByTicker.get(eventTicker);
    const seriesTicker = String(
      market.series_ticker || event?.series_ticker || "",
    )
      .trim()
      .toUpperCase();
    const series = seriesByTicker.get(seriesTicker);
    const eventTitle = String(event?.title || event?.sub_title || "").trim();
    return toFeaturedMarket(market, {
      featured: isKalshiDiscoveryFeaturedFlag(market),
      seriesTicker,
      seriesTitle: String(series?.title || "").trim() || undefined,
      category: String(series?.category || "").trim() || undefined,
      eventTitle: eventTitle || undefined,
      title: composeKalshiFeaturedTitle(market, event),
      tags: tagsFromKalshiSeries(series),
      imageUrl: imageFromEventMetadata(metadataByEvent.get(eventTicker), ticker) || undefined,
    });
  });
  if (markets.length) {
    discoveryCache = { at: Date.now(), v: DISCOVERY_CACHE_VERSION, markets };
  }
  return markets;
}

/**
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
async function getDiscoveryFeaturedPool() {
  if (
    discoveryCache &&
    discoveryCache.v === DISCOVERY_CACHE_VERSION &&
    Date.now() - discoveryCache.at < DISCOVERY_CACHE_TTL_MS
  ) {
    return discoveryCache.markets;
  }
  if (discoveryInflight) return discoveryInflight;
  discoveryInflight = loadDiscoveryFeaturedPool().finally(() => {
    discoveryInflight = null;
  });
  return discoveryInflight;
}

/**
 * Compare-landing featured Kalshi markets: one discovery GET /markets per 24h,
 * ranked by featured flag (if present) then volume. Cached in-process.
 *
 * @param {{
 *   limit?: number;
 *   excludeTickers?: string[];
 * }} [opts]
 * @returns {Promise<FeaturedKalshiMarket[]>}
 */
export async function fetchKalshiLiveDiscoveryFeaturedMarkets(opts = {}) {
  const limit = Math.max(
    1,
    Math.min(20, Math.floor(Number(opts.limit) || DISCOVERY_LIMIT_DEFAULT)),
  );
  const pool = await getDiscoveryFeaturedPool();
  return pickFromFeaturedPool(pool, { limit, excludeTickers: opts.excludeTickers });
}
