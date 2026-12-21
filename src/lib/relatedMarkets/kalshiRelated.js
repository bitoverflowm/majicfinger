import { fetchKalshiLiveEvent } from "@/lib/kalshiLive/fetchKalshiLiveEvent";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import { dedupeEventTickers, dedupeRelatedMarkets } from "@/lib/relatedMarkets/dedupe";
import { kalshiRelatedLabel } from "@/lib/relatedMarkets/labels";
import { venueFetchJson } from "@/lib/relatedMarkets/venueFetch";
import {
  LYCHEE_DEFAULT_KALSHI_ICON,
  resolveKalshiMarketIconUrl,
} from "@/lib/markets/marketOutcomeIcons";

/** Normalize Kalshi price fields (dollars 0–1 or cents 0–100) to a 0–1 fraction. */
function asPrice01(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n < 0 || n > 1) return null;
  return n;
}

function kalshiYesPrice(market) {
  return (
    asPrice01(market?.last_price_dollars) ??
    asPrice01(market?.lastPriceDollars) ??
    asPrice01(market?.last_price) ??
    asPrice01(market?.lastPrice) ??
    asPrice01(market?.yes_bid_dollars) ??
    asPrice01(market?.yes_bid) ??
    asPrice01(market?.yesBid) ??
    null
  );
}

function kalshiEventIcon(event, ticker) {
  const meta =
    event?.product_metadata && typeof event.product_metadata === "object"
      ? event.product_metadata
      : event?.productMetadata && typeof event.productMetadata === "object"
        ? event.productMetadata
        : null;
  const fromMeta = resolveKalshiMarketIconUrl(meta, ticker);
  if (fromMeta && fromMeta !== LYCHEE_DEFAULT_KALSHI_ICON) return fromMeta;
  const direct =
    String(event?.image_url || event?.imageUrl || event?.featured_image_url || event?.icon || "").trim();
  return direct || fromMeta || LYCHEE_DEFAULT_KALSHI_ICON;
}

/** Display cap so the chrome panel stays usable; meta keeps the full count. */
export const KALSHI_SAME_OCCURRENCE_MARKET_CAP = 300;
export const KALSHI_BROADER_MARKET_CAP = 40;
/** Kalshi discovery validates ≤100 event tickers per Get Events call. */
export const KALSHI_EVENTS_TICKERS_CHUNK = 100;

/**
 * @param {{ relatedEventTicker: string, signal?: AbortSignal, limit?: number }} opts
 */
export async function fetchKalshiMilestones(opts) {
  const relatedEventTicker = String(opts.relatedEventTicker || "").trim();
  if (!relatedEventTicker) return [];
  const qs = new URLSearchParams({
    related_event_ticker: relatedEventTicker,
    limit: String(opts.limit ?? 10),
  });
  const { body } = await venueFetchJson(`/api/integrations/kalshi-live/milestones?${qs}`, {
    signal: opts.signal,
  });
  return Array.isArray(body?.milestones) ? body.milestones : [];
}

/**
 * Pick the milestone that describes this occurrence (NFL: football_game).
 * @param {unknown[]} milestones
 * @param {string} seedEventTicker
 */
export function pickKalshiOccurrenceMilestone(milestones, seedEventTicker) {
  const list = Array.isArray(milestones) ? milestones : [];
  const seed = String(seedEventTicker || "").trim().toUpperCase();
  const sportsGame = list.find((row) => String(row?.type || "").toLowerCase() === "football_game");
  if (sportsGame) return sportsGame;
  const withSeed = list.find((row) => {
    const primary = Array.isArray(row?.primary_event_tickers) ? row.primary_event_tickers : [];
    const related = Array.isArray(row?.related_event_tickers) ? row.related_event_tickers : [];
    return [...primary, ...related].some((t) => String(t || "").toUpperCase() === seed);
  });
  return withSeed || list[0] || null;
}

/**
 * Sports broader list should use the game series even when the seed was a spread/prop.
 * @param {Record<string, unknown> | null} milestone
 * @param {string} seedSeriesTicker
 */
export function resolveKalshiBroaderSeriesTicker(milestone, seedSeriesTicker) {
  const seed = String(seedSeriesTicker || "").trim().toUpperCase();
  const primary = Array.isArray(milestone?.primary_event_tickers)
    ? milestone.primary_event_tickers
    : [];
  for (const raw of primary) {
    const eventTicker = String(raw || "").trim().toUpperCase();
    const series = eventTicker.split("-")[0] || "";
    if (/GAME$/i.test(series)) return series;
  }
  if (/GAME$/i.test(seed)) return seed;
  if (seed && !/GAME$/i.test(seed)) {
    const gameish = seed.replace(/(SPREAD|TOTAL|TEAMTOTAL|DELAY|1H|2H|TD)$/i, "GAME");
    if (/GAME$/i.test(gameish) && gameish !== seed) {
      const hit = primary.find((t) => String(t || "").toUpperCase().startsWith(`${gameish}-`));
      if (hit) return gameish;
    }
  }
  return seed;
}

/**
 * All deduped occurrence event tickers (no small cap — batch Get Events handles the set).
 * @param {Record<string, unknown> | null} milestone
 * @param {string} seedEventTicker
 */
export function collectKalshiOccurrenceEventTickers(milestone, seedEventTicker) {
  const seed = String(seedEventTicker || "").trim().toUpperCase();
  const primary = Array.isArray(milestone?.primary_event_tickers)
    ? milestone.primary_event_tickers
    : [];
  const related = Array.isArray(milestone?.related_event_tickers)
    ? milestone.related_event_tickers
    : [];
  return dedupeEventTickers([seed, ...primary, ...related]);
}

/**
 * @param {Record<string, unknown>} market
 * @param {Record<string, unknown>} event
 */
export function normalizeKalshiRelatedMarket(market, event) {
  const ticker = String(market?.ticker || "").trim().toUpperCase();
  if (!ticker) return null;
  const seriesTicker = String(event?.series_ticker || market?.series_ticker || "").trim().toUpperCase();
  const meta =
    event?.product_metadata && typeof event.product_metadata === "object"
      ? event.product_metadata
      : {};
  const competitionScope = String(meta.competition_scope || "").trim();
  const title =
    String(market?.title || "").trim() ||
    String(market?.yes_sub_title || "").trim() ||
    ticker;
  const floorStrike = market?.floor_strike ?? market?.floorStrike ?? null;
  const capStrike = market?.cap_strike ?? market?.capStrike ?? null;
  const yesBid = asPrice01(market?.yes_bid_dollars ?? market?.yes_bid ?? market?.yesBid);
  const yesAsk = asPrice01(market?.yes_ask_dollars ?? market?.yes_ask ?? market?.yesAsk);
  const yesPrice = kalshiYesPrice(market) ?? yesBid;
  const noPrice = yesPrice != null ? Math.max(0, Math.min(1, 1 - yesPrice)) : null;
  const icon = kalshiEventIcon(event, ticker);
  return {
    venue: "kalshi",
    id: ticker,
    ticker,
    eventTicker: String(event?.event_ticker || market?.event_ticker || "").trim().toUpperCase(),
    seriesTicker,
    competitionScope,
    floorStrike,
    capStrike,
    label: kalshiRelatedLabel({ seriesTicker, competitionScope }),
    title,
    // Keep match/Place hydrate inputs when nested event markets already carry them.
    yesSubtitle: String(market?.yes_sub_title || market?.yesSubtitle || "").trim(),
    noSubtitle: String(market?.no_sub_title || market?.noSubtitle || "").trim(),
    eventTitle: String(event?.title || market?.event_title || "").trim(),
    status: String(market?.status || "").trim(),
    yesBid,
    yesAsk,
    yesPrice,
    noPrice,
    lastPrice: yesPrice,
    prices: yesPrice != null ? [yesPrice, noPrice] : [],
    outcomes: ["Yes", "No"],
    icon,
    imageUrl: icon,
    closed: /^(closed|resolved|finalized|settled)$/i.test(String(market?.status || "")),
    closeAt: market?.close_time || market?.closeTime || event?.close_time || null,
    volume: finiteOrNull(market?.volume_fp ?? market?.volume),
    volume24h: finiteOrNull(market?.volume_24h_fp ?? market?.volume_24h ?? market?.volume24h),
    openInterest: finiteOrNull(market?.open_interest_fp ?? market?.open_interest ?? market?.openInterest),
    bestBid: yesBid,
    bestAsk: yesAsk,
  };
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function chunkTickers(tickers, size) {
  const list = Array.isArray(tickers) ? tickers : [];
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Batch sameOccurrence via Get Events tickers filter (not one GET /events/{ticker} per row).
 * @see https://docs.kalshi.com/api-reference/events/get-events
 * @param {string[]} eventTickers
 * @param {AbortSignal | undefined} signal
 */
export async function fetchKalshiEventsByTickersBatched(eventTickers, signal) {
  const tickers = dedupeEventTickers(eventTickers);
  const chunks = chunkTickers(tickers, KALSHI_EVENTS_TICKERS_CHUNK);
  /** @type {Record<string, unknown>[]} */
  const events = [];
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const qs = new URLSearchParams({
      tickers: chunk.join(","),
      with_nested_markets: "true",
      limit: "200",
    });
    const { body } = await venueFetchJson(`/api/integrations/kalshi-live/events?${qs}`, {
      signal,
      minGapMs: i === 0 ? 0 : 120,
    });
    for (const event of Array.isArray(body?.events) ? body.events : []) {
      if (event && typeof event === "object") events.push(event);
    }
  }
  return events;
}

async function historicalMarketsForEventTicker(eventTicker, signal) {
  const ticker = String(eventTicker || "").trim().toUpperCase();
  if (!ticker) return [];
  const qs = new URLSearchParams({
    discovery: "1",
    ticker_scope: "event",
    event_ticker: ticker,
    limit: "200",
  });
  try {
    const { body } = await venueFetchJson(`/api/integrations/kalshi-live/historical/markets?${qs}`, {
      signal,
      minGapMs: 80,
    });
    return Array.isArray(body?.markets) ? body.markets : [];
  } catch {
    return [];
  }
}

/**
 * Resolve event_ticker (+ series) for a Kalshi market seed.
 * @param {{ kalshiTicker?: string, eventTicker?: string, seriesTicker?: string, signal?: AbortSignal }} seed
 */
export async function resolveKalshiRelatedSeed(seed) {
  let eventTicker = String(seed?.eventTicker || "").trim().toUpperCase();
  let seriesTicker = String(seed?.seriesTicker || "").trim().toUpperCase();
  let marketTicker = String(seed?.kalshiTicker || "").trim().toUpperCase();

  if (!eventTicker && marketTicker) {
    const market = await fetchKalshiLiveMarket({ marketTicker, signal: seed.signal });
    eventTicker = String(market?.event_ticker || "").trim().toUpperCase();
    marketTicker = String(market?.ticker || marketTicker).trim().toUpperCase();
  }

  if (eventTicker && !seriesTicker) {
    try {
      const { event } = await fetchKalshiLiveEvent({
        eventTicker,
        withNestedMarkets: false,
        signal: seed.signal,
      });
      seriesTicker = String(event?.series_ticker || "").trim().toUpperCase();
    } catch {
      seriesTicker = eventTicker.split("-")[0] || "";
    }
  }

  if (!eventTicker && seriesTicker) {
    return { marketTicker, eventTicker: "", seriesTicker };
  }

  if (!eventTicker) {
    throw new Error("Kalshi related markets need a market or event ticker.");
  }

  return { marketTicker, eventTicker, seriesTicker };
}

/**
 * @param {{
 *   kalshiTicker?: string,
 *   eventTicker?: string,
 *   seriesTicker?: string,
 *   signal?: AbortSignal,
 *   onPartial?: (partial: object) => void,
 * }} seed
 * @returns {Promise<{ sameOccurrence: object[], broader: object[], meta: object }>}
 */
export async function fetchKalshiRelatedMarkets(seed) {
  const resolved = await resolveKalshiRelatedSeed(seed);
  const { marketTicker, eventTicker, seriesTicker } = resolved;
  const signal = seed?.signal;
  const onPartial = typeof seed?.onPartial === "function" ? seed.onPartial : null;

  let milestones = [];
  try {
    milestones = await fetchKalshiMilestones({ relatedEventTicker: eventTicker, signal });
  } catch {
    milestones = [];
  }
  const milestone = pickKalshiOccurrenceMilestone(milestones, eventTicker);
  const occurrenceTickers = milestone
    ? collectKalshiOccurrenceEventTickers(milestone, eventTicker)
    : dedupeEventTickers([eventTicker]);

  const liveEvents = await fetchKalshiEventsByTickersBatched(occurrenceTickers, signal);
  const eventsByTicker = new Map();
  for (const event of liveEvents) {
    const et = String(event?.event_ticker || "").trim().toUpperCase();
    if (et) eventsByTicker.set(et, event);
  }

  const sameRaw = [];
  const occurrenceEventSet = new Set(occurrenceTickers);
  let seedEvent = eventsByTicker.get(eventTicker) || null;

  for (const et of occurrenceTickers) {
    const event = eventsByTicker.get(et);
    const nested = Array.isArray(event?.markets) ? event.markets : [];
    if (nested.length) {
      for (const market of nested) {
        const row = normalizeKalshiRelatedMarket(market, event);
        if (row) sameRaw.push(row);
      }
      continue;
    }
    // Older / past-cutoff contracts: historical markets fallback per missing event.
    const historical = await historicalMarketsForEventTicker(et, signal);
    const stub = event || { event_ticker: et, series_ticker: et.split("-")[0] || "" };
    if (!seedEvent && et === eventTicker) seedEvent = stub;
    for (const market of historical) {
      const row = normalizeKalshiRelatedMarket(market, stub);
      if (row) sameRaw.push(row);
    }
  }

  const sameAll = dedupeRelatedMarkets(sameRaw, {
    excludeKalshiTicker: marketTicker,
  });
  const sameOccurrence = sameAll.slice(0, KALSHI_SAME_OCCURRENCE_MARKET_CAP);

  const broaderSeries = resolveKalshiBroaderSeriesTicker(
    milestone,
    seriesTicker || String(seedEvent?.series_ticker || ""),
  );

  // Same-occurrence first — render immediately while broader series loads.
  onPartial?.({
    sameOccurrence,
    broader: [],
    meta: {
      venue: "kalshi",
      eventTicker,
      seriesTicker: broaderSeries || seriesTicker,
      marketTicker,
      milestoneType: milestone ? String(milestone.type || "") : "",
      occurrenceEventCount: occurrenceTickers.length,
      sameOccurrenceTotal: sameAll.length,
      sameOccurrenceTruncated: sameAll.length > sameOccurrence.length,
      sameOnly: true,
    },
  });

  let broader = [];
  if (broaderSeries) {
    const qs = new URLSearchParams({
      series_ticker: broaderSeries,
      status: "open",
      with_nested_markets: "true",
      limit: "20",
    });
    try {
      const { body } = await venueFetchJson(`/api/integrations/kalshi-live/events?${qs}`, {
        signal,
        minGapMs: 100,
      });
      const events = Array.isArray(body?.events) ? body.events : [];
      const broaderRaw = [];
      for (const event of events) {
        const et = String(event?.event_ticker || "").trim().toUpperCase();
        if (!et || occurrenceEventSet.has(et)) continue;
        const nested = Array.isArray(event?.markets) ? event.markets : [];
        for (const market of nested.slice(0, 2)) {
          const row = normalizeKalshiRelatedMarket(market, event);
          if (row) broaderRaw.push(row);
        }
      }
      broader = dedupeRelatedMarkets(broaderRaw, {
        excludeKalshiTicker: marketTicker,
      }).slice(0, KALSHI_BROADER_MARKET_CAP);
    } catch {
      broader = [];
    }
  }

  return {
    sameOccurrence,
    broader,
    meta: {
      venue: "kalshi",
      eventTicker,
      seriesTicker: broaderSeries || seriesTicker,
      marketTicker,
      milestoneType: milestone ? String(milestone.type || "") : "",
      occurrenceEventCount: occurrenceTickers.length,
      sameOccurrenceTotal: sameAll.length,
      sameOccurrenceTruncated: sameAll.length > sameOccurrence.length,
    },
  };
}
