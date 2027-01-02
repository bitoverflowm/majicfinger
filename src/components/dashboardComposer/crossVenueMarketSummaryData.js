import {
  applyPersistedPolymarketPrimary,
  kalshiOutcomePair,
} from "@/components/dashboardComposer/crossVenueOutcomeAlign";

function asNum(value) {
  // Number(null) === 0 — treat missing as null so MarketStatsCard shows "—" not "0¢".
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Prices for MarketStatsCard / formatCents are 0–1 fractions. */
function asPrice01(value) {
  const n = asNum(value);
  if (n == null) return null;
  // Kalshi sometimes returns cents (0–100); Polymarket/explore already use 0–1.
  if (n > 1 && n <= 100) return n / 100;
  return n;
}

/** Gamma list rows often keep `outcomePrices` as a JSON string, not `prices`. */
function polyOutcomePrices01(poly) {
  const fromList = Array.isArray(poly?.prices) ? poly.prices : null;
  if (fromList?.length) {
    return fromList.map(asPrice01).filter((n) => n != null);
  }
  const raw = poly?.outcomePrices ?? poly?.outcome_prices;
  if (Array.isArray(raw)) return raw.map(asPrice01).filter((n) => n != null);
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(asPrice01).filter((n) => n != null);
    } catch {
      /* ignore */
    }
  }
  return [];
}

function toMs(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value);
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeStatus(status, closed, closeMs) {
  if (closed) return "closed";
  if (closeMs != null && Number.isFinite(closeMs) && closeMs < Date.now()) return "closed";
  const s = String(status || "").toLowerCase();
  if (!s) return "open";
  if (s === "closed" || s === "determined" || s === "finalized" || s === "settled") return "closed";
  if (s === "unopened" || s === "upcoming" || s === "initialized") return "upcoming";
  if (s === "active" || s === "open" || s === "initialized_open") return "open";
  return s;
}

/** Build the Markets Terminal–shaped object Place stamps onto a summary sheet row. */
export function crossVenueSummaryMarketFromParts({ venue, seed, match, polyPick, kalshiMeta } = {}) {
  const isKalshi = venue === "kalshi";
  if (isKalshi) {
    const meta = kalshiMeta || (match?.venue === "kalshi" ? match : seed) || {};
    const ticker = String(meta.ticker || meta.marketTicker || meta.venueMarketId || "").trim();
    const title = String(meta.title || meta.question || meta.yes_sub_title || meta.label || ticker).trim();
    const closeMs =
      toMs(meta.closeMs) ??
      toMs(meta.closeAt) ??
      toMs(meta.closeTime || meta.close_time || meta.endDate || meta.endAt);
    const openMs =
      toMs(meta.openMs) ?? toMs(meta.openTime || meta.open_time || meta.created_time || meta.createdTime);
    const fromPrices = Array.isArray(meta.prices) ? asPrice01(meta.prices[0]) : null;
    const last =
      asPrice01(meta.lastPrice) ??
      asPrice01(meta.lastPriceDollars) ??
      asPrice01(meta.last_price_dollars) ??
      asPrice01(meta.yes_bid_dollars) ??
      fromPrices ??
      asPrice01(meta.last_price) ??
      asPrice01(meta.yes_bid);
    const [first, second] = kalshiOutcomePair(meta);
    const bestBid =
      asPrice01(meta.bestBid) ?? asPrice01(meta.yes_bid_dollars) ?? asPrice01(meta.yes_bid) ?? asPrice01(meta.yesBid);
    const bestAsk =
      asPrice01(meta.bestAsk) ?? asPrice01(meta.yes_ask_dollars) ?? asPrice01(meta.yes_ask) ?? asPrice01(meta.yesAsk);
    const closed = Boolean(meta.closed) || String(meta.status || "").toLowerCase() === "closed";
    return {
      venue: "kalshi",
      question: title,
      title,
      ticker,
      slug: ticker.toLowerCase(),
      eventTitle: String(meta.eventTitle || meta.event_title || meta.subtitle || "").trim(),
      subtitle: String(meta.eventTitle || meta.event_title || meta.subtitle || "").trim(),
      icon: String(meta.icon || meta.imageUrl || meta.image_url || meta.image || "").trim(),
      firstOutcome: first,
      secondOutcome: second,
      outcomes: [first, second],
      yesSubtitle: first,
      noSubtitle: second,
      yes_sub_title: first,
      no_sub_title: second,
      price: last,
      lastPrice: last,
      bestBid,
      bestAsk,
      volume24h: asNum(meta.volume_24h_fp) ?? asNum(meta.volume_24h) ?? asNum(meta.volume24h),
      volume: asNum(meta.volume_fp) ?? asNum(meta.volume),
      // Kalshi volume and open interest are contract counts. liquidity_dollars is money.
      // Do not treat open interest as USDC liquidity.
      liquidity: asNum(meta.liquidity_dollars) ?? asNum(meta.liquidity),
      openInterest: asNum(meta.open_interest_fp) ?? asNum(meta.openInterest) ?? asNum(meta.open_interest),
      volumeUnit: "contracts",
      liquidityUnit: asNum(meta.liquidity_dollars) != null || asNum(meta.liquidity) != null ? "usd" : "",
      openMs,
      closeMs,
      closeAt: closeMs,
      status: normalizeStatus(meta.status, closed, closeMs),
      closed,
      winner: String(meta.winner || meta.result || "").trim(),
      lastTradeSec: asNum(meta.lastTradeSec) ?? asNum(meta.last_trade_sec),
    };
  }

  const poly = polyPick || (match?.venue === "polymarket" ? match.pick || match : seed) || {};
  const outcomes = Array.isArray(poly.outcomes)
    ? poly.outcomes.map((row) => (typeof row === "string" ? row : String(row?.outcome || row?.label || ""))).filter(Boolean)
    : [];
  const pairPrices = Array.isArray(poly.outcomePairs)
    ? poly.outcomePairs.map((row) => asPrice01(row?.lastPrice)).filter((n) => n != null)
    : [];
  const listPrices = polyOutcomePrices01(poly);
  const closeMs =
    toMs(poly.closeMs) ??
    toMs(poly.closeAt) ??
    toMs(poly.closeTime || poly.endDate || poly.endAt || poly.closedTime);
  const openMs = toMs(poly.openMs) ?? toMs(poly.openTime || poly.open_time || poly.startDate || poly.createdAt);
  // Prefer Gamma outcomePrices / prices over sparse outcomePair lastPrice (often null → was 0¢).
  const firstPrice = listPrices[0] ?? pairPrices[0] ?? asPrice01(poly.lastPrice) ?? asPrice01(poly.price);
  const secondPrice = listPrices[1] ?? pairPrices[1] ?? (firstPrice != null ? 1 - firstPrice : null);
  const closed = Boolean(poly.closed) || String(poly.status || "").toLowerCase() === "closed";
  const first = outcomes[0] || "Yes";
  const second = outcomes[1] || "No";
  const listed = outcomes.length ? outcomes : ["Yes", "No"];
  const built = {
    venue: "polymarket",
    question: String(poly.title || poly.question || poly.label || poly.slug || "").trim(),
    title: String(poly.title || poly.question || poly.label || poly.slug || "").trim(),
    slug: String(poly.slug || "").trim(),
    conditionId: String(poly.conditionId || poly.condition_id || "").trim(),
    eventId: String(poly.eventId || poly.event_id || "").trim(),
    eventTitle: String(poly.eventTitle || poly.subtitle || "").trim(),
    subtitle: String(poly.subtitle || poly.eventTitle || "").trim(),
    icon: String(poly.icon || poly.imageUrl || poly.image || "").trim(),
    /** Event teams — city↔nickname align for Kalshi "Miami wins" → Poly "Dolphins". */
    teams: Array.isArray(poly.teams) ? poly.teams.filter((row) => row && typeof row === "object") : [],
    firstOutcome: first,
    secondOutcome: second,
    outcomes: listed,
    /** Stable Gamma order for the Match primary switch (survives flip). */
    outcomeOptions: Array.isArray(poly.outcomeOptions) && poly.outcomeOptions.length >= 2
      ? poly.outcomeOptions.map(String)
      : [...listed],
    price: firstPrice,
    lastPrice: asPrice01(poly.lastPrice) ?? firstPrice,
    bestBid: asPrice01(poly.bestBid) ?? asPrice01(poly.best_bid),
    bestAsk: asPrice01(poly.bestAsk) ?? asPrice01(poly.best_ask),
    prices: [firstPrice, secondPrice],
    volume24h: asNum(poly.volume24h) ?? asNum(poly.volume_24h) ?? asNum(poly.volume24hr),
    volume: asNum(poly.volume) ?? asNum(poly.volumeNum),
    liquidity: asNum(poly.liquidity) ?? asNum(poly.liquidityNum),
    volumeUnit: "usd",
    liquidityUnit: "usd",
    openMs,
    closeMs,
    closeAt: closeMs,
    status: normalizeStatus(poly.status, closed, closeMs),
    closed,
    winner: String(poly.winner || "").trim(),
    lastTradeSec: asNum(poly.lastTradeSec) ?? asNum(poly.last_trade_sec),
  };
  // Prefer persisted/chosen primary over Gamma outcomes[0] (Furia vs Natus reorder).
  return applyPersistedPolymarketPrimary(built, poly) || built;
}

/**
 * Map summary market → Markets Terminal `MarketStatsCard` meta
 * (same shape as resolvePolymarketMarket / useLiveMarketStats).
 */
export function marketStatsMetaFromSummary(market) {
  if (!market) return null;
  const first = String(market.firstOutcome || market.outcomes?.[0] || "Yes").trim() || "Yes";
  const second = String(market.secondOutcome || market.outcomes?.[1] || "No").trim() || "No";
  const firstPrice = asPrice01(market.price ?? market.lastPrice ?? market.prices?.[0]);
  const secondPrice =
    asPrice01(market.prices?.[1]) ?? (firstPrice != null ? Math.max(0, Math.min(1, 1 - firstPrice)) : null);
  const closeMs = toMs(market.closeMs) ?? toMs(market.closeAt);
  const openMs = toMs(market.openMs);
  const closed = Boolean(market.closed) || (closeMs != null && closeMs < Date.now());
  const status = normalizeStatus(market.status, closed, closeMs);
  return {
    venue: market.venue,
    title: String(market.question || market.title || market.ticker || market.slug || "Market").trim(),
    subtitle: String(market.subtitle || market.eventTitle || "").trim(),
    icon: String(market.icon || market.imageUrl || "").trim(),
    slug: String(market.slug || "").trim(),
    conditionId: String(market.conditionId || "").trim(),
    // MarketStatsCard shows slug || conditionId; for Kalshi put ticker there.
    ...(market.venue === "kalshi" && market.ticker
      ? { slug: String(market.ticker).trim(), conditionId: String(market.ticker).trim() }
      : {}),
    outcomes: [first, second],
    prices: [firstPrice, secondPrice],
    status,
    winner: String(market.winner || "").trim(),
    openMs,
    closeMs,
    closed,
    lastPrice: asPrice01(market.lastPrice) ?? firstPrice,
    bestBid: asPrice01(market.bestBid),
    bestAsk: asPrice01(market.bestAsk),
    volume: asNum(market.volume),
    volume24h: asNum(market.volume24h),
    liquidity: asNum(market.liquidity),
    openInterest: asNum(market.openInterest),
    volumeUnit: market.volumeUnit || (market.venue === "kalshi" ? "contracts" : "usd"),
    liquidityUnit: market.liquidityUnit || (asNum(market.liquidity) != null ? "usd" : ""),
    lastTradeSec: asNum(market.lastTradeSec) || 0,
  };
}

export const CROSS_VENUE_SUMMARY_COLUMNS = [
  { id: "venue", title: "Venue", type: "text" },
  { id: "question", title: "Question", type: "text" },
  { id: "ticker", title: "Ticker", type: "text" },
  { id: "slug", title: "Slug", type: "text" },
  { id: "condition_id", title: "Condition id", type: "text" },
  { id: "event_title", title: "Event", type: "text" },
  { id: "subtitle", title: "Subtitle", type: "text" },
  { id: "icon", title: "Icon", type: "text" },
  { id: "first_outcome", title: "First outcome", type: "text" },
  { id: "second_outcome", title: "Second outcome", type: "text" },
  { id: "yes_sub_title", title: "Yes subtitle", type: "text" },
  { id: "no_sub_title", title: "No subtitle", type: "text" },
  { id: "price", title: "Price", type: "number" },
  { id: "last_price", title: "Last price", type: "number" },
  { id: "best_bid", title: "Best bid", type: "number" },
  { id: "best_ask", title: "Best ask", type: "number" },
  { id: "volume_24h", title: "24h volume", type: "number" },
  { id: "volume", title: "Volume", type: "number" },
  { id: "liquidity", title: "Liquidity", type: "number" },
  { id: "open_interest", title: "Open interest", type: "number" },
  { id: "open_ms", title: "Opened", type: "number" },
  { id: "close_at", title: "Closes", type: "number" },
  { id: "close_ms", title: "Closes ms", type: "number" },
  { id: "status", title: "Status", type: "text" },
  { id: "closed", title: "Closed", type: "boolean" },
  { id: "winner", title: "Winner", type: "text" },
  { id: "last_trade_sec", title: "Last trade sec", type: "number" },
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
    subtitle: market.subtitle || market.eventTitle || "",
    icon: market.icon || "",
    first_outcome: market.firstOutcome || market.outcomes?.[0] || "Yes",
    second_outcome: market.secondOutcome || market.outcomes?.[1] || "No",
    yes_sub_title: market.yesSubtitle || market.yes_sub_title || market.firstOutcome || "",
    no_sub_title: market.noSubtitle || market.no_sub_title || market.secondOutcome || "",
    price: market.price,
    last_price: market.lastPrice ?? market.price,
    best_bid: market.bestBid,
    best_ask: market.bestAsk,
    volume_24h: market.volume24h,
    volume: market.volume,
    liquidity: market.liquidity,
    open_interest: market.openInterest,
    volume_unit: market.volumeUnit || "",
    liquidity_unit: market.liquidityUnit || "",
    open_ms: market.openMs,
    close_at: market.closeAt ?? market.closeMs,
    close_ms: market.closeMs ?? market.closeAt,
    status: market.status || "",
    closed: Boolean(market.closed),
    winner: market.winner || "",
    last_trade_sec: market.lastTradeSec || null,
  };
}

export function marketFromSummarySheet(sheet) {
  const row =
    (Array.isArray(sheet?.records) && sheet.records[0]) ||
    (Array.isArray(sheet?.rows) && sheet.rows[0]) ||
    {};
  const pull = sheet?.pull && typeof sheet.pull === "object" ? sheet.pull : {};
  const detail =
    sheet?.enrichment?.detail && typeof sheet.enrichment.detail === "object"
      ? sheet.enrichment.detail
      : {};
  const venue = String(row.venue || pull.venue || "").trim() === "kalshi" ? "kalshi" : "polymarket";
  const closeMs = asNum(row.close_ms ?? row.close_at ?? row.closeAt);
  const openMs = asNum(row.open_ms ?? row.openMs);
  const closed = row.closed === true || row.closed === "true" || String(row.status || "").toLowerCase() === "closed";
  const eventTitle = String(row.event_title || row.eventTitle || "").trim();
  const question = String(row.question || sheet?.title || "").trim();
  let firstOutcome = String(row.first_outcome || "Yes").trim() || "Yes";
  let secondOutcome = String(row.second_outcome || "No").trim() || "No";
  if (venue === "kalshi") {
    [firstOutcome, secondOutcome] = kalshiOutcomePair({
      yes_sub_title: row.yes_sub_title || row.yesSubtitle || row.first_outcome,
      no_sub_title: row.no_sub_title || row.noSubtitle || row.second_outcome,
      yesSubtitle: row.yes_sub_title || row.yesSubtitle,
      noSubtitle: row.no_sub_title || row.noSubtitle,
      firstOutcome: row.first_outcome,
      secondOutcome: row.second_outcome,
      outcomes: [row.first_outcome, row.second_outcome].filter(Boolean),
      eventTitle,
      event_title: eventTitle,
      title: question,
      question,
    });
  }
  const market = {
    venue,
    question,
    title: question,
    ticker: String(row.ticker || "").trim(),
    slug: String(row.slug || "").trim(),
    conditionId: String(row.condition_id || row.conditionId || "").trim(),
    eventTitle,
    subtitle: String(row.subtitle || row.event_title || row.eventTitle || "").trim(),
    icon: String(row.icon || "").trim(),
    firstOutcome,
    secondOutcome,
    outcomes: [firstOutcome, secondOutcome],
    yesSubtitle: String(row.yes_sub_title || row.yesSubtitle || firstOutcome || "").trim(),
    noSubtitle: String(row.no_sub_title || row.noSubtitle || secondOutcome || "").trim(),
    price: asNum(row.price),
    lastPrice: asNum(row.last_price ?? row.price),
    bestBid: asNum(row.best_bid ?? row.bestBid),
    bestAsk: asNum(row.best_ask ?? row.bestAsk),
    volume24h: asNum(row.volume_24h ?? row.volume24h),
    volume: asNum(row.volume),
    liquidity: asNum(row.liquidity),
    openInterest: asNum(row.open_interest ?? row.openInterest),
    volumeUnit: String(row.volume_unit || row.volumeUnit || (venue === "kalshi" ? "contracts" : "usd")),
    liquidityUnit: String(row.liquidity_unit || row.liquidityUnit || (asNum(row.liquidity) != null ? "usd" : "")),
    openMs,
    closeMs,
    closeAt: closeMs,
    status: normalizeStatus(row.status, closed, closeMs),
    closed,
    winner: String(row.winner || "").trim(),
    lastTradeSec: asNum(row.last_trade_sec ?? row.lastTradeSec),
  };
  if (venue !== "polymarket") return market;
  // Reload: honor stamped first_outcome / pull.outcome / enrichment.polyOutcome over any drift.
  return (
    applyPersistedPolymarketPrimary(market, {
      firstOutcome: row.first_outcome,
      first_outcome: row.first_outcome,
      polyOutcome: detail.polyOutcome,
      outcome: pull.outcome,
      quoteOutcome: pull.quoteOutcome,
      outcomes: [row.first_outcome, row.second_outcome].filter(Boolean),
    }) || market
  );
}
