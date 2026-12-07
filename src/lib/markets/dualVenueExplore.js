/**
 * Shared dual-venue (Kalshi + Polymarket) explore model.
 * Browse-shaped rows so Markets Terminal card/list/calendar views can render both venues.
 */

import {
  kalshiSeriesCategoriesForWarRoom,
  matchesCategory,
  normalizeCategory,
  normalizeExploreFeed,
  normalizeTags,
} from "@/lib/markets/exploreCategories";
import { warRoomMarketId } from "@/lib/warRoom/ids";
import { canonicalSportsMarketLabel, canonicalizeSportsText } from "@/lib/sportsMatching";

/**
 * @typedef {"kalshi" | "polymarket"} ExploreVenue
 */

/**
 * @typedef {{
 *   id: string;
 *   venue: ExploreVenue;
 *   venueMarketId: string;
 *   conditionId: string;
 *   question: string;
 *   slug: string;
 *   eventTitle: string;
 *   icon: string;
 *   tags: string[];
 *   tokenIds: string[];
 *   outcomes: string[];
 *   prices: number[];
 *   createdAt: number | null;
 *   endAt: number | null;
 *   gameAt: number | null;
 *   closedAt: number | null;
 *   volume24h: number | null;
 *   volume: number | null;
 *   liquidity: number | null;
 *   openInterest: number | null;
 *   change24h: number | null;
 *   bestBid: number | null;
 *   bestAsk: number | null;
 *   acceptingOrders: boolean | null;
 *   closed: boolean;
 *   winner: string;
 *   seriesTicker?: string;
 *   seriesTitle?: string;
 *   ticker?: string;
 *   raw?: Record<string, unknown>;
 * }} DualVenueBrowseMarket
 */

function toNum(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toMs(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    return n < 1e12 ? n * 1000 : n;
  }
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function blankBrowse(conditionId) {
  return {
    conditionId,
    question: "",
    slug: "",
    eventTitle: "",
    icon: "",
    tags: [],
    tokenIds: [],
    outcomes: [],
    prices: [],
    createdAt: null,
    endAt: null,
    gameAt: null,
    closedAt: null,
    volume24h: null,
    volume: null,
    liquidity: null,
    openInterest: null,
    change24h: null,
    bestBid: null,
    bestAsk: null,
    acceptingOrders: null,
    closed: false,
    winner: "",
  };
}

/**
 * Polymarket featured / explore-feed row → dual browse market.
 * @param {Record<string, unknown>} row
 * @returns {DualVenueBrowseMarket | null}
 */
export function dualVenueFromPolymarketFeatured(row) {
  const conditionId = String(row?.conditionId || row?.id || "").trim();
  if (!conditionId) return null;
  const outcomesRaw = Array.isArray(row?.outcomes) ? row.outcomes : [];
  const objectOutcomes = outcomesRaw.filter((item) => item && typeof item === "object");
  const tokenIds = objectOutcomes.length
    ? objectOutcomes.map((item) => String(item.tokenId || "").trim()).filter(Boolean)
    : Array.isArray(row?.tokenIds)
      ? row.tokenIds.map(String)
      : Array.isArray(row?.clobTokenIds)
        ? row.clobTokenIds.map(String)
        : [];
  const outcomes = objectOutcomes.length
    ? objectOutcomes.map((item) => String(item.outcome || "").trim() || "Outcome")
    : outcomesRaw.map((item) => String(item || "").trim()).filter(Boolean);
  const prices = objectOutcomes.length
    ? objectOutcomes.map((item) => {
        const n = toNum(item.lastPrice);
        if (n == null) return NaN;
        return n > 1 && n <= 100 ? n / 100 : n;
      })
    : [];
  const base = blankBrowse(conditionId);
  const question = String(row?.title || row?.question || "").trim() || conditionId;
  /** @type {DualVenueBrowseMarket} */
  return {
    ...base,
    id: warRoomMarketId("polymarket", conditionId),
    venue: "polymarket",
    venueMarketId: conditionId,
    question,
    slug: String(row?.slug || "").trim(),
    eventTitle: String(row?.eventTitle || "").trim(),
    icon: String(row?.imageUrl || row?.image || row?.icon || "").trim() || "/polymarket.png",
    tags: normalizeTags(row?.tags),
    tokenIds,
    outcomes: outcomes.length ? outcomes : ["Yes", "No"],
    prices,
    endAt: toMs(row?.endDate || row?.endAt || row?.closeTime),
    volume24h: toNum(row?.volume24h ?? row?.volume24hr ?? row?.volume24hrClob),
    volume: toNum(row?.volume ?? row?.volumeNum),
    liquidity: toNum(row?.liquidity ?? row?.liquidityNum),
    openInterest: toNum(row?.openInterest ?? row?.open_interest),
    bestBid: toNum(row?.bestBid ?? row?.best_bid),
    bestAsk: toNum(row?.bestAsk ?? row?.best_ask),
    closed: row?.closed === true,
    raw: row,
  };
}

/**
 * Holder BrowseMarket → dual browse market (poly).
 * @param {Record<string, unknown>} market
 * @returns {DualVenueBrowseMarket | null}
 */
export function dualVenueFromPolymarketBrowse(market) {
  const conditionId = String(market?.conditionId || "").trim();
  if (!conditionId) return null;
  return {
    ...market,
    id: warRoomMarketId("polymarket", conditionId),
    venue: "polymarket",
    venueMarketId: conditionId,
    conditionId,
    question: String(market.question || "").trim() || conditionId,
    slug: String(market.slug || "").trim(),
    eventTitle: String(market.eventTitle || "").trim(),
    icon: String(market.icon || "").trim() || "/polymarket.png",
    tags: normalizeTags(market.tags),
    tokenIds: Array.isArray(market.tokenIds) ? market.tokenIds.map(String) : [],
    outcomes: Array.isArray(market.outcomes) ? market.outcomes.map(String) : [],
    prices: Array.isArray(market.prices) ? market.prices.map((n) => Number(n)) : [],
    createdAt: market.createdAt ?? null,
    endAt: market.endAt ?? null,
    gameAt: market.gameAt ?? null,
    closedAt: market.closedAt ?? null,
    volume24h: market.volume24h ?? null,
    volume: market.volume ?? null,
    liquidity: market.liquidity ?? null,
    openInterest: market.openInterest ?? null,
    change24h: market.change24h ?? null,
    bestBid: market.bestBid ?? null,
    bestAsk: market.bestAsk ?? null,
    acceptingOrders: market.acceptingOrders ?? null,
    closed: market.closed === true,
    winner: String(market.winner || ""),
  };
}

/**
 * Kalshi featured / tradable row → dual browse market.
 * Prefer event/series matchup as `question`; keep yes_sub as the outcome label.
 * @param {Record<string, unknown>} row
 * @returns {DualVenueBrowseMarket | null}
 */
/** Series titles like "NBA Game" / bare "NBA" — not a real matchup. */
export function isGenericKalshiSeriesTitle(title) {
  const t = String(title || "").trim();
  if (!t) return true;
  if (/^(nba|nfl|mlb|nhl|wnba|mls|ncaaf|ncaab|ncaaw|ufc|pga|atp|wta|epl|ucl)\s*(game|games|match|matches)?$/i.test(t)) {
    return true;
  }
  return false;
}

/** "Minnesota wins" + "Indiana wins" → "Minnesota vs Indiana". */
export function matchupFromKalshiWinLabels(yesLabel, noLabel) {
  const strip = (value) => {
    const m = String(value || "")
      .trim()
      .match(/^(.+?)\s+wins?$/i);
    return m ? m[1].trim() : "";
  };
  const yes = strip(yesLabel);
  const no = strip(noLabel);
  if (yes && no && yes.toLowerCase() !== no.toLowerCase()) return `${yes} vs ${no}`;
  return "";
}

/** Prefer league abbrev from "NBA Game" / series ticker KXNBAGAME. */
function leagueFromSeriesHints(seriesTitle, seriesTicker) {
  const fromTitle = String(seriesTitle || "")
    .trim()
    .match(/^(nba|nfl|mlb|nhl|wnba|mls|ncaaf|ncaab|ncaaw|ufc|pga|atp|wta|epl|ucl)\b/i);
  if (fromTitle) return fromTitle[1].toUpperCase();
  const fromTicker = String(seriesTicker || "")
    .trim()
    .toUpperCase()
    .match(/^KX(NBA|NFL|MLB|NHL|WNBA|MLS|NCAAF|NCAAB|NCAAW|UFC|PGA|ATP|WTA|EPL|UCL)/);
  if (fromTicker) return fromTicker[1];
  return "";
}

export function dualVenueFromKalshiFeatured(row) {
  const ticker = String(row?.ticker || row?.marketTicker || "").trim().toUpperCase();
  if (!ticker) return null;
  const raw = row?.raw && typeof row.raw === "object" ? row.raw : row;
  const yesSub = String(
    row?.yesSubtitle || row?.yes_sub_title || row?.subtitle || raw?.yes_sub_title || "",
  ).trim();
  const noSub = String(row?.noSubtitle || row?.no_sub_title || raw?.no_sub_title || "").trim();
  const eventTitleRaw = String(row?.eventTitle || row?.event_title || "").trim();
  const eventTitle = eventTitleRaw && !isGenericKalshiSeriesTitle(eventTitleRaw) ? eventTitleRaw : "";
  const seriesTitle = String(row?.seriesTitle || row?.series_title || "").trim();
  const seriesTicker = String(row?.seriesTicker || row?.series_ticker || raw?.series_ticker || "")
    .trim()
    .toUpperCase();
  const rawTitle = String(row?.title || "").trim();
  const winMatchup = matchupFromKalshiWinLabels(yesSub, noSub);
  const leagueHint = leagueFromSeriesHints(seriesTitle, seriesTicker);

  // Prefer real event/matchup; never promote generic "NBA Game" or "Utah wins" alone.
  let question = "";
  if (rawTitle && eventTitle && rawTitle.includes(" — ")) {
    question = rawTitle; // already "Matchup — outcome" from composeKalshiFeaturedTitle
  } else if (eventTitle) {
    question = eventTitle;
  } else if (winMatchup) {
    question = leagueHint ? `${leagueHint}: ${winMatchup}` : winMatchup;
  } else if (rawTitle && rawTitle !== yesSub && !isGenericKalshiSeriesTitle(rawTitle)) {
    question = rawTitle;
  } else if (seriesTitle && !isGenericKalshiSeriesTitle(seriesTitle)) {
    question = seriesTitle;
  } else {
    question = yesSub || rawTitle || ticker;
  }

  const last = toNum(row?.lastPriceDollars ?? row?.last_price_dollars);
  const tags = normalizeTags(row?.tags);
  const category = String(row?.category || "").trim();
  if (category && !tags.includes(category.toLowerCase())) tags.push(category.toLowerCase());
  if (leagueHint && !tags.some((tag) => tag.toLowerCase() === leagueHint.toLowerCase())) {
    tags.push(leagueHint);
  } else if (seriesTitle && !isGenericKalshiSeriesTitle(seriesTitle) && seriesTitle.length <= 24) {
    if (!tags.some((tag) => tag.toLowerCase() === seriesTitle.toLowerCase())) tags.push(seriesTitle);
  }
  const icon =
    String(
      row?.imageUrl ||
        row?.image ||
        row?.featured_image_url ||
        raw?.image_url ||
        raw?.featured_image_url ||
        "",
    ).trim() || "/landing/logos/kalshi.png";
  const base = blankBrowse(ticker);
  /** @type {DualVenueBrowseMarket} */
  return {
    ...base,
    id: warRoomMarketId("kalshi", ticker),
    venue: "kalshi",
    venueMarketId: ticker,
    ticker,
    seriesTicker: seriesTicker || undefined,
    seriesTitle: seriesTitle || undefined,
    question,
    slug: ticker.toLowerCase(),
    eventTitle: eventTitle || (winMatchup && winMatchup !== question ? winMatchup : "") || "",
    icon,
    tags,
    tokenIds: [],
    outcomes: yesSub ? [yesSub, noSub || `Not ${yesSub}`] : ["Yes", "No"],
    prices: last != null ? [last, 1 - last] : [],
    endAt: toMs(row?.closeTime || row?.close_time),
    volume24h: toNum(row?.volume24h ?? row?.volume_24h ?? raw?.volume_24h_fp),
    volume: toNum(row?.volume ?? raw?.volume_fp),
    liquidity: toNum(
      row?.liquidity ?? row?.liquidity_dollars ?? raw?.liquidity_dollars ?? raw?.liquidity,
    ),
    openInterest: toNum(
      row?.openInterest ?? row?.open_interest_fp ?? raw?.open_interest_fp ?? raw?.open_interest,
    ),
    bestBid: toNum(row?.bestBid ?? row?.yes_bid_dollars ?? raw?.yes_bid_dollars ?? raw?.yes_bid),
    bestAsk: toNum(row?.bestAsk ?? row?.yes_ask_dollars ?? raw?.yes_ask_dollars ?? raw?.yes_ask),
    closed: String(row?.status || "").toLowerCase() === "closed",
    raw: row,
  };
}

/**
 * Card depth metric: liquidity → open interest → bid/ask spread.
 * Label matches whichever field is shown.
 *
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {{
 *   kind: "liquidity" | "openInterest" | "spread";
 *   label: string;
 *   value: number | null;
 * }}
 */
export function marketCardDepthMetric(market) {
  const liquidity = toNum(market?.liquidity);
  if (liquidity != null && liquidity > 0) {
    return { kind: "liquidity", label: "Liquidity", value: liquidity };
  }
  const openInterest = toNum(market?.openInterest ?? market?.open_interest);
  if (openInterest != null && openInterest > 0) {
    return { kind: "openInterest", label: "Open interest", value: openInterest };
  }
  const bid = toNum(market?.bestBid);
  const ask = toNum(market?.bestAsk);
  if (bid != null && ask != null && ask >= bid) {
    return { kind: "spread", label: "Spread", value: ask - bid };
  }
  return { kind: "liquidity", label: "Liquidity", value: null };
}

const LEAGUE_TAG_RE =
  /^(nba|nfl|mlb|nhl|ncaaf|ncaab|ncaaw|mls|wnba|ufc|pga|atp|wta|epl|ucl|soccer|football|basketball|hockey|baseball)$/i;

/**
 * Card heading prefers event/matchup + league; outcome (e.g. "Utah wins") stays secondary.
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {{ heading: string, outcome: string, league: string }}
 */
export function marketCardTitleParts(market) {
  const question = String(market?.question || market?.slug || "").trim();
  const eventTitleRaw = String(market?.eventTitle || "").trim();
  const eventTitle = eventTitleRaw && !isGenericKalshiSeriesTitle(eventTitleRaw) ? eventTitleRaw : "";
  const seriesTitle = String(market?.seriesTitle || "").trim();
  const firstOutcome = String(market?.outcomes?.[0] || "").trim();
  const secondOutcome = String(market?.outcomes?.[1] || "").trim();
  const tags = Array.isArray(market?.tags) ? market.tags.map((tag) => String(tag || "").trim()).filter(Boolean) : [];
  const winMatchup = matchupFromKalshiWinLabels(firstOutcome, secondOutcome);
  const leagueFromSeries = leagueFromSeriesHints(seriesTitle, market?.seriesTicker);

  let league = "";
  for (const tag of tags) {
    if (LEAGUE_TAG_RE.test(tag)) {
      league = tag.toUpperCase() === tag ? tag : tag.toUpperCase();
      break;
    }
  }
  if (!league && leagueFromSeries) league = leagueFromSeries;
  if (!league && seriesTitle && seriesTitle.length <= 12 && LEAGUE_TAG_RE.test(seriesTitle)) {
    league = seriesTitle.toUpperCase();
  }

  /** @param {string} text */
  const looksLikeOutcome = (text) => {
    const q = String(text || "").trim();
    if (!q) return true;
    if (isGenericKalshiSeriesTitle(q)) return true;
    if (/\bvs\.?\b/i.test(q)) return false;
    if (q.includes(" — ")) return false;
    if (/^[A-Z]{2,5}:\s+.+\s+vs\s+/i.test(q)) return false;
    if (/\b(wins?|beat|cover|over|under|spread|moneyline)\b/i.test(q) && q.length < 72) return true;
    if (eventTitle && q.toLowerCase() !== eventTitle.toLowerCase() && q.length < 48) return true;
    return false;
  };

  let heading = "";
  let outcome = "";

  if (question.includes(" — ")) {
    const [left, ...rest] = question.split(" — ");
    heading = left.trim();
    outcome = rest.join(" — ").trim();
  } else if (eventTitle && looksLikeOutcome(question)) {
    heading = eventTitle;
    outcome = question && question.toLowerCase() !== eventTitle.toLowerCase() ? question : firstOutcome;
  } else if (eventTitle && question && question.toLowerCase() !== eventTitle.toLowerCase()) {
    heading = eventTitle;
    outcome = firstOutcome && !/^yes$/i.test(firstOutcome) ? firstOutcome : question;
  } else if (winMatchup && (looksLikeOutcome(question) || isGenericKalshiSeriesTitle(question))) {
    heading = league ? `${league}: ${winMatchup}` : winMatchup;
    outcome = firstOutcome && !/^yes$/i.test(firstOutcome) ? firstOutcome : "";
  } else {
    heading = eventTitle || (isGenericKalshiSeriesTitle(question) ? winMatchup : "") || question || seriesTitle;
    if (firstOutcome && !/^yes$/i.test(firstOutcome) && firstOutcome.toLowerCase() !== heading.toLowerCase()) {
      outcome = firstOutcome;
    }
  }

  if (!heading || isGenericKalshiSeriesTitle(heading)) {
    heading = winMatchup || question || seriesTitle || "Market";
    if (isGenericKalshiSeriesTitle(heading) && winMatchup) heading = winMatchup;
  }
  // Prefer "NBA: Team vs Team" when league is known and heading is bare matchup.
  if (league && /\bvs\.?\b/i.test(heading) && !heading.toLowerCase().includes(league.toLowerCase())) {
    if (!/^[A-Z]{2,5}:\s+/i.test(heading)) heading = `${league}: ${heading}`;
  } else if (league && !heading.toLowerCase().includes(league.toLowerCase()) && !/\bvs\.?\b/i.test(heading)) {
    heading = `${heading} · ${league}`;
  }
  if (outcome && outcome.toLowerCase() === heading.toLowerCase()) outcome = "";

  // Recognize sports aliases and show canonical dictionary names when resolved.
  const sportsMeta = {
    title: heading || question,
    question,
    eventTitle,
    seriesTicker: market?.seriesTicker || market?.ticker,
    ticker: market?.ticker,
    outcomes: market?.outcomes,
    tags,
    sport: market?.raw?.sport || market?.raw?.league,
  };
  const sportsLabel = canonicalSportsMarketLabel(sportsMeta, {
    venue: market?.venue === "kalshi" || market?.venue === "polymarket" ? market.venue : undefined,
  });
  const competitionId = sportsLabel.competitionId;
  heading = canonicalizeSportsText(heading, { competitionId });
  outcome = canonicalizeSportsText(outcome, { competitionId });
  if ((!heading || isGenericKalshiSeriesTitle(heading)) && sportsLabel.canonical && sportsLabel.label) {
    heading = sportsLabel.label;
  }

  return { heading, outcome, league };
}

/**
 * Fair dual-venue ranking: reserve ~half the cap per venue on volume-ish feeds
 * so Polymarket USD volume does not wipe Kalshi (same idea as War Room desk).
 * @param {DualVenueBrowseMarket[]} markets
 * @param {number} cap
 * @param {string} [feedId]
 */
export function rankDualVenueExploreMarkets(markets, cap, feedId = "tradable") {
  const take = Math.max(1, Math.floor(Number(cap) || 1));
  const feed = normalizeExploreFeed(feedId);
  const sorted = [...(markets || [])].sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1));
  if (feed !== "tradable" && feed !== "volume" && feed !== "liquidity") {
    return sorted.slice(0, take);
  }
  const kalshi = [];
  const polymarket = [];
  for (const market of sorted) {
    if (market.venue === "kalshi") kalshi.push(market);
    else if (market.venue === "polymarket") polymarket.push(market);
  }
  if (!kalshi.length || !polymarket.length) return sorted.slice(0, take);

  const reserved = Math.max(1, Math.floor(take / 2));
  const out = [];
  const seen = new Set();
  for (const market of [...kalshi.slice(0, reserved), ...polymarket.slice(0, reserved)]) {
    if (seen.has(market.id)) continue;
    seen.add(market.id);
    out.push(market);
  }
  for (const market of sorted) {
    if (out.length >= take) break;
    if (seen.has(market.id)) continue;
    seen.add(market.id);
    out.push(market);
  }
  return out.sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1));
}

/**
 * Interleave venues for a readable dual-venue list after ranking.
 * @param {DualVenueBrowseMarket[]} markets
 */
export function interleaveDualVenueMarkets(markets) {
  const kalshi = [];
  const polymarket = [];
  for (const market of markets || []) {
    if (market.venue === "kalshi") kalshi.push(market);
    else polymarket.push(market);
  }
  const out = [];
  const n = Math.max(kalshi.length, polymarket.length);
  for (let i = 0; i < n; i += 1) {
    if (polymarket[i]) out.push(polymarket[i]);
    if (kalshi[i]) out.push(kalshi[i]);
  }
  return out;
}

/**
 * @param {DualVenueBrowseMarket[]} markets
 * @param {string} [categoryId]
 */
export function filterDualVenueByCategory(markets, categoryId) {
  const id = normalizeCategory(categoryId);
  if (!id) return markets || [];
  return (markets || []).filter((market) =>
    matchesCategory({
      tags: market.tags,
      title: market.question,
      category: market.raw?.category,
      seriesTicker: market.seriesTicker,
    }, id),
  );
}

export function kalshiCategoriesForExploreCategory(categoryId) {
  return kalshiSeriesCategoriesForWarRoom(categoryId);
}

/** Stable key for browse views (cards/table/calendar). */
export function dualVenueMarketKey(market) {
  return String(market?.id || market?.conditionId || "").trim();
}

/**
 * Polymarket public-search suggestion → zero or more dual browse rows
 * (markets under an event expand; bare events/markets become rows).
 * @param {Record<string, unknown>} suggestion
 * @returns {DualVenueBrowseMarket[]}
 */
export function dualVenueFromPolymarketSearchSuggestion(suggestion) {
  if (!suggestion || typeof suggestion !== "object") return [];
  const entity = String(suggestion.entity || "").trim();
  if (entity === "profile" || entity === "tag") return [];
  const raw =
    suggestion.raw && typeof suggestion.raw === "object"
      ? /** @type {Record<string, unknown>} */ (suggestion.raw)
      : {};

  if (entity === "event") {
    const nested = Array.isArray(raw.markets) ? raw.markets : [];
    const fromNested = nested
      .map((market) => {
        if (!market || typeof market !== "object") return null;
        const row = /** @type {Record<string, unknown>} */ (market);
        return dualVenueFromPolymarketFeatured({
          ...row,
          conditionId: row.conditionId || row.condition_id || row.id,
          title: row.question || row.title || suggestion.title,
          eventTitle: suggestion.title || raw.title,
          slug: row.slug,
          volume24h: row.volume24hr ?? row.volume24h ?? suggestion.volume24hr,
          volume: row.volume ?? suggestion.volume,
          closed: row.closed ?? suggestion.closed,
          outcomes: row.outcomes,
          clobTokenIds: row.clobTokenIds || row.clob_token_ids,
          tokenIds: row.tokenIds,
        });
      })
      .filter(Boolean);
    if (fromNested.length) return fromNested;
  }

  const conditionId = String(
    suggestion.conditionId ||
      raw.conditionId ||
      raw.condition_id ||
      (entity === "market" ? suggestion.id || raw.id : "") ||
      "",
  ).trim();
  const slug = String(suggestion.slug || raw.slug || "").trim();
  const id = conditionId || slug || String(suggestion.id || "").trim();
  if (!id) return [];

  const market = dualVenueFromPolymarketFeatured({
    conditionId: conditionId || id,
    id: suggestion.id || raw.id,
    slug,
    title: suggestion.title || raw.question || raw.title,
    question: suggestion.title || raw.question || raw.title,
    eventTitle: suggestion.parentEventSlug || raw.eventTitle || "",
    volume24h: suggestion.volume24hr ?? raw.volume24hr ?? raw.volume24h,
    volume: suggestion.volume ?? raw.volume,
    closed: suggestion.closed ?? raw.closed,
    outcomes: raw.outcomes,
    clobTokenIds: raw.clobTokenIds || raw.clob_token_ids,
    tokenIds: raw.tokenIds,
    tags: suggestion.tagLabels || raw.tags,
  });
  if (!market) return [];
  if (entity === "event" && !conditionId) {
    market.raw = { ...market.raw, searchEntity: "event" };
  }
  return [market];
}

/**
 * Kalshi embedding-search hit → dual browse rows (nested markets, else series/event).
 * @param {Record<string, unknown>} suggestion
 * @returns {DualVenueBrowseMarket[]}
 */
export function dualVenueFromKalshiEmbeddingSuggestion(suggestion) {
  if (!suggestion || typeof suggestion !== "object") return [];
  const seriesTicker = String(suggestion.ticker || suggestion.series_ticker || "").trim().toUpperCase();
  const eventTicker = String(suggestion.eventTicker || suggestion.event_ticker || "").trim().toUpperCase();
  const seriesTitle = String(suggestion.title || suggestion.series_title || "").trim();
  const eventTitle = String(
    suggestion.raw?.event_title || suggestion.event_title || eventTicker || "",
  ).trim();
  const category = String(suggestion.category || "").trim();
  const markets = Array.isArray(suggestion.markets) ? suggestion.markets : [];

  const fromNested = markets
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = /** @type {Record<string, unknown>} */ (item);
      const ticker = String(row.ticker || row.market_ticker || "").trim().toUpperCase();
      if (!ticker) return null;
      return dualVenueFromKalshiFeatured({
        ticker,
        title: row.title || eventTitle || seriesTitle || ticker,
        yesSubtitle: row.yes_subtitle || row.yes_sub_title,
        eventTitle: eventTitle || seriesTitle,
        seriesTitle,
        seriesTicker,
        category,
        lastPriceDollars: row.last_price_dollars,
        volume: row.volume,
        closeTime: row.close_ts || row.close_time,
        status: row.result ? "closed" : row.status,
        tags: category ? [category] : [],
      });
    })
    .filter(Boolean);
  if (fromNested.length) return fromNested;

  const ticker = eventTicker || seriesTicker;
  if (!ticker) return [];
  const market = dualVenueFromKalshiFeatured({
    ticker,
    title: seriesTitle || eventTitle || ticker,
    eventTitle: eventTitle || seriesTitle,
    seriesTicker: seriesTicker || undefined,
    category,
    tags: category ? [category] : [],
  });
  return market ? [market] : [];
}

/**
 * Merge Polymarket + Kalshi NL hits into one dual-venue list.
 * @param {{
 *   polySuggestions?: Record<string, unknown>[];
 *   kalshiSuggestions?: Record<string, unknown>[];
 *   limit?: number;
 * }} args
 * @returns {DualVenueBrowseMarket[]}
 */
export function dualVenueMarketsFromNlSearch({
  polySuggestions = [],
  kalshiSuggestions = [],
  limit = 48,
} = {}) {
  const poly = [];
  for (const suggestion of polySuggestions || []) {
    poly.push(...dualVenueFromPolymarketSearchSuggestion(suggestion));
  }
  const kalshi = [];
  for (const suggestion of kalshiSuggestions || []) {
    kalshi.push(...dualVenueFromKalshiEmbeddingSuggestion(suggestion));
  }
  const seen = new Set();
  const deduped = [];
  for (const market of [...poly, ...kalshi]) {
    const key = dualVenueMarketKey(market);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(market);
  }
  const take = Math.max(1, Math.floor(Number(limit) || 48));
  return interleaveDualVenueMarkets(deduped.slice(0, take * 2)).slice(0, take);
}
