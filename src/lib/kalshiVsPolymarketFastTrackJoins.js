/**
 * Fast-track pull options → compare board widgets.
 * Shared between the modal place step and DashboardBoard boot.
 */

export const FAST_TRACK_JOINS_KEY = "lychee:kalshiVsPolymarketFastTrackJoins";

/** Always keep market cards / summary on the placed board. */
const ALWAYS_WIDGET_TYPES = new Set(["stats", "summary"]);

/**
 * Map enrich/join catalog ids onto DashboardBoard widget types.
 * @param {Iterable<string> | null | undefined} joinIds
 * @returns {Set<string>}
 */
export function widgetTypesForFastTrackJoins(joinIds) {
  const types = new Set(ALWAYS_WIDGET_TYPES);
  const ids = joinIds instanceof Set ? [...joinIds] : Array.isArray(joinIds) ? joinIds : [];
  for (const raw of ids) {
    const id = String(raw || "").trim();
    if (!id) continue;
    if (
      id === "trades" ||
      id === "getTradesByMarket" ||
      id === "trades_by_holder" ||
      id === "getLastTradePrices"
    ) {
      types.add("liveline");
      types.add("trades");
    } else if (id === "orderbook" || id === "getOrderbooks" || id === "getOrderBook") {
      types.add("orderbook");
      types.add("depth");
    } else if (
      id === "candlesticks" ||
      id === "getTokenPriceHistory" ||
      id === "getBatchPricesHistory" ||
      id === "getMarketPrices"
    ) {
      types.add("market-candles");
      types.add("area");
      types.add("indicators");
    } else if (id === "getHoldersByMarkets") {
      types.add("holders");
    } else if (id === "getOpenInterestCompose" || id === "getSpreads" || id === "getMidpointPrices") {
      types.add("area");
      types.add("indicators");
    }
  }
  if (!types.has("liveline") && !types.has("trades") && !types.has("market-candles") && !types.has("orderbook")) {
    // Empty / unknown picks — keep the full default surface.
    return null;
  }
  return types;
}

/**
 * Filter DEFAULT_WIDGETS by join picks. Returns null when callers should keep defaults.
 * @param {Array<{ type?: string, id?: string }>} widgets
 * @param {Iterable<string> | null | undefined} joinIds
 */
export function filterWidgetsForFastTrackJoins(widgets, joinIds) {
  const types = widgetTypesForFastTrackJoins(joinIds);
  if (!types) return null;
  const next = (widgets || []).filter((widget) => {
    const type = String(widget?.type || widget?.id || "").trim();
    return types.has(type);
  });
  return next.length ? next : null;
}

/** Persist join picks from the modal for the board to consume once. */
export function stashFastTrackJoins(payload) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(FAST_TRACK_JOINS_KEY, JSON.stringify(payload || {}));
  } catch {
    /* storage blocked */
  }
}

/**
 * Read the join stash without clearing (safe for React Strict Mode double-init).
 * @returns {{ sourceVenue?: string, joinIds?: string[], pair?: object } | null}
 */
export function peekFastTrackJoins() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(FAST_TRACK_JOINS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Clear the one-shot join stash after the board has applied it. */
export function clearFastTrackJoins() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(FAST_TRACK_JOINS_KEY);
  } catch {
    /* storage blocked */
  }
}

/**
 * Read + clear the one-shot join stash.
 * @returns {{ sourceVenue?: string, joinIds?: string[], pair?: object } | null}
 */
export function consumeFastTrackJoins() {
  const parsed = peekFastTrackJoins();
  clearFastTrackJoins();
  return parsed;
}
