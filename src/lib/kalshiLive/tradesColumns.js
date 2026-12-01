/** @typedef {{ name: string; type: string; description: string; label?: string }} KalshiLiveTradeColumn */

export const KALSHI_LIVE_TRADES_COLUMNS = [
  // Trade-specific fields first (Place / live tape), then ids/metadata.
  { name: "created_time", type: "timestamp", description: "When the trade was executed (ISO 8601)" },
  { name: "yes_price_dollars", type: "number", description: "Yes price for this trade (dollars)" },
  { name: "no_price_dollars", type: "number", description: "No price for this trade (dollars)" },
  { name: "count_fp", type: "number", description: "Contracts bought or sold in this trade" },
  {
    name: "taker_outcome_side",
    type: "string",
    description: "Outcome side the taker is positioned for (yes | no)",
  },
  {
    name: "taker_book_side",
    type: "string",
    description: "Book side for taker direction (bid | ask)",
  },
  {
    name: "taker_side",
    type: "string",
    description: "Legacy taker side (yes | no) — deprecated by Kalshi",
  },
  {
    name: "is_block_trade",
    type: "boolean",
    description:
      "True if this trade was matched off-book as a block trade; false for standard order book fills",
  },
  { name: "trade_id", type: "string", description: "Unique identifier for this trade" },
  { name: "ticker", type: "string", description: "Market ticker" },
];

/** API-bound compose columns (set via Common queries / Where, not sheet columns). */
export const KALSHI_LIVE_TRADES_API_FILTER_COLUMNS = new Set(["min_ts", "max_ts"]);

/**
 * Where-picker extras for trades. Date range is owned by Common queries (min_ts / max_ts),
 * so those fields are not listed here.
 */
const TRADES_API_WHERE_COLUMN_LIST = [];

export { TRADES_API_WHERE_COLUMN_LIST };

/** @param {KalshiLiveTradeColumn | string} col */
export function getKalshiLiveTradeColumnLabel(col) {
  const name = typeof col === "string" ? col : col.name;
  const fromCol = typeof col === "object" && col.label ? col.label : null;
  return fromCol || name;
}

/**
 * Parse user input into unique market tickers (comma, newline, or whitespace separated).
 * Same shape as candlestick market-ticker input; used for multi-market trades pulls.
 *
 * @param {string} raw
 * @returns {string[]}
 */
export function parseKalshiLiveTradesTickersInput(raw) {
  const parts = String(raw || "")
    .split(/[\s,]+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
  return [...new Set(parts)];
}

/**
 * Parse a single market ticker for GET /markets/trades (API proxy; one ticker per request).
 *
 * @param {string} raw
 * @returns {string}
 */
export function parseKalshiLiveTradesTickerInput(raw) {
  return parseKalshiLiveTradesTickersInput(raw)[0] || "";
}
