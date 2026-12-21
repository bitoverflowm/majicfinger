/**
 * Resolve MatchStep / Related stats-card market summary for one venue.
 * Shared by Kalshi vs Polymarket MatchStep and Related → Connect stats step.
 */

import { crossVenueSummaryMarketFromParts } from "@/components/dashboardComposer/crossVenueMarketSummaryData";
import {
  applyPersistedPolymarketPrimary,
  persistedPolymarketPrimaryLabel,
} from "@/components/dashboardComposer/crossVenueOutcomeAlign";
import { resolvePolymarketMarket } from "@/components/dashboardComposer/recipes/polymarketTradeHistorySource";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";

/**
 * @param {"kalshi" | "polymarket"} venue
 * @param {Record<string, unknown> | null | undefined} source
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ market: Record<string, unknown> | null, live: boolean }>}
 */
export async function resolveSummaryForVenue(venue, source, signal) {
  if (!source) return { market: null, live: false };
  if (venue === "polymarket") {
    // Capture primary before Gamma hydrate — resolved.outcomes list order is not stable.
    const preferredPrimary = persistedPolymarketPrimaryLabel(source);
    const base = applyPersistedPolymarketPrimary(
      crossVenueSummaryMarketFromParts({ venue: "polymarket", polyPick: source }),
      { ...source, firstOutcome: preferredPrimary || source.firstOutcome },
    );
    const conditionId = String(source.conditionId || source.condition_id || source.venueMarketId || "").trim();
    if (!conditionId) return { market: base, live: false };
    try {
      const resolved = await resolvePolymarketMarket(conditionId, signal);
      if (signal?.aborted || !resolved) return { market: base, live: false };
      const hydrated = crossVenueSummaryMarketFromParts({
        venue: "polymarket",
        polyPick: {
          ...source,
          ...resolved,
          title: resolved.title || source.title || source.question,
          eventTitle: resolved.subtitle || source.eventTitle,
          imageUrl: resolved.icon || source.imageUrl || source.icon,
          // Hint for applyPersistedPolymarketPrimary — do not trust Gamma outcomes[0].
          ...(preferredPrimary ? { firstOutcome: preferredPrimary } : {}),
        },
      });
      return {
        market: applyPersistedPolymarketPrimary(hydrated, {
          ...source,
          firstOutcome: preferredPrimary || source.firstOutcome,
          polyOutcome: preferredPrimary || source.polyOutcome,
        }),
        live: !resolved.closed,
      };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      return { market: base, live: false };
    }
  }

  const ticker = String(source.ticker || source.marketTicker || source.venueMarketId || "").trim();
  const base = crossVenueSummaryMarketFromParts({ venue: "kalshi", kalshiMeta: source });
  if (!ticker) return { market: base, live: false };

  // Connect's addLivePick may already have hydrated the market row (last_price_dollars,
  // etc.). Prefer that so Related stats clear the skeleton without a second round-trip
  // that can lose an AbortSignal race against the pick loading→ready update.
  if (kalshiSourceHasQuoteStats(source)) {
    return {
      market: base,
      live: String(source.status || "").toLowerCase() === "active",
    };
  }

  try {
    const raw = await fetchKalshiLiveMarket({ marketTicker: ticker, signal });
    if (signal?.aborted || !raw) return { market: base, live: false };
    return {
      market: crossVenueSummaryMarketFromParts({
        venue: "kalshi",
        kalshiMeta: {
          ...source,
          ...raw,
          ticker,
          title: source.title || raw.title || raw.yes_sub_title || ticker,
          eventTitle: source.eventTitle || raw.event_title,
          yes_sub_title: source.yesSubtitle || source.yes_sub_title || raw.yes_sub_title,
          no_sub_title: source.noSubtitle || source.no_sub_title || raw.no_sub_title,
          yesSubtitle: source.yesSubtitle || source.yes_sub_title || raw.yes_sub_title,
          noSubtitle: source.noSubtitle || source.no_sub_title || raw.no_sub_title,
          imageUrl: source.imageUrl || source.icon || raw.image_url,
        },
      }),
      live: String(raw.status || "").toLowerCase() === "active",
    };
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return { market: base, live: false };
  }
}

/** @param {Record<string, unknown>} source */
function kalshiSourceHasQuoteStats(source) {
  return (
    source.last_price_dollars != null ||
    source.lastPriceDollars != null ||
    source.lastPrice != null ||
    source.yes_bid_dollars != null ||
    source.yes_ask_dollars != null ||
    source.yes_bid != null ||
    source.yes_ask != null
  );
}
