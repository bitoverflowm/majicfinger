import { dedupeRelatedMarkets } from "@/lib/relatedMarkets/dedupe";
import { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
import { mapPool } from "@/lib/relatedMarkets/mapPool";
import {
  fetchPolymarketRelatedMarkets,
  isPolymarketTimeoutError,
} from "@/lib/relatedMarkets/polymarketRelated";
import {
  findSharedRelatedGroup,
  relatedMarketSeedKey,
  relatedRowHasReusableMarkets,
} from "@/lib/relatedMarkets/seedIdentity";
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

export { isPolymarketTimeoutError } from "@/lib/relatedMarkets/polymarketRelated";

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
 *   priorByKey?: Map<string, object>,
 *   onSeeds?: (seeds: object[]) => void,
 *   onResult?: (row: object) => void,
 * }} [opts]
 */
export async function streamRelatedMarketsFromCanvas(canvas, opts = {}) {
  const signal = opts.signal;
  const seeds = listVisibleRelatedMarketSeeds(canvas);
  opts.onSeeds?.(seeds);
  const priorByKey = opts.priorByKey instanceof Map ? opts.priorByKey : new Map();

  const results = await mapPool(seeds, RELATED_FETCH_CONCURRENCY, async (seed) => {
    const key = relatedMarketSeedKey(seed);

    // Keep an already-loaded similar set for this seed (new sheet on tab shouldn't refetch).
    const prior = priorByKey.get(key);
    if (relatedRowHasReusableMarkets(prior)) {
      const row = {
        ...prior,
        key,
        seed,
        sameOccurrence: dedupeRelatedMarkets(prior.sameOccurrence || []),
        broader: dedupeRelatedMarkets(prior.broader || []),
        status: "ready",
      };
      opts.onResult?.(row);
      return row;
    }

    // Clicked/placed market was already in another seed's similar list — reuse that group.
    const shared = findSharedRelatedGroup(seed, priorByKey);
    if (shared && relatedRowHasReusableMarkets(shared)) {
      const row = {
        key,
        seed,
        sameOccurrence: dedupeRelatedMarkets(shared.sameOccurrence || []),
        broader: dedupeRelatedMarkets(shared.broader || []),
        meta: { ...(shared.meta || {}), venue: seed.venue, reusedFrom: shared.key },
        status: "ready",
      };
      opts.onResult?.(row);
      return row;
    }

    opts.onResult?.(emptyResult(seed, { status: "loading", key }));

    const emitPartial = (partial, venue) => {
      opts.onResult?.({
        key,
        seed,
        sameOccurrence: dedupeRelatedMarkets(partial.sameOccurrence || []),
        broader: dedupeRelatedMarkets(partial.broader || []),
        meta: partial.meta || { venue },
        status: "partial",
      });
    };

    try {
      if (seed.venue === "kalshi") {
        const fetched = await fetchKalshiRelatedMarkets({
          ...seed,
          signal,
          onPartial: (partial) => emitPartial(partial, "kalshi"),
        });
        const row = {
          key,
          seed,
          sameOccurrence: dedupeRelatedMarkets(fetched.sameOccurrence || []),
          broader: dedupeRelatedMarkets(fetched.broader || []),
          meta: fetched.meta || { venue: seed.venue },
          status: "ready",
        };
        opts.onResult?.(row);
        return row;
      }

      const fetched = await fetchPolymarketRelatedMarkets({
        ...seed,
        signal,
        onPartial: (partial) => emitPartial(partial, "polymarket"),
      });
      const row = {
        key,
        seed,
        sameOccurrence: dedupeRelatedMarkets(fetched.sameOccurrence || []),
        broader: dedupeRelatedMarkets(fetched.broader || []),
        meta: fetched.meta || { venue: seed.venue },
        status: "ready",
      };
      opts.onResult?.(row);
      return row;
    } catch (err) {
      const timeout = seed.venue === "polymarket" && isPolymarketTimeoutError(err);
      const row = emptyResult(seed, {
        key,
        // Timeout isolates to this Polymarket seed only — Kalshi batch stays untouched.
        status: timeout ? "retry" : "error",
        error: err instanceof Error ? err.message : String(err),
        retryable: timeout,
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

export {
  relatedMarketSeedKey,
  relatedListedMarketKey,
  relatedIdentityAliases,
  buildOnDashboardAliasSet,
  isRelatedMarketOnDashboard,
  relatedSeedSetKey,
  mergeRelatedPanelRow,
  retainRelatedResultsForSeeds,
  findSharedRelatedGroup,
  relatedRowHasReusableMarkets,
} from "@/lib/relatedMarkets/seedIdentity";
export { dedupeRelatedMarkets } from "@/lib/relatedMarkets/dedupe";
export {
  relatedMarketSeedFromBlock,
  listVisibleRelatedMarketSeeds,
  pickRelatedMarketsBlock,
  pickRelatedMarketsBlockForVenue,
} from "@/lib/relatedMarkets/seedFromBlock";
export { fetchKalshiRelatedMarkets } from "@/lib/relatedMarkets/kalshiRelated";
export { fetchPolymarketRelatedMarkets } from "@/lib/relatedMarkets/polymarketRelated";
export { groupRelatedMarkets } from "@/lib/relatedMarkets/groupRelatedMarkets";
