/**
 * Build / refresh the durable War Room desk archive.
 *
 * Full mode: live featured sources + full Kalshi tradable + full Polymarket tradable.
 * Delta mode: reuse prior markets, merge in featured/new/trending pulls + activity.
 *
 * Never truncates the tradable set for speed — DESKTOP_POINT_CAP still applies only
 * at map/rail display time in getWarRoomSnapshot.
 */

import {
  fetchKalshiLiveFeaturedMarkets,
  fetchKalshiLiveTradableMarkets,
} from "@/lib/kalshiLive/fetchKalshiLiveFeaturedMarkets";
import {
  fetchPolymarketLiveFeaturedMarkets,
  fetchPolymarketMarketsByExploreFeed,
} from "@/lib/polymarketLive/fetchPolymarketLiveFeaturedMarkets";
import { fetchLiveWarRoomSources, fromKalshiFeatured, fromPolymarketFeatured } from "./adapters";
import { ARCHIVE_TRADABLE_LIMIT } from "./constants";
import { readLatestDeskArchive, writeDeskArchive } from "./archiveStore";
import { writeDurableMemo } from "./durableMemo";

function isoNow() {
  return new Date().toISOString();
}

/**
 * @param {Array<Record<string, unknown>>} markets
 * @param {Record<string, unknown>} market
 */
function upsertMarket(markets, market) {
  if (!market?.id) return;
  const idx = markets.findIndex((row) => row.id === market.id);
  if (idx >= 0) markets[idx] = market;
  else markets.push(market);
}

/**
 * @param {"full" | "delta"} mode
 */
export async function refreshWarRoomDeskArchive(mode = "full") {
  const observedTs = isoNow();
  const previous = await readLatestDeskArchive({ maxAgeMs: 0 });
  const previousIds = (previous?.markets || []).map((m) => String(m.id || "")).filter(Boolean);

  /** @type {Array<Record<string, unknown>>} */
  let markets = mode === "delta" && previous?.markets?.length ? [...previous.markets] : [];
  /** @type {Array<Record<string, unknown>>} */
  let signals = mode === "delta" && previous?.signals?.length ? [...previous.signals] : [];
  /** @type {Array<Record<string, unknown>>} */
  let links = mode === "delta" && previous?.links?.length ? [...previous.links] : [];
  /** @type {Array<Record<string, unknown>>} */
  let activity = [];
  let featuredMarketId = previous?.featuredMarketId || null;
  /** @type {Record<string, unknown>} */
  let freshness = previous?.freshness || {};

  // Always pull the live featured desk (weather/NWS/poly/kalshi seeds + activity).
  try {
    const live = await fetchLiveWarRoomSources();
    freshness = { ...freshness, ...(live.freshness || {}) };
    if (live.featuredMarketId) featuredMarketId = live.featuredMarketId;
    for (const market of live.markets || []) upsertMarket(markets, market);
    if (Array.isArray(live.signals)) {
      signals = mode === "full" ? [...live.signals] : [...signals, ...live.signals];
    }
    if (Array.isArray(live.links)) {
      links = mode === "full" ? [...live.links] : [...links, ...live.links];
    }
    if (Array.isArray(live.activity)) activity = live.activity;
  } catch (err) {
    freshness = {
      ...freshness,
      live: {
        asOf: observedTs,
        status: "error",
        ageMs: 0,
        error: err instanceof Error ? err.message : String(err),
      },
    };
  }

  // Full tradable pulls use API max (ARCHIVE_TRADABLE_LIMIT), not DESKTOP_POINT_CAP —
  // display slicing stays in getWarRoomSnapshot; the durable desk keeps the fuller pool.
  const tradableLimit = ARCHIVE_TRADABLE_LIMIT;

  if (mode === "full") {
    const [kalshiRows, polyRows] = await Promise.all([
      fetchKalshiLiveTradableMarkets({ limit: tradableLimit, wait: true }).catch(() => []),
      fetchPolymarketMarketsByExploreFeed("tradable", { limit: tradableLimit }).catch(() => []),
    ]);
    for (const row of kalshiRows || []) {
      const mapped = fromKalshiFeatured(row, observedTs);
      if (mapped?.market) upsertMarket(markets, mapped.market);
    }
    for (const row of polyRows || []) {
      const mapped = fromPolymarketFeatured(row, observedTs);
      if (mapped?.market) upsertMarket(markets, mapped.market);
    }
  } else {
    // Delta: lighter “new” / featured / volume samples + any new tradable ids.
    const [kalshiFeat, polyFeat, polyNew, kalshiPartial] = await Promise.all([
      fetchKalshiLiveFeaturedMarkets({ limit: 48 }).catch(() => []),
      fetchPolymarketLiveFeaturedMarkets({ limit: 120 }).catch(() => []),
      fetchPolymarketMarketsByExploreFeed("new", { limit: 80 }).catch(() => []),
      fetchKalshiLiveTradableMarkets({ limit: tradableLimit, wait: false }).catch(() => []),
    ]);
    for (const row of [...(kalshiFeat || []), ...(kalshiPartial || [])]) {
      const mapped = fromKalshiFeatured(row, observedTs);
      if (mapped?.market) upsertMarket(markets, mapped.market);
    }
    for (const row of [...(polyFeat || []), ...(polyNew || [])]) {
      const mapped = fromPolymarketFeatured(row, observedTs);
      if (mapped?.market) upsertMarket(markets, mapped.market);
    }
    // Kick a background full Kalshi fill so delta runs still warm the pool.
    void fetchKalshiLiveTradableMarkets({ limit: tradableLimit, wait: true }).catch(() => {});
  }

  if (!markets.length && previous?.markets?.length) {
    markets = [...previous.markets];
  }

  if (!markets.length) {
    return { ok: false, reason: "empty", mode, marketCount: 0 };
  }

  // Warm durable boost pools (same keys hydrateInto serving boostMemo on cold start).
  try {
    writeDurableMemo("kalshi-feed:tradable", {
      at: Date.now(),
      markets: markets.filter((m) => m.venue === "kalshi"),
    });
    writeDurableMemo("poly-feed:tradable", {
      at: Date.now(),
      markets: markets.filter((m) => m.venue === "polymarket"),
    });
  } catch {
    /* ignore */
  }

  const saved = await writeDeskArchive({
    markets,
    signals,
    links,
    activity,
    freshness,
    featuredMarketId,
    asOf: observedTs,
    mode,
    source: "cron",
    previousIds,
  });

  return {
    ok: Boolean(saved?.ok),
    mode,
    marketCount: markets.length,
    addedCount: saved?.addedCount || 0,
    revision: saved?.revision,
    asOf: observedTs,
    memoryOnly: Boolean(saved?.memoryOnly),
    reason: saved?.reason,
  };
}
