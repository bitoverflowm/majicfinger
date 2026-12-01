function asNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Build the Markets Terminal–shaped object Place stamps onto a summary sheet row. */
export function crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta } = {}) {
  const isKalshi = venue === "kalshi";
  if (isKalshi) {
    const meta = kalshiMeta || (match?.venue === "kalshi" ? match : seed) || {};
    const ticker = String(meta.ticker || meta.marketTicker || "").trim();
    const title = String(meta.title || meta.yes_sub_title || meta.label || ticker).trim();
    const closeRaw = meta.closeTime || meta.close_time || meta.endDate;
    const closeAt = closeRaw ? Date.parse(String(closeRaw)) : NaN;
    const fromPrices = Array.isArray(meta.prices) ? asNum(meta.prices[0]) : null;
    const last =
      asNum(meta.lastPriceDollars) ??
      asNum(meta.last_price_dollars) ??
      asNum(meta.yes_bid_dollars) ??
      fromPrices ??
      (asNum(meta.last_price) != null ? asNum(meta.last_price) / 100 : null) ??
      (asNum(meta.yes_bid) != null ? asNum(meta.yes_bid) / 100 : null);
    return {
      venue: "kalshi",
      question: title,
      title,
      ticker,
      eventTitle: String(meta.eventTitle || meta.event_title || "").trim(),
      firstOutcome: String(meta.yes_sub_title || meta.outcomes?.[0] || "Yes").trim() || "Yes",
      secondOutcome: String(meta.no_sub_title || meta.outcomes?.[1] || "No").trim() || "No",
      outcomes: [meta.yes_sub_title || meta.outcomes?.[0] || "Yes", meta.no_sub_title || meta.outcomes?.[1] || "No"],
      price: last,
      volume24h: asNum(meta.volume_24h) ?? asNum(meta.volume24h),
      volume: asNum(meta.volume),
      liquidity: asNum(meta.open_interest) ?? asNum(meta.liquidity),
      closeAt: Number.isFinite(closeAt) ? closeAt : null,
    };
  }

  const poly = polyPick || (match?.venue === "polymarket" ? match.pick || match : seed) || {};
  const outcomes = Array.isArray(poly.outcomes)
    ? poly.outcomes.map((row) => (typeof row === "string" ? row : String(row?.outcome || row?.label || ""))).filter(Boolean)
    : [];
  const pairPrices = Array.isArray(poly.outcomePairs)
    ? poly.outcomePairs.map((row) => asNum(row?.lastPrice)).filter((n) => n != null)
    : [];
  const listPrices = Array.isArray(poly.prices) ? poly.prices.map(asNum).filter((n) => n != null) : [];
  const closeRaw = poly.closeTime || poly.endDate || poly.endAt;
  const closeAt = closeRaw ? Date.parse(String(closeRaw)) : NaN;
  return {
    venue: "polymarket",
    question: String(poly.title || poly.question || poly.label || poly.slug || "").trim(),
    title: String(poly.title || poly.question || poly.label || poly.slug || "").trim(),
    slug: String(poly.slug || "").trim(),
    conditionId: String(poly.conditionId || poly.condition_id || "").trim(),
    eventTitle: String(poly.eventTitle || "").trim(),
    firstOutcome: outcomes[0] || "Yes",
    secondOutcome: outcomes[1] || "No",
    outcomes: outcomes.length ? outcomes : ["Yes", "No"],
    price: pairPrices[0] ?? listPrices[0] ?? asNum(poly.lastPrice) ?? asNum(poly.price),
    volume24h: asNum(poly.volume24h) ?? asNum(poly.volume_24h),
    volume: asNum(poly.volume),
    liquidity: asNum(poly.liquidity),
    closeAt: Number.isFinite(closeAt) ? closeAt : null,
  };
}

export const CROSS_VENUE_SUMMARY_COLUMNS = [
  { id: "venue", title: "Venue", type: "text" },
  { id: "question", title: "Question", type: "text" },
  { id: "ticker", title: "Ticker", type: "text" },
  { id: "slug", title: "Slug", type: "text" },
  { id: "condition_id", title: "Condition id", type: "text" },
  { id: "event_title", title: "Event", type: "text" },
  { id: "first_outcome", title: "First outcome", type: "text" },
  { id: "second_outcome", title: "Second outcome", type: "text" },
  { id: "price", title: "Price", type: "number" },
  { id: "volume_24h", title: "24h volume", type: "number" },
  { id: "volume", title: "Volume", type: "number" },
  { id: "liquidity", title: "Liquidity", type: "number" },
  { id: "close_at", title: "Closes", type: "number" },
];

export function summaryRowFromMarket(market) {
  if (!market) return null;
  return {
    venue: market.venue,
    question: market.question || market.title,
    ticker: market.ticker || "",
    slug: market.slug || "",
    condition_id: market.conditionId || "",
    event_title: market.eventTitle || "",
    first_outcome: market.firstOutcome || market.outcomes?.[0] || "Yes",
    second_outcome: market.secondOutcome || market.outcomes?.[1] || "No",
    price: market.price,
    volume_24h: market.volume24h,
    volume: market.volume,
    liquidity: market.liquidity,
    close_at: market.closeAt,
  };
}

export function marketFromSummarySheet(sheet) {
  const row =
    (Array.isArray(sheet?.records) && sheet.records[0]) ||
    (Array.isArray(sheet?.rows) && sheet.rows[0]) ||
    {};
  const venue = String(row.venue || sheet?.pull?.venue || "").trim() === "kalshi" ? "kalshi" : "polymarket";
  return {
    venue,
    question: String(row.question || sheet?.title || "").trim(),
    title: String(row.question || sheet?.title || "").trim(),
    ticker: String(row.ticker || "").trim(),
    slug: String(row.slug || "").trim(),
    conditionId: String(row.condition_id || row.conditionId || "").trim(),
    eventTitle: String(row.event_title || row.eventTitle || "").trim(),
    firstOutcome: String(row.first_outcome || "Yes").trim() || "Yes",
    secondOutcome: String(row.second_outcome || "No").trim() || "No",
    outcomes: [row.first_outcome || "Yes", row.second_outcome || "No"],
    price: asNum(row.price),
    volume24h: asNum(row.volume_24h ?? row.volume24h),
    volume: asNum(row.volume),
    liquidity: asNum(row.liquidity),
    closeAt: asNum(row.close_at ?? row.closeAt),
  };
}
