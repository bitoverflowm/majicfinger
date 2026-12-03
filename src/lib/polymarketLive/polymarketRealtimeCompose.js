import {
  orderbooksMarketRefFromListMarketsRow,
  orderbooksMarketRefFromSuggestion,
  parseOutcomeList,
  parseTokenIdList,
} from "@/lib/polymarketLive/orderbooksCompose";
import { normalizePolymarketCandleInterval } from "@/lib/polymarketLive/polymarketCandlesticks";

export const POLYMARKET_REALTIME_FEED_OPTIONS = [
  {
    id: "book",
    label: "Orderbook snapshot",
    description: "Full bid and ask depth snapshots for the selected outcomes.",
  },
  {
    id: "price_change",
    label: "Price change",
    description: "Live price, size, best-bid, and best-ask updates.",
  },
  {
    id: "last_trade_price",
    label: "Last trade price",
    description: "Executed trade prices as they happen.",
  },
  {
    id: "candlesticks",
    label: "Candlesticks",
    description: "Live trade OHLC and volume aggregated into your selected interval.",
  },
  {
    id: "tick_size_change",
    label: "Tick size change",
    description: "Updates when a market's minimum price increment changes.",
  },
  {
    id: "best_bid_ask",
    label: "Best bid / ask",
    description: "Top-of-book bid, ask, and spread updates.",
  },
];

export const POLYMARKET_REALTIME_FEED_IDS = POLYMARKET_REALTIME_FEED_OPTIONS.map(
  (option) => option.id,
);

/** @param {Record<string, unknown>} market */
export function polymarketRealtimeMarketKey(market) {
  return String(
    market?.conditionId || market?.id || market?.slug || market?.tokenIds?.[0] || "",
  ).trim();
}

/** @param {unknown} raw */
function parsePriceList(raw) {
  const list = parseOutcomeList(raw);
  return list
    .map((value) => {
      if (value == null || value === "") return null;
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    })
    .filter((n) => n != null);
}

/**
 * Series / BO3 moneyline vs map / O-U / handicap props.
 * Match + MarketStatsCard should prefer the moneyline when expanding an event.
 */
export function isPolymarketSeriesMoneylineMarket(question, eventTitle = "") {
  const q = String(question || "").trim();
  if (!q) return false;
  if (/\bMap\s*\d/i.test(q)) return false;
  if (/\b(O\/U|Over\s*\/\s*Under|Handicap|Total Rounds|Games Total)\b/i.test(q)) return false;
  const e = String(eventTitle || "").trim();
  if (e && (q === e || q.startsWith(e) || e.startsWith(q.replace(/\s*-\s*PGL.*$/i, "").trim()))) return true;
  if (/\bBO\d+\b/i.test(q) && /\bvs\.?\b/i.test(q)) return true;
  return false;
}

function moneylineRank(market, eventTitle) {
  const question = String(market?.question || market?.title || market?.groupItemTitle || "").trim();
  return isPolymarketSeriesMoneylineMarket(question, eventTitle) ? 0 : 1;
}

/** @param {unknown} raw */
function marketWithOutcomePairs(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = /** @type {Record<string, unknown>} */ (raw);
  const tokenIds = parseTokenIdList(
    source.tokenIds || source.clobTokenIds || source.clob_token_ids || source.tokenId,
  );
  const outcomes = parseOutcomeList(source.outcomes || source.outcome);
  const prices = parsePriceList(source.prices ?? source.outcomePrices ?? source.outcome_prices);
  const pairs = tokenIds.map((tokenId, index) => ({
    tokenId,
    outcome: outcomes[index] || `Outcome ${index + 1}`,
    ...(prices[index] != null ? { lastPrice: prices[index] } : {}),
  }));
  const key = polymarketRealtimeMarketKey({ ...source, tokenIds });
  if (!key || !pairs.length) return null;
  return {
    ...source,
    tokenIds,
    outcomes,
    ...(prices.length ? { prices } : {}),
    outcomePairs: pairs,
    selectedTokenIds: pairs.map((pair) => pair.tokenId),
  };
}

function eventTitleFromPolymarketSuggestion(suggestion, raw) {
  const nestedEvent =
    Array.isArray(raw?.events) && raw.events[0] && typeof raw.events[0] === "object"
      ? raw.events[0]
      : null;
  return String(
    suggestion?.subtitle ||
      suggestion?.eventTitle ||
      raw?.eventTitle ||
      raw?.event_title ||
      nestedEvent?.title ||
      nestedEvent?.ticker ||
      "",
  ).trim();
}

/** @param {Record<string, unknown>} suggestion */
export function polymarketRealtimeMarketFromSuggestion(suggestion) {
  const ref = orderbooksMarketRefFromSuggestion(suggestion);
  if (!ref) return null;
  const raw =
    suggestion?.raw && typeof suggestion.raw === "object"
      ? /** @type {Record<string, unknown>} */ (suggestion.raw)
      : {};
  const eventTitle = eventTitleFromPolymarketSuggestion(suggestion, raw);
  return marketWithOutcomePairs({
    ...raw,
    ...ref,
    title: ref.title || suggestion.title || raw.question || "Market",
    eventId: suggestion.parentEventId || raw.eventId || "",
    eventSlug: suggestion.parentEventSlug || raw.eventSlug || "",
    eventTitle,
    startDate: raw.startDate || raw.start_date || suggestion.startDate || "",
    endDate: raw.endDate || raw.endDateIso || raw.end_date || suggestion.endDate || "",
    openTime: raw.startDate || raw.start_date || raw.createdAt || "",
    closeTime: raw.endDate || raw.endDateIso || raw.closedTime || raw.end_date || "",
  });
}

/** @param {Record<string, unknown>} suggestion */
export function polymarketRealtimeMarketsFromEventSuggestion(suggestion) {
  const raw =
    suggestion?.raw && typeof suggestion.raw === "object"
      ? /** @type {Record<string, unknown>} */ (suggestion.raw)
      : {};
  const markets = Array.isArray(raw.markets) ? raw.markets : [];
  const eventTitle = String(suggestion.title || raw.title || "Event").trim();
  return markets
    .filter((market) => market?.closed !== true && market?.closed !== "true")
    .map((market) => {
      const ref = orderbooksMarketRefFromListMarketsRow(market);
      if (!ref) return null;
      return marketWithOutcomePairs({
        ...market,
        ...ref,
        title: ref.title || market.question || market.groupItemTitle || "Market",
        eventId: suggestion.id || raw.id || "",
        eventSlug: suggestion.slug || raw.slug || "",
        eventTitle,
        startDate: market.startDate || market.start_date || raw.startDate || "",
        endDate: market.endDate || market.endDateIso || market.end_date || raw.endDate || "",
        openTime: market.startDate || market.start_date || raw.startDate || "",
        closeTime: market.endDate || market.endDateIso || market.closedTime || raw.endDate || "",
      });
    })
    .filter(Boolean)
    // Series / BO3 moneyline first so Match/manual event pick is not Map 1 / prop (~0¢ or wrong tape).
    .sort((a, b) => moneylineRank(a, eventTitle) - moneylineRank(b, eventTitle));
}

/**
 * @param {Array<Record<string, unknown>>} current
 * @param {Array<Record<string, unknown>>} incoming
 */
export function mergePolymarketRealtimeMarkets(current, incoming) {
  const byKey = new Map();
  for (const market of [...(current || []), ...(incoming || [])]) {
    const key = polymarketRealtimeMarketKey(market);
    if (!key) continue;
    const previous = byKey.get(key);
    byKey.set(key, previous ? { ...market, selectedTokenIds: previous.selectedTokenIds } : market);
  }
  return [...byKey.values()];
}

/**
 * @param {{
 *   markets?: Array<Record<string, unknown>>;
 *   feedTypes?: string[];
 *   candleInterval?: string;
 *   dashboardLayout?: "one_page" | "separate_tabs";
 * }} input
 */
export function buildPolymarketRealtimeConnection(input) {
  const feedTypes = [...new Set((input.feedTypes || []).filter((id) =>
    POLYMARKET_REALTIME_FEED_IDS.includes(id),
  ))];
  const markets = (input.markets || [])
    .map((market) => {
      const selected = new Set(
        parseTokenIdList(market.selectedTokenIds).filter((tokenId) =>
          parseTokenIdList(market.tokenIds).includes(tokenId),
        ),
      );
      const outcomePairs = Array.isArray(market.outcomePairs) ? market.outcomePairs : [];
      return {
        ...market,
        selectedTokenIds: [...selected],
        selectedOutcomes: outcomePairs
          .filter((pair) => selected.has(String(pair?.tokenId || "")))
          .map((pair) => String(pair?.outcome || "")),
      };
    })
    .filter((market) => market.selectedTokenIds.length > 0);
  const assetIds = [...new Set(markets.flatMap((market) => market.selectedTokenIds))];

  if (!markets.length || !assetIds.length) {
    throw new Error("Select at least one market outcome to track.");
  }
  if (!feedTypes.length) {
    throw new Error("Select at least one real-time feed.");
  }
  const dashboardLayout =
    input.dashboardLayout === "separate_tabs" ? "separate_tabs" : "one_page";
  const candleInterval = normalizePolymarketCandleInterval(input.candleInterval);
  return { markets, feedTypes, assetIds, dashboardLayout, candleInterval };
}
