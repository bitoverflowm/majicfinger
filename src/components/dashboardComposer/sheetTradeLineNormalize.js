/**
 * Normalize a Glide trade row so HubKalshiLiveDemoTradesChart can parse time + yes price.
 * Poly sheets use timestamp/observed_at + price; Kalshi uses created_time + yes_price(_dollars).
 */

/**
 * Coerce Poly/Kalshi trade timestamps to epoch milliseconds.
 * Handles ISO strings, unix seconds/ms, and Kalshi nanosecond strings.
 * @param {unknown} raw
 * @returns {number | null}
 */
function coerceTradeTimeMs(raw) {
  if (raw == null || raw === "") return null;
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw > 1e15) return Math.floor(raw / 1e6); // ns → ms
    if (raw > 1e12) return Math.floor(raw); // already ms
    return Math.floor(raw * 1000); // sec → ms
  }
  const text = String(raw).trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    return coerceTradeTimeMs(Number(text));
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Pick the first coercible timestamp from common Poly/Kalshi column names.
 * Prefer ISO `observed_at` / `created_time` before unix `timestamp` so we don't
 * feed Date.parse a bare epoch string.
 * @param {Record<string, unknown>} row
 * @returns {number | null}
 */
function resolveTradeTimeMs(row) {
  const keys = [
    "observed_at",
    "created_time",
    "created_ts",
    "match_time",
    "createdAt",
    "time",
    "timestamp",
    "t",
    "ts",
  ];
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(row, key)) continue;
    const ms = coerceTradeTimeMs(row[key]);
    if (ms != null) return ms;
  }
  return null;
}

/**
 * @param {unknown} raw
 * @returns {number | null} dollars in 0–1 when possible, else cents/raw finite number
 */
function coercePriceNumber(raw) {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {Record<string, unknown> | null | undefined} row
 * @returns {Record<string, unknown> | null}
 */
export function normalizeTradeRowForShadcnLine(row) {
  if (!row || typeof row !== "object") return null;
  const next = { ...row };

  const timeMs = resolveTradeTimeMs(next);
  if (timeMs != null) {
    // Number ms so HubKalshiLiveDemoTradesChart.parseTradeTime uses the numeric branch.
    next.created_time = timeMs;
  }

  if (next.yes_price_dollars == null && next.yes_price == null) {
    const price = coercePriceNumber(
      next.price ?? next.last_trade_price ?? next.yes_bid ?? next.p,
    );
    if (price != null) {
      if (price <= 1) next.yes_price_dollars = price;
      else next.yes_price = price;
    }
  } else if (next.yes_price_dollars != null && typeof next.yes_price_dollars !== "number") {
    const dollars = coercePriceNumber(next.yes_price_dollars);
    if (dollars != null) next.yes_price_dollars = dollars;
  } else if (next.yes_price != null && typeof next.yes_price !== "number") {
    const cents = coercePriceNumber(next.yes_price);
    if (cents != null) next.yes_price = cents;
  }

  return next;
}
