/**
 * Display fields for related-market cards. Matching and ranking stay in relatedMarkets.js.
 */

function parseJsonList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function finitePrice(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n > 1 ? n / 100 : n;
}

/**
 * Yes and No prices from a Gamma market. Prices may be 0–1 or cents.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function polymarketOutcomePrices(market) {
  const outcomes = parseJsonList(market?.outcomes).map((row) => String(row || "").trim().toLowerCase());
  const prices = parseJsonList(market?.outcomePrices).map(finitePrice);
  let yesIndex = outcomes.findIndex((row) => row === "yes");
  let noIndex = outcomes.findIndex((row) => row === "no");
  if (yesIndex < 0) yesIndex = 0;
  if (noIndex < 0) noIndex = prices.length > 1 ? 1 : -1;
  const yesPrice = yesIndex >= 0 ? prices[yesIndex] ?? null : null;
  const noPrice = noIndex >= 0 ? prices[noIndex] ?? (yesPrice == null ? null : Math.max(0, 1 - yesPrice)) : null;
  return { yesPrice, noPrice };
}

/**
 * Yes outcome token id used for Polymarket price history.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function polymarketYesTokenId(market) {
  const tokens = parseJsonList(market?.clobTokenIds || market?.clob_token_ids).map((row) => String(row || "").trim());
  const outcomes = parseJsonList(market?.outcomes).map((row) => String(row || "").trim().toLowerCase());
  const yesIndex = outcomes.findIndex((row) => row === "yes");
  const token = tokens[yesIndex >= 0 ? yesIndex : 0] || "";
  return token || null;
}

/**
 * No outcome token id used for Polymarket price history.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function polymarketNoTokenId(market) {
  const tokens = parseJsonList(market?.clobTokenIds || market?.clob_token_ids).map((row) => String(row || "").trim());
  const outcomes = parseJsonList(market?.outcomes).map((row) => String(row || "").trim().toLowerCase());
  const noIndex = outcomes.findIndex((row) => row === "no");
  const token = noIndex >= 0 ? tokens[noIndex] || "" : tokens.length > 1 ? tokens[1] : "";
  const yes = polymarketYesTokenId(market);
  if (!token || token === yes) return null;
  return token;
}

export function polymarketImageUrl(market, event) {
  const candidates = [
    market?.image,
    market?.icon,
    event?.image,
    event?.icon,
  ];
  for (const value of candidates) {
    const url = String(value || "").trim();
    if (url) return url;
  }
  return null;
}

/**
 * Kalshi Yes price in dollars. Prefers last trade, then the bid/ask midpoint.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function kalshiYesPrice(market) {
  const last = finitePrice(market?.last_price_dollars ?? market?.last_price);
  if (last != null) return last;
  const bid = finitePrice(market?.yes_bid_dollars ?? market?.yes_bid);
  const ask = finitePrice(market?.yes_ask_dollars ?? market?.yes_ask);
  if (bid != null && ask != null) return (bid + ask) / 2;
  return ask ?? bid ?? null;
}

export function kalshiNoPrice(market, yesPrice) {
  const bid = finitePrice(market?.no_bid_dollars ?? market?.no_bid);
  const ask = finitePrice(market?.no_ask_dollars ?? market?.no_ask);
  if (bid != null && ask != null) return (bid + ask) / 2;
  if (ask != null) return ask;
  if (bid != null) return bid;
  return yesPrice == null ? null : Math.max(0, Math.round((1 - yesPrice) * 10000) / 10000);
}

export function kalshiVolume(market) {
  const raw = market?.volume_fp ?? market?.volume_24h_fp ?? market?.volume_24h ?? market?.volume;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function kalshiImageUrl(market, event) {
  const candidates = [market?.image_url, market?.image, event?.image_url, event?.image];
  for (const value of candidates) {
    const url = String(value || "").trim();
    if (url) return url;
  }
  return null;
}
