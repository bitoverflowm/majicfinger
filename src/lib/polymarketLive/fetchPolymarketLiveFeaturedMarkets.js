import {
  parseOutcomeList,
  parseTokenIdList,
} from "@/lib/polymarketLive/orderbooksCompose";

const FEATURED_LIMIT_DEFAULT = 8;
const FEATURED_POOL_SIZE = 32;
const FEATURED_CACHE_TTL_MS = 5 * 60_000;
/** Drop markets already pinned near 0¢ / 100¢ — they are poor charting examples. */
const CHARTABLE_PRICE_MIN = 0.05;
const CHARTABLE_PRICE_MAX = 0.95;

function polymarketApiBase(envVar, fallback) {
  const v = process.env[envVar];
  if (typeof v !== "string" || !v.trim()) return fallback;
  return v.trim().replace(/\/$/, "");
}

const GAMMA_BASE = polymarketApiBase(
  "POLYMARKET_GAMMA_API_URL",
  "https://gamma-api.polymarket.com",
);

/** @type {{ at: number; markets: FeaturedPolymarketMarket[] } | null} */
let featuredCache = null;

/**
 * @typedef {{
 *   tokenId: string;
 *   outcome: string;
 *   lastPrice: number | null;
 * }} FeaturedPolymarketOutcome
 */

/**
 * @typedef {{
 *   id: string;
 *   slug: string;
 *   conditionId: string;
 *   title: string;
 *   volume24h: number | null;
 *   volume?: number | null;
 *   liquidity?: number | null;
 *   bestBid?: number | null;
 *   bestAsk?: number | null;
 *   featured: boolean;
 *   imageUrl?: string;
 *   tags?: string[];
 *   eventTitle?: string;
 *   endDate?: string;
 *   outcomes: FeaturedPolymarketOutcome[];
 * }} FeaturedPolymarketMarket
 */

function toNum(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * Normalize a Gamma outcome price to 0–1 dollars.
 * @param {unknown} price
 * @returns {number | null}
 */
export function featuredOutcomePriceDollars(price) {
  const n = toNum(price);
  if (n == null) return null;
  if (n > 1 && n <= 100) return n / 100;
  return n;
}

/**
 * True when at least one outcome sits away from 0¢ / 100¢ so the path can still move.
 * @param {{ outcomes?: Array<{ lastPrice?: number | null }> } | null | undefined} market
 */
export function isPolymarketFeaturedMarketChartable(market) {
  const prices = (market?.outcomes || [])
    .map((row) => featuredOutcomePriceDollars(row?.lastPrice))
    .filter((price) => price != null);
  if (!prices.length) return false;
  return prices.some(
    (price) => price >= CHARTABLE_PRICE_MIN && price <= CHARTABLE_PRICE_MAX,
  );
}

function parsePriceList(value) {
  if (Array.isArray(value)) return value.map((v) => toNum(v));
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map((v) => toNum(v));
    } catch {
      /* csv */
    }
    return value.split(",").map((part) => toNum(part.trim()));
  }
  return [];
}

/**
 * @param {string} path
 * @param {Record<string, string | number | boolean | undefined | null>} [query]
 */
async function gammaGet(path, query = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v == null || v === "") continue;
    qs.set(k, String(v));
  }
  const url = `${GAMMA_BASE}${path}${qs.toString() ? `?${qs}` : ""}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof body?.message === "string"
        ? body.message
        : typeof body?.error === "string"
          ? body.error
          : res.statusText || `Polymarket ${path} failed`,
    );
  }
  return body;
}

function firstImageUrl(...sources) {
  for (const source of sources) {
    if (!source || typeof source !== "object") continue;
    const row = /** @type {Record<string, unknown>} */ (source);
    const url = String(
      row.image || row.icon || row.featuredImage || row.imageUrl || "",
    ).trim();
    if (url) return url;
  }
  return "";
}

function tagLabelsFrom(source) {
  if (!source || typeof source !== "object") return [];
  const raw = /** @type {Record<string, unknown>} */ (source).tags;
  if (!Array.isArray(raw)) return [];
  /** @type {string[]} */
  const labels = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      labels.push(item.trim());
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const row = /** @type {Record<string, unknown>} */ (item);
    const label = String(row.label || row.slug || row.name || "").trim();
    if (label) labels.push(label);
  }
  return labels.slice(0, 4);
}

/**
 * @param {unknown} raw
 * @param {{ featured?: boolean; imageUrl?: string; tags?: string[]; eventTitle?: string }} [extra]
 * @returns {FeaturedPolymarketMarket | null}
 */
export function normalizePolymarketFeaturedMarket(raw, extra = {}) {
  if (!raw || typeof raw !== "object") return null;
  const market = /** @type {Record<string, unknown>} */ (raw);
  const tokenIds = parseTokenIdList(
    market.clobTokenIds || market.clob_token_ids || market.tokenIds,
  );
  const outcomes = parseOutcomeList(market.outcomes || market.outcome);
  const prices = parsePriceList(market.outcomePrices || market.outcome_prices);
  if (tokenIds.length < 2) return null;

  const paired = tokenIds.slice(0, Math.max(2, outcomes.length || 2)).map((tokenId, index) => ({
    tokenId,
    outcome: outcomes[index] || (index === 0 ? "Yes" : index === 1 ? "No" : `Outcome ${index + 1}`),
    lastPrice: prices[index] ?? null,
  }));
  if (paired.length < 2) return null;

  const id = String(market.id || market.conditionId || market.condition_id || "").trim();
  const conditionId = String(market.conditionId || market.condition_id || id).trim();
  const slug = String(market.slug || "").trim();
  const title =
    String(market.question || market.title || market.groupItemTitle || slug || id).trim() ||
    slug ||
    id;
  if (!title || (!id && !conditionId && !slug)) return null;

  return {
    id: id || conditionId || slug,
    slug,
    conditionId: conditionId || id,
    title,
    volume24h: toNum(market.volume24hr ?? market.volume24hrClob ?? market.volume_24hr),
    volume: toNum(market.volumeNum ?? market.volume),
    liquidity: toNum(market.liquidityNum ?? market.liquidity),
    bestBid: toNum(market.bestBid ?? market.best_bid),
    bestAsk: toNum(market.bestAsk ?? market.best_ask),
    featured: extra.featured === true || market.featured === true,
    imageUrl: extra.imageUrl || firstImageUrl(market) || undefined,
    tags: extra.tags?.length ? extra.tags : tagLabelsFrom(market),
    eventTitle: extra.eventTitle || undefined,
    endDate:
      String(market.endDate || market.endDateIso || market.endTime || "").trim() || undefined,
    outcomes: paired,
  };
}

/**
 * @param {unknown} payload
 * @param {{ featured?: boolean }} [extra]
 * @returns {FeaturedPolymarketMarket[]}
 */
function marketsFromPayload(payload, extra = {}) {
  const list = Array.isArray(payload) ? payload : [];
  /** @type {FeaturedPolymarketMarket[]} */
  const out = [];
  for (const raw of list) {
    const market = normalizePolymarketFeaturedMarket(raw, extra);
    if (market) out.push(market);
  }
  return out;
}

/**
 * @param {unknown} payload
 * @returns {FeaturedPolymarketMarket[]}
 */
function marketsFromEventsPayload(payload) {
  const events = Array.isArray(payload) ? payload : [];
  /** @type {FeaturedPolymarketMarket[]} */
  const out = [];
  for (const event of events) {
    if (!event || typeof event !== "object") continue;
    const nested = Array.isArray(event.markets) ? event.markets : [];
    const featured = event.featured === true;
    const eventTags = tagLabelsFrom(event);
    const eventImage = firstImageUrl(event);
    const eventTitle = String(event.title || event.ticker || "").trim() || undefined;
    for (const raw of nested) {
      const market = normalizePolymarketFeaturedMarket(raw, {
        featured,
        imageUrl: firstImageUrl(raw) || eventImage || undefined,
        tags: tagLabelsFrom(raw).length ? tagLabelsFrom(raw) : eventTags,
        eventTitle,
      });
      if (market) out.push(market);
    }
  }
  return out;
}

function marketKey(market) {
  return String(market.conditionId || market.id || market.slug).trim();
}

/**
 * @returns {Promise<FeaturedPolymarketMarket[]>}
 */
async function getFeaturedPool() {
  if (featuredCache && Date.now() - featuredCache.at < FEATURED_CACHE_TTL_MS) {
    return featuredCache.markets;
  }

  const [volumeResult, featuredResult] = await Promise.allSettled([
    gammaGet("/markets", {
      closed: false,
      order: "volume24hr",
      ascending: false,
      limit: 48,
    }),
    gammaGet("/events", {
      closed: false,
      featured: true,
      order: "volume",
      ascending: false,
      limit: 24,
    }),
  ]);

  /** @type {Map<string, FeaturedPolymarketMarket>} */
  const byKey = new Map();
  const ingest = (markets) => {
    for (const market of markets) {
      const key = marketKey(market);
      if (!key) continue;
      const prev = byKey.get(key);
      if (!prev || (market.volume24h || 0) > (prev.volume24h || 0)) {
        byKey.set(key, {
          ...market,
          featured: Boolean(prev?.featured || market.featured),
          imageUrl: market.imageUrl || prev?.imageUrl,
          tags: market.tags?.length ? market.tags : prev?.tags || [],
          eventTitle: market.eventTitle || prev?.eventTitle,
        });
      } else if (prev) {
        byKey.set(key, {
          ...prev,
          featured: Boolean(prev.featured || market.featured),
          imageUrl: prev.imageUrl || market.imageUrl,
          tags: prev.tags?.length ? prev.tags : market.tags || [],
          eventTitle: prev.eventTitle || market.eventTitle,
        });
      }
    }
  };

  if (volumeResult.status === "fulfilled") {
    ingest(marketsFromPayload(volumeResult.value));
  }
  if (featuredResult.status === "fulfilled") {
    ingest(marketsFromEventsPayload(featuredResult.value));
  }

  const ranked = [...byKey.values()]
    .filter((market) => market.outcomes.length >= 2)
    .filter(isPolymarketFeaturedMarketChartable)
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return (b.volume24h || 0) - (a.volume24h || 0);
    })
    .slice(0, FEATURED_POOL_SIZE);

  if (!ranked.length) {
    const errParts = [];
    if (volumeResult.status === "rejected") {
      errParts.push(
        volumeResult.reason instanceof Error
          ? volumeResult.reason.message
          : "volume markets failed",
      );
    }
    if (featuredResult.status === "rejected") {
      errParts.push(
        featuredResult.reason instanceof Error
          ? featuredResult.reason.message
          : "featured events failed",
      );
    }
    throw new Error(
      errParts.join("; ") || "No high-volume Polymarket markets available right now.",
    );
  }

  featuredCache = { at: Date.now(), markets: ranked };
  return ranked;
}

/**
 * Highest-volume / featured live Polymarket markets for hub hero charts.
 *
 * @param {{ limit?: number; excludeIds?: string[] }} [opts]
 * @returns {Promise<FeaturedPolymarketMarket[]>}
 */
export async function fetchPolymarketLiveFeaturedMarkets(opts = {}) {
  const limit = Math.max(
    1,
    Math.min(24, Math.floor(Number(opts.limit) || FEATURED_LIMIT_DEFAULT)),
  );
  const exclude = new Set(
    (Array.isArray(opts.excludeIds) ? opts.excludeIds : [])
      .map((id) => String(id || "").trim())
      .filter(Boolean),
  );

  const pool = await getFeaturedPool();
  if (!pool.length) return [];

  const preferred = exclude.size
    ? pool.filter((m) => !exclude.has(marketKey(m)))
    : pool;
  const source = preferred.length >= Math.min(limit, pool.length) ? preferred : pool;
  return source.slice(0, limit);
}

/**
 * Volume-ranked open markets for a Polymarket tag (War Room category chips).
 *
 * Gamma's `/markets?tag_slug=` ignores the tag (returns global volume).
 * `/events?tag_slug=` filters correctly — flatten nested markets from those events.
 *
 * @param {string} tagSlug
 * @param {{ limit?: number }} [opts]
 * @returns {Promise<FeaturedPolymarketMarket[]>}
 */
export async function fetchPolymarketMarketsByTagSlug(tagSlug, opts = {}) {
  const slug = String(tagSlug || "").trim().toLowerCase();
  if (!slug) return [];
  const want = Math.max(1, Math.min(300, Math.floor(Number(opts.limit) || 64)));
  // Events can nest many markets (daily temp buckets); pull enough events then cap markets.
  const eventLimit = Math.min(100, Math.max(24, Math.ceil(want / 2)));
  const payload = await gammaGet("/events", {
    closed: false,
    tag_slug: slug,
    order: "volume24hr",
    ascending: false,
    limit: eventLimit,
  });
  const seen = new Set();
  return marketsFromEventsPayload(payload)
    .filter((market) => {
      if (market.outcomes.length < 2) return false;
      const key = marketKey(market);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0))
    .slice(0, want);
}

/** Gamma list queries mirroring Holder Explore feeds. */
const EXPLORE_FEED_QUERIES = {
  tradable: { closed: false, order: "volume24hr", ascending: false },
  new: { closed: false, order: "createdAt", ascending: false },
  closed: { closed: true, order: "closedTime", ascending: false },
  volume: { closed: false, order: "volume24hr", ascending: false },
  liquidity: { closed: false, order: "liquidityNum", ascending: false },
  competitive: { closed: false, order: "volume24hr", ascending: false },
  trending: { closed: false, order: "volume24hr", ascending: false },
};

/**
 * Markets for a Holder Explore feed chip (War Room globe tags).
 *
 * @param {string} feedId
 * @param {{ limit?: number }} [opts]
 * @returns {Promise<FeaturedPolymarketMarket[]>}
 */
export async function fetchPolymarketMarketsByExploreFeed(feedId, opts = {}) {
  const id = String(feedId || "").trim().toLowerCase();
  const query = EXPLORE_FEED_QUERIES[id];
  if (!query) return [];
  const want = Math.max(1, Math.min(300, Math.floor(Number(opts.limit) || 64)));
  const pageSize = 100;
  const pages = Math.max(1, Math.ceil(want / pageSize));
  const payloads = await Promise.all(
    Array.from({ length: pages }, (_, index) =>
      gammaGet("/markets", {
        ...query,
        limit: pageSize,
        offset: index * pageSize,
      }).catch(() => []),
    ),
  );
  const seen = new Set();
  let markets = payloads
    .flatMap((payload) => marketsFromPayload(payload))
    .filter((market) => {
      if (market.outcomes.length < 2) return false;
      const key = String(market.conditionId || market.id || "").trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, want);
  if (id === "competitive") {
    markets = markets
      .map((market) => {
        const yes =
          market.outcomes.find((o) => String(o.outcome).toLowerCase() === "yes") || market.outcomes[0];
        const price = featuredOutcomePriceDollars(yes?.lastPrice);
        if (price == null || price < 0.2 || price > 0.8) return null;
        return { market, distance: Math.abs(price - 0.5) };
      })
      .filter(Boolean)
      .sort((a, b) => a.distance - b.distance || (b.market.volume24h || 0) - (a.market.volume24h || 0))
      .map((entry) => entry.market);
  }
  if (id === "trending") {
    markets = markets
      .filter((market) => (market.volume24h || 0) >= 5_000)
      .sort((a, b) => (b.volume24h || 0) - (a.volume24h || 0));
  }
  return markets;
}

/**
 * Single-market Gamma lookup by condition id (War Room globe / deep links).
 * The featured pool is capped and does not contain every tradable marker.
 *
 * @param {string} conditionId
 * @returns {Promise<FeaturedPolymarketMarket | null>}
 */
export async function fetchPolymarketMarketByConditionId(conditionId) {
  const id = String(conditionId || "").trim();
  if (!id) return null;
  const needle = id.toLowerCase();
  const pick = (payload) => {
    const markets = marketsFromPayload(payload);
    return (
      markets.find((market) => String(market.conditionId || "").toLowerCase() === needle) ||
      markets[0] ||
      null
    );
  };
  try {
    const open = await gammaGet("/markets", { condition_ids: id, limit: 5, closed: false });
    const hit = pick(open);
    if (hit) return hit;
  } catch {
    /* try closed */
  }
  try {
    const closed = await gammaGet("/markets", { condition_ids: id, limit: 5, closed: true });
    return pick(closed);
  } catch {
    return null;
  }
}
