import { polymarketPickFromSuggestion } from "@/components/dashboardComposer/polymarketLiveBuild";
import {
  polymarketRealtimeMarketFromSuggestion,
  polymarketRealtimeMarketsFromEventSuggestion,
} from "@/lib/polymarketLive/polymarketRealtimeCompose";

/**
 * Normalize a selected counterpart market for join + save-and-run.
 * @param {"kalshi" | "polymarket"} venue
 * @param {Record<string, unknown>} payload
 */
export function normalizeCrossVenueMatch(venue, payload) {
  if (venue === "kalshi") {
    const ticker = String(payload?.ticker || payload?.marketTicker || "").trim();
    if (!ticker) return null;
    const yesSubtitle = String(
      payload?.yesSubtitle || payload?.yes_sub_title || "",
    ).trim();
    const eventTitle = String(
      payload?.eventTitle || payload?.event_title || payload?.suggestionTitle || "",
    ).trim();
    return {
      venue: "kalshi",
      ticker,
      title: String(payload?.title || yesSubtitle || eventTitle || ticker).trim(),
      label: String(payload?.title || yesSubtitle || eventTitle || ticker).trim().slice(0, 80),
      eventTitle,
      seriesTicker: String(payload?.seriesTicker || "").trim(),
      seriesTitle: String(payload?.seriesTitle || "").trim(),
      yesSubtitle: yesSubtitle || undefined,
      noSubtitle: String(payload?.noSubtitle || payload?.no_sub_title || "").trim() || undefined,
      openTime: payload?.openTime || payload?.open_time,
      closeTime: payload?.closeTime || payload?.close_time,
      status: payload?.status,
      rules: String(payload?.rules || payload?.rules_primary || "").trim(),
    };
  }
  const market = payload?.market || payload;
  const pick =
    payload?.pick ||
    (market
      ? {
          id: `market:${String(market.conditionId || market.condition_id || market.slug || market.id || "").trim()}`,
          kind: "market",
          entityId: /^\d+$/.test(String(market.entityId || market.id || "").trim())
            ? String(market.entityId || market.id || "").trim()
            : "",
          slug: String(market.slug || "").trim(),
          title: String(market.title || market.question || market.slug || "").trim(),
          label: String(market.title || market.question || market.slug || "").trim().slice(0, 80),
          conditionId: String(
            market.conditionId || market.condition_id || market.venueMarketId || "",
          ).trim(),
          tokenIds: Array.isArray(market.tokenIds)
            ? market.tokenIds.map(String)
            : Array.isArray(market.clobTokenIds)
              ? market.clobTokenIds.map(String)
              : [],
          outcomes: Array.isArray(market.outcomes) ? market.outcomes.map(String) : [],
          eventTitle: String(market.eventTitle || market.event_title || "").trim(),
          openTime: market.openTime || market.open_time || market.startDate,
          closeTime: market.closeTime || market.close_time || market.endDate || market.endDateIso,
          openMs: market.openMs,
          closeMs: market.closeMs,
        }
      : null);
  if (!pick?.conditionId && !pick?.slug && !pick?.entityId && !(pick?.tokenIds || []).length) return null;
  return {
    venue: "polymarket",
    title: pick.title,
    label: pick.label,
    conditionId: pick.conditionId,
    slug: pick.slug,
    key: String(pick.conditionId || pick.entityId || pick.slug || pick.id || "").trim(),
    eventTitle: String(pick.eventTitle || market?.eventTitle || "").trim(),
    openTime: pick.openTime || market?.openTime || market?.startDate,
    closeTime: pick.closeTime || market?.closeTime || market?.endDate || market?.endDateIso,
    outcomes: Array.isArray(pick.outcomes) ? pick.outcomes : [],
    pick,
    rules: String(payload?.rules || market?.description || "").trim(),
  };
}

/**
 * Manual PolymarketLiveSearch pick → normalized cross-venue match.
 * Events expand to the first nested open market (e.g. Texans vs Steelers).
 */
export function normalizePolymarketManualSuggestion(suggestion) {
  if (!suggestion || suggestion.entity === "profile" || suggestion.entity === "tag") return null;
  if (suggestion.entity === "event") {
    const nested = polymarketRealtimeMarketsFromEventSuggestion(suggestion);
    if (nested[0]) return normalizeCrossVenueMatch("polymarket", { market: nested[0] });
  }
  const market = polymarketRealtimeMarketFromSuggestion(suggestion);
  if (market) return normalizeCrossVenueMatch("polymarket", { market });
  const pick = polymarketPickFromSuggestion(suggestion);
  if (pick?.kind === "market" || pick?.kind === "event") {
    return normalizeCrossVenueMatch("polymarket", { pick });
  }
  return null;
}
