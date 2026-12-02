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
    return {
      venue: "kalshi",
      ticker,
      title: String(payload?.title || payload?.yesSubtitle || ticker).trim(),
      label: String(payload?.title || payload?.yesSubtitle || ticker).trim().slice(0, 80),
      eventTitle: String(payload?.eventTitle || "").trim(),
      seriesTicker: String(payload?.seriesTicker || "").trim(),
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
