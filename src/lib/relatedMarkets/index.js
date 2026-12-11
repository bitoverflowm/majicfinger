import { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
import { mapPool } from "@/lib/relatedMarkets/mapPool";
import { fetchPolymarketRelatedMarkets } from "@/lib/relatedMarkets/polymarketRelated";
import { relatedMarketSeedKey } from "@/lib/relatedMarkets/seedIdentity";
import { listVisibleRelatedMarketSeeds } from "@/lib/relatedMarkets/seedFromBlock";

/** Keep fan-out gentle so Kalshi/Polymarket rate limits stay happy. */
const RELATED_FETCH_CONCURRENCY = 2;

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

function emptyResult(seed, extra = {}) {
  return {
    key: relatedMarketSeedKey(seed),
    seed,
    sameOccurrence: [],
    broader: [],
    meta: { venue: seed.venue },
    status: "pending",
    ...extra,
  };
}

/**
 * Stream related markets for every distinct market on the current canvas tab.
 * Calls onSeeds immediately, then onResult as each seed finishes (progressive UI).
 *
 * @param {{ selectedId?: string | null, blocks?: object[] | null }} canvas
 * @param {{
 *   signal?: AbortSignal,
 *   onSeeds?: (seeds: object[]) => void,
 *   onResult?: (row: object) => void,
 * }} [opts]
 */
export async function streamRelatedMarketsFromCanvas(canvas, opts = {}) {
  const signal = opts.signal;
  const seeds = listVisibleRelatedMarketSeeds(canvas);
  opts.onSeeds?.(seeds);

  const results = await mapPool(seeds, RELATED_FETCH_CONCURRENCY, async (seed) => {
    const key = relatedMarketSeedKey(seed);
    opts.onResult?.(emptyResult(seed, { status: "loading", key }));
    try {
      const fetched =
        seed.venue === "kalshi"
          ? await fetchKalshiRelatedMarkets({ ...seed, signal })
          : await fetchPolymarketRelatedMarkets({ ...seed, signal });
      const row = {
        key,
        seed,
        sameOccurrence: fetched.sameOccurrence || [],
        broader: fetched.broader || [],
        meta: fetched.meta || { venue: seed.venue },
        status: "ready",
      };
      opts.onResult?.(row);
      return row;
    } catch (err) {
      const row = emptyResult(seed, {
        key,
        status: "error",
        error: err instanceof Error ? err.message : String(err),
      });
      opts.onResult?.(row);
      return row;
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

/**
 * Load related markets for every distinct market visible on the current canvas tab.
 * Prefer streamRelatedMarketsFromCanvas for progressive UI.
 */
export async function fetchRelatedMarketsFromCanvas(canvas, opts = {}) {
  return streamRelatedMarketsFromCanvas(canvas, opts);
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
