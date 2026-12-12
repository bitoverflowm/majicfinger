/**
 * Thin adapter: Related panel row → DualVenueBrowseMarket for fast-track Explore/Match.
 * Hydrates missing Match/Place fields via the same live fetchers MatchStep already uses.
 */

import { ensurePolymarketMarketPick } from "@/components/dashboardComposer/polymarketLiveBuild";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import {
  dualVenueFromKalshiFeatured,
  dualVenueFromPolymarketFeatured,
} from "@/lib/markets/dualVenueExplore";
import { parseOutcomeList, parseTokenIdList } from "@/lib/polymarketLive/orderbooksCompose";

/**
 * @param {Record<string, unknown> | null | undefined} row
 * @param {{ signal?: AbortSignal }} [opts]
 * @returns {Promise<Record<string, unknown> | null>}
 */
export async function relatedMarketToExploreSeed(row, opts = {}) {
  const venue = String(row?.venue || "").toLowerCase();
  if (venue === "kalshi") return hydrateKalshiRelated(row, opts);
  if (venue === "polymarket") return hydratePolymarketRelated(row, opts);
  return null;
}

/**
 * @param {Record<string, unknown>} row
 * @param {{ signal?: AbortSignal }} opts
 */
async function hydrateKalshiRelated(row, opts) {
  const ticker = String(row?.ticker || row?.id || "").trim().toUpperCase();
  if (!ticker) return null;

  let live = null;
  try {
    live = await fetchKalshiLiveMarket({ marketTicker: ticker, signal: opts.signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    live = null;
  }

  const featured = {
    ticker,
    title: live?.title || row.title || ticker,
    eventTitle: live?.event_title || row.eventTitle || "",
    yesSubtitle: live?.yes_sub_title || row.yesSubtitle || row.yes_sub_title || "",
    noSubtitle: live?.no_sub_title || row.noSubtitle || row.no_sub_title || "",
    seriesTicker: live?.series_ticker || row.seriesTicker || "",
    seriesTitle: live?.series_title || row.seriesTitle || "",
    status: live?.status || row.status || "",
    lastPriceDollars: live?.last_price_dollars ?? null,
    yes_bid_dollars: live?.yes_bid_dollars ?? row.yesBid ?? null,
    yes_ask_dollars: live?.yes_ask_dollars ?? row.yesAsk ?? null,
    volume_24h: live?.volume_24h_fp ?? live?.volume_24h ?? null,
    volume: live?.volume_fp ?? live?.volume ?? null,
    liquidity_dollars: live?.liquidity_dollars ?? null,
    open_interest_fp: live?.open_interest_fp ?? null,
    close_time: live?.close_time || live?.expected_expiration_time || null,
    image_url: live?.image_url || live?.featured_image_url || null,
    raw: live || row,
  };

  const browse = dualVenueFromKalshiFeatured(featured);
  if (!browse) return null;
  return {
    ...browse,
    rules_primary: live?.rules_primary || live?.rules || undefined,
    openTime: live?.open_time || undefined,
    closeTime: live?.close_time || undefined,
  };
}

/**
 * @param {Record<string, unknown>} row
 * @param {{ signal?: AbortSignal }} opts
 */
async function hydratePolymarketRelated(row, opts) {
  const entityId = String(row?.id || row?.marketId || "").trim();
  const slug = String(row?.slug || "").trim();
  const conditionId = String(row?.conditionId || row?.condition_id || "").trim();
  if (!entityId && !slug && !conditionId) return null;

  const rowTokens = parseTokenIdList(row.tokenIds || row.clobTokenIds || row.clob_token_ids);
  const rowOutcomes = parseOutcomeList(row.outcomes || row.outcome);

  let pick = {
    entityId: entityId || undefined,
    slug: slug || undefined,
    conditionId: conditionId || undefined,
    title: String(row.title || row.question || "").trim() || undefined,
    tokenIds: rowTokens.length ? rowTokens : undefined,
    outcomes: rowOutcomes.length ? rowOutcomes : undefined,
  };

  // Related list rows often have Gamma id + slug but thin tokens — fill via live pick.
  if (!pick.tokenIds?.length || !pick.conditionId) {
    try {
      pick = await ensurePolymarketMarketPick(pick);
    } catch (err) {
      if (err?.name === "AbortError") throw err;
    }
  }

  const featured = {
    id: pick.entityId || entityId || pick.conditionId || conditionId,
    conditionId: pick.conditionId || conditionId,
    slug: pick.slug || slug,
    title: pick.title || row.title || row.question,
    question: pick.title || row.title || row.question,
    eventTitle: row.eventTitle || "",
    tokenIds: pick.tokenIds || rowTokens,
    clobTokenIds: pick.tokenIds || rowTokens,
    outcomes: pick.outcomes || rowOutcomes,
    imageUrl: pick.imageUrl || pick.icon || row.imageUrl,
    closed: row.closed === true,
    endDate: pick.endDate || row.endDate || null,
    volume: pick.volume ?? null,
    volume24h: pick.volume24h ?? null,
    liquidity: pick.liquidity ?? null,
  };

  const browse = dualVenueFromPolymarketFeatured(featured);
  if (!browse) {
    // dualVenueFromPolymarketFeatured requires a conditionId — fall back if we only have Gamma id.
    if (!featured.conditionId && !featured.id) return null;
    return {
      venue: "polymarket",
      id: featured.id,
      venueMarketId: featured.conditionId || featured.id,
      conditionId: featured.conditionId || "",
      slug: featured.slug,
      question: String(featured.question || featured.title || "").trim(),
      title: String(featured.title || featured.question || "").trim(),
      eventTitle: featured.eventTitle || "",
      tokenIds: Array.isArray(featured.tokenIds) ? featured.tokenIds.map(String) : [],
      outcomes: Array.isArray(featured.outcomes) ? featured.outcomes.map(String) : [],
      icon: featured.imageUrl || "/polymarket.png",
      closed: featured.closed === true,
      entityId: entityId || undefined,
    };
  }

  return {
    ...browse,
    conditionId: browse.venueMarketId || featured.conditionId,
    entityId: entityId || pick.entityId || undefined,
    eventTitle: featured.eventTitle || browse.eventTitle || "",
  };
}
