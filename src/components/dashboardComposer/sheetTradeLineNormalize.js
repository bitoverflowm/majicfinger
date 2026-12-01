/**
 * Normalize a Glide trade row so HubKalshiLiveDemoTradesChart can parse time + yes price.
 * Poly sheets use timestamp/price; Kalshi uses created_time/yes_price(_dollars).
 */
export function normalizeTradeRowForShadcnLine(row) {
  if (!row || typeof row !== "object") return null;
  const next = { ...row };

  if (next.created_time == null && next.created_ts == null && next.ts == null) {
    const stamp = next.timestamp ?? next.observed_at ?? next.time;
    if (stamp != null && stamp !== "") next.created_time = stamp;
  }

  if (next.yes_price_dollars == null && next.yes_price == null) {
    const price = next.price;
    if (price != null && price !== "") {
      const n = Number(price);
      if (Number.isFinite(n)) {
        if (n <= 1) next.yes_price_dollars = n;
        else next.yes_price = n;
      }
    }
  }

  return next;
}
