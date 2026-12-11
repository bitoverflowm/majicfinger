import { fetchKalshiLiveEvent } from "@/lib/kalshiLive/fetchKalshiLiveEvent";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import { dedupeEventTickers, dedupeRelatedMarkets } from "@/lib/relatedMarkets/dedupe";
import { kalshiRelatedLabel } from "@/lib/relatedMarkets/labels";
import { mapPool } from "@/lib/relatedMarkets/mapPool";

/** Prefer primary event tickers; cap related so sameOccurrence stays responsive. */
export const KALSHI_SAME_OCCURRENCE_EVENT_CAP = 24;
export const KALSHI_SAME_OCCURRENCE_MARKET_CAP = 120;
export const KALSHI_BROADER_MARKET_CAP = 40;
const EVENT_FETCH_CONCURRENCY = 4;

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
  const res = await fetch(`/api/integrations/kalshi-live/milestones?${qs}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal: opts.signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : typeof body?.message === "string"
          ? body.message
          : res.statusText || "Milestones request failed",
    );
  }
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
  // Spread/total/prop series → sibling GAME series when present on the milestone.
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
  const ordered = dedupeEventTickers([seed, ...primary, ...related]);
  return ordered.slice(0, KALSHI_SAME_OCCURRENCE_EVENT_CAP);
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
  return {
    venue: "kalshi",
    id: ticker,
    ticker,
    eventTicker: String(event?.event_ticker || market?.event_ticker || "").trim().toUpperCase(),
    seriesTicker,
    competitionScope,
    label: kalshiRelatedLabel({ seriesTicker, competitionScope }),
    title,
    status: String(market?.status || "").trim(),
    yesBid: market?.yes_bid_dollars ?? market?.yes_bid ?? null,
    yesAsk: market?.yes_ask_dollars ?? market?.yes_ask ?? null,
  };
}

async function marketsForEventTicker(eventTicker, signal) {
  const ticker = String(eventTicker || "").trim().toUpperCase();
  if (!ticker) return { event: null, markets: [] };
  try {
    const { event, markets } = await fetchKalshiLiveEvent({
      eventTicker: ticker,
      withNestedMarkets: true,
      signal,
    });
    const nested = Array.isArray(markets) && markets.length
      ? markets
      : Array.isArray(event?.markets)
        ? event.markets
        : [];
    if (nested.length) return { event, markets: nested };
  } catch {
    // Fall through to historical when live event is past cutoff / missing nested markets.
  }

  const qs = new URLSearchParams({
    discovery: "1",
    ticker_scope: "event",
    event_ticker: ticker,
    limit: "200",
  });
  try {
    const res = await fetch(`/api/integrations/kalshi-live/historical/markets?${qs}`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { event: { event_ticker: ticker }, markets: [] };
    return {
      event: { event_ticker: ticker, series_ticker: String(body?.markets?.[0]?.event_ticker || ticker).split("-")[0] },
      markets: Array.isArray(body?.markets) ? body.markets : [],
    };
  } catch {
    return { event: { event_ticker: ticker }, markets: [] };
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
    // Series-only seed: broader still works; sameOccurrence needs an event.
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
 * }} seed
 * @returns {Promise<{ sameOccurrence: object[], broader: object[], meta: object }>}
 */
export async function fetchKalshiRelatedMarkets(seed) {
  const resolved = await resolveKalshiRelatedSeed(seed);
  const { marketTicker, eventTicker, seriesTicker } = resolved;
  const signal = seed?.signal;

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

  const occurrenceLoads = await mapPool(occurrenceTickers, EVENT_FETCH_CONCURRENCY, (ticker) =>
    marketsForEventTicker(ticker, signal),
  );

  const sameRaw = [];
  const occurrenceEventSet = new Set(occurrenceTickers);
  let seedEvent = null;
  for (const load of occurrenceLoads) {
    if (!load?.event) continue;
    if (String(load.event.event_ticker || "").toUpperCase() === eventTicker) seedEvent = load.event;
    for (const market of load.markets || []) {
      const row = normalizeKalshiRelatedMarket(market, load.event);
      if (row) sameRaw.push(row);
    }
  }

  const sameOccurrence = dedupeRelatedMarkets(sameRaw, {
    excludeKalshiTicker: marketTicker,
  }).slice(0, KALSHI_SAME_OCCURRENCE_MARKET_CAP);

  const broaderSeries = resolveKalshiBroaderSeriesTicker(milestone, seriesTicker || seedEvent?.series_ticker);
  let broader = [];
  if (broaderSeries) {
    const qs = new URLSearchParams({
      series_ticker: broaderSeries,
      status: "open",
      with_nested_markets: "true",
      limit: "20",
    });
    const res = await fetch(`/api/integrations/kalshi-live/events?${qs}`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal,
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const events = Array.isArray(body?.events) ? body.events : [];
      const broaderRaw = [];
      for (const event of events) {
        const et = String(event?.event_ticker || "").trim().toUpperCase();
        if (!et || occurrenceEventSet.has(et)) continue;
        const nested = Array.isArray(event?.markets) ? event.markets : [];
        // Keep a small per-event slice so the right panel stays scannable.
        for (const market of nested.slice(0, 2)) {
          const row = normalizeKalshiRelatedMarket(market, event);
          if (row) broaderRaw.push(row);
        }
      }
      broader = dedupeRelatedMarkets(broaderRaw, {
        excludeKalshiTicker: marketTicker,
      }).slice(0, KALSHI_BROADER_MARKET_CAP);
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
    },
  };
}
