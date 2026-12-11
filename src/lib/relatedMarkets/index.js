import { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
import { mapPool } from "@/lib/relatedMarkets/mapPool";
import { fetchPolymarketRelatedMarkets } from "@/lib/relatedMarkets/polymarketRelated";
import { relatedMarketSeedKey } from "@/lib/relatedMarkets/seedIdentity";
import { listVisibleRelatedMarketSeeds } from "@/lib/relatedMarkets/seedFromBlock";

const RELATED_FETCH_CONCURRENCY = 3;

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
 * Load related markets for every distinct market visible on the current canvas tab.
 * Each seed uses only its own venue API flow — no cross-venue matching, no one-seed picker.
 *
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 * @param {{ signal?: AbortSignal }} [opts]
 * @returns {Promise<{
 *   seeds: object[],
 *   results: Array<{
 *     key: string,
 *     seed: object,
 *     sameOccurrence: object[],
 *     broader: object[],
 *     meta: object,
 *     error?: string,
 *   }>,
 *   byVenue: { kalshi: object[], polymarket: object[] },
 * }>}
 */
export async function fetchRelatedMarketsFromCanvas(canvas, opts = {}) {
  const signal = opts.signal;
  const seeds = listVisibleRelatedMarketSeeds(canvas);

  const results = await mapPool(seeds, RELATED_FETCH_CONCURRENCY, async (seed) => {
    const key = relatedMarketSeedKey(seed);
    try {
      const fetched =
        seed.venue === "kalshi"
          ? await fetchKalshiRelatedMarkets({ ...seed, signal })
          : await fetchPolymarketRelatedMarkets({ ...seed, signal });
      return {
        key,
        seed,
        sameOccurrence: fetched.sameOccurrence || [],
        broader: fetched.broader || [],
        meta: fetched.meta || { venue: seed.venue },
      };
    } catch (err) {
      return {
        key,
        seed,
        sameOccurrence: [],
        broader: [],
        meta: { venue: seed.venue },
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  return {
    seeds,
    results,
    byVenue: {
      kalshi: results.filter((row) => row.seed?.venue === "kalshi"),
      polymarket: results.filter((row) => row.seed?.venue === "polymarket"),
    },
  };
}

export { relatedMarketSeedKey } from "@/lib/relatedMarkets/seedIdentity";
export {
  relatedMarketSeedFromBlock,
  listVisibleRelatedMarketSeeds,
  pickRelatedMarketsBlock,
  pickRelatedMarketsBlockForVenue,
} from "@/lib/relatedMarkets/seedFromBlock";
export { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
export { fetchPolymarketRelatedMarkets } from "@/lib/relatedMarkets/polymarketRelated";
