import { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
import { fetchPolymarketRelatedMarkets } from "@/lib/relatedMarkets/polymarketRelated";
import {
  pickRelatedMarketsBlockForVenue,
  relatedMarketSeedFromBlock,
} from "@/lib/relatedMarkets/seedFromBlock";

/**
 * Fetch related markets for one venue seed.
 * @param {{
 *   venue: "kalshi" | "polymarket",
 *   kalshiTicker?: string,
 *   eventTicker?: string,
 *   seriesTicker?: string,
 *   polymarketId?: string,
 *   slug?: string,
 *   conditionId?: string,
 *   token?: string,
 *   eventId?: string,
 *   signal?: AbortSignal,
 * }} seed
 */
export async function fetchRelatedMarketsForVenue(seed) {
  const venue = String(seed?.venue || "").toLowerCase();
  if (venue === "kalshi") return fetchKalshiRelatedMarkets(seed);
  if (venue === "polymarket") return fetchPolymarketRelatedMarkets(seed);
  throw new Error("Related markets need a Kalshi or Polymarket seed.");
}

/**
 * Load both venue tabs from dashboard canvas blocks.
 * Each tab uses that venue's own market metadata — no new cross-venue matching.
 *
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 * @param {{ signal?: AbortSignal }} [opts]
 */
export async function fetchRelatedMarketsFromCanvas(canvas, opts = {}) {
  const signal = opts.signal;
  /** @type {Record<string, { sameOccurrence: object[], broader: object[], meta: object, seed?: object | null, error?: string }>} */
  const byVenue = {};

  await Promise.all(
    (["kalshi", "polymarket"]).map(async (venue) => {
      const block = pickRelatedMarketsBlockForVenue(canvas, venue);
      const seed = block ? relatedMarketSeedFromBlock(block) : null;
      if (!seed) {
        byVenue[venue] = {
          sameOccurrence: [],
          broader: [],
          meta: { venue, unavailable: true },
          seed: null,
          error:
            venue === "kalshi"
              ? "Add a Kalshi market to this dashboard to load Kalshi related markets."
              : "Add a Polymarket market to this dashboard to load Polymarket related markets.",
        };
        return;
      }
      try {
        const result =
          venue === "kalshi"
            ? await fetchKalshiRelatedMarkets({ ...seed, signal })
            : await fetchPolymarketRelatedMarkets({ ...seed, signal });
        byVenue[venue] = { ...result, seed };
      } catch (err) {
        byVenue[venue] = {
          sameOccurrence: [],
          broader: [],
          meta: { venue },
          seed,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );

  return byVenue;
}

export {
  relatedMarketSeedFromBlock,
  pickRelatedMarketsBlock,
  pickRelatedMarketsBlockForVenue,
} from "@/lib/relatedMarkets/seedFromBlock";
export { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
export { fetchPolymarketRelatedMarkets } from "@/lib/relatedMarkets/polymarketRelated";
