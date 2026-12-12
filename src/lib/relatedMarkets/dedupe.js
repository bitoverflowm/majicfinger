/**
 * Dedupe related markets by Kalshi ticker or Gamma market id.
 * Keeps first occurrence; excludes the selected contract when provided.
 */

/**
 * @param {Array<Record<string, unknown>>} markets
 * @param {{ excludeKalshiTicker?: string, excludePolymarketId?: string }} [opts]
 */
export function dedupeRelatedMarkets(markets, opts = {}) {
  const excludeKalshi = String(opts.excludeKalshiTicker || "").trim().toUpperCase();
  const excludePoly = String(opts.excludePolymarketId || "").trim();
  const seen = new Set();
  const out = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    if (!market || typeof market !== "object") continue;
    const venue = String(market.venue || "").toLowerCase();
    let key = "";
    if (venue === "kalshi") {
      const ticker = String(market.ticker || market.id || "").trim().toUpperCase();
      if (!ticker) continue;
      if (excludeKalshi && ticker === excludeKalshi) continue;
      key = `kalshi:${ticker}`;
    } else if (venue === "polymarket") {
      const id = String(market.id || market.marketId || "").trim();
      if (!id) continue;
      if (excludePoly && id === excludePoly) continue;
      key = `polymarket:${id}`;
    } else {
      key = String(market.id || market.ticker || market.slug || "").trim();
      if (!key) continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(market);
  }
  return out;
}

/**
 * @param {string[]} tickers
 */
export function dedupeEventTickers(tickers) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(tickers) ? tickers : []) {
    const ticker = String(raw || "").trim().toUpperCase();
    if (!ticker || seen.has(ticker)) continue;
    seen.add(ticker);
    out.push(ticker);
  }
  return out;
}
