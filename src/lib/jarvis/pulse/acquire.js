import { PULSE_CAPS } from "./config.js";
import { candidateId, labeledVolumeSnapshotCandidate, newsCandidate, priceChangeCandidate } from "./candidates.js";

const memoryCache = new Map();
const CACHE_TTL_MS = 60_000;

function cacheGet(key) {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  memoryCache.set(key, { at: Date.now(), value });
}

export function resetPulseObservationCache() {
  memoryCache.clear();
}

/**
 * Shared observation acquisition. Reuses Lychee rank/list/news paths.
 * Does not treat a 24h field as interval volume for a shorter window.
 */
export async function acquirePulseObservations({
  window,
  prefs,
  actor,
  deps = {},
} = {}) {
  const asOf = window?.requestedEnd || new Date().toISOString();
  const coverage = {};
  const candidates = [];
  const venues = (prefs?.exchanges || []).length
    ? prefs.exchanges.map((row) => String(row.id || row.label).toLowerCase())
    : ["polymarket", "kalshi"];
  const wantPoly = venues.some((id) => id.includes("poly"));
  const wantKalshi = venues.some((id) => id.includes("kalshi"));

  if (Array.isArray(deps.fixtureCandidates)) {
    return {
      candidates: deps.fixtureCandidates,
      coverage: deps.fixtureCoverage || { fixture: { ok: true, asOf, source: "fixture" } },
      asOf,
      live: false,
    };
  }

  const requestedHours = Number(window?.lookbackHours) || 24;
  const snapshotHours = 24;

  async function pullRank(venue) {
    const cacheKey = `rank:${venue}:${snapshotHours}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
    const rankMarkets = deps.rankMarkets || (await import("../data/marketList.js")).rankMarkets;
    const attach = deps.attachPersistedRankDatasets || (await import("../data/rankPersist.js")).attachPersistedRankDatasets;
    const command = {
      capabilityId: "research.rank_markets",
      commandId: `pulse-rank-${venue}`,
      actor,
      args: {
        venue,
        windowHours: snapshotHours,
        metric: "window_volume",
        limit: Math.min(10, PULSE_CAPS.rowsPerDataset),
      },
    };
    const ranked = await rankMarkets(command, deps);
    const persisted = await attach(command, ranked, deps);
    cacheSet(cacheKey, persisted);
    return persisted;
  }

  if (wantPoly) {
    try {
      const result = await pullRank("polymarket");
      const block = [...(result?.data?.exact || []), ...(result?.data?.qualifiedAlternatives || [])].find((row) => row.venue === "polymarket")
        || result?.data?.exact?.[0];
      const rows = block?.rows || [];
      coverage.polymarket_volume = {
        ok: rows.length > 0,
        asOf,
        source: "polymarket.listMarkets.volume24hr",
        measuredWindowHours: 24,
        requestedWindowHours: requestedHours,
        label: requestedHours === 24 ? "24h volume snapshot" : "24h volume snapshot; not interval volume for the requested window",
        rowCount: rows.length,
        datasetId: block?.datasetId || "",
      };
      for (const row of rows) {
        const candidate = labeledVolumeSnapshotCandidate(row, { venue: "polymarket", windowHours: 24, asOf });
        if (candidate) {
          candidate.datasetRefs = block?.datasetId ? [block.datasetId] : [];
          candidate.snapshotOnly = requestedHours !== 24;
          candidates.push(candidate);
        }
        const change = priceChangeCandidate(row, { venue: "polymarket", asOf, field: "oneDayPriceChange" });
        if (change) candidates.push(change);
      }
    } catch (error) {
      coverage.polymarket_volume = { ok: false, asOf, error: String(error.message || error), source: "polymarket.listMarkets" };
    }
  }

  if (wantKalshi) {
    try {
      const result = await pullRank("kalshi");
      const block = [...(result?.data?.exact || []), ...(result?.data?.qualifiedAlternatives || [])].find((row) => row.venue === "kalshi")
        || result?.data?.qualifiedAlternatives?.[0]
        || result?.data?.exact?.[0];
      const rows = block?.rows || [];
      coverage.kalshi_volume = {
        ok: rows.length > 0,
        asOf,
        source: "kalshi.markets.volume_24h_fp",
        measuredWindowHours: 24,
        requestedWindowHours: requestedHours,
        label: `${block?.coverage?.note || "Kalshi 24h volume snapshot"}${requestedHours === 24 ? "" : "; 24h volume snapshot, not interval volume for the requested window"}`,
        rowCount: rows.length,
        datasetId: block?.datasetId || "",
        complete: block?.coverage?.complete !== false,
      };
      for (const row of rows) {
        const candidate = labeledVolumeSnapshotCandidate(row, { venue: "kalshi", windowHours: 24, asOf });
        if (candidate) {
          candidate.datasetRefs = block?.datasetId ? [block.datasetId] : [];
          candidate.snapshotOnly = requestedHours !== 24;
          candidates.push(candidate);
        }
      }
    } catch (error) {
      coverage.kalshi_volume = { ok: false, asOf, error: String(error.message || error), source: "kalshi.markets" };
    }
  }

  try {
    const getNewsPulseFeed = deps.getNewsPulseFeed || (await import("@/lib/newsPulse")).getNewsPulseFeed;
    const feed = await getNewsPulseFeed({ force: false });
    const demo = Boolean(feed?.demo) || String(process.env.NEWS_PULSE_DEMO || "") === "1";
    coverage.news = {
      ok: !demo && Array.isArray(feed?.items) && feed.items.length > 0 && !feed.error,
      asOf: feed?.as_of || asOf,
      source: "lychee.newsPulse",
      demo,
      error: Boolean(feed?.error),
    };
    if (!demo && !feed?.error) {
      for (const item of feed.items || []) {
        const candidate = newsCandidate({ ...item, demo: false }, { asOf });
        if (candidate) candidates.push(candidate);
      }
    }
  } catch (error) {
    coverage.news = { ok: false, asOf, error: String(error.message || error), source: "lychee.newsPulse" };
  }

  coverage.interval_volume = {
    ok: false,
    asOf,
    source: "trade_aggregate",
    requestedWindowHours: requestedHours,
    label:
      requestedHours === 24
        ? "24h snapshot fields are available; exact trade aggregation was not run in the automatic briefing."
        : "Requested window is not a supported list-market volume field. 24h snapshots are labeled alternatives, not interval volume.",
  };
  coverage.large_executions = {
    ok: false,
    asOf,
    source: "data.materialize",
    label: "Automatic Pulse does not run historical trade pulls. Ask Jarvis to materialize trades for a selected market.",
  };
  coverage.cross_venue = {
    ok: false,
    asOf,
    source: "rank_snapshot",
    label: "Rank snapshots do not include comparable last-trade or bid/ask prices for both venues. Cross-venue discrepancy is omitted rather than inferred.",
  };

  try {
    const listWatches = deps.listWatches || (await import("../platform/watchStore.js")).listWatches;
    const watches = actor?.userId ? await listWatches(actor.userId) : [];
    coverage.existing_research = { ok: true, asOf, source: "jarvis.watch", rowCount: watches.length };
    for (const watch of watches.slice(0, 8)) {
      if (watch.status && watch.status !== "active") continue;
      const title = String(watch.marketId || watch.ticker || watch.conditionId || watch.sourceIdentity || "Watched market");
      candidates.push({
        id: candidateId({ kind: "existing_research", venue: watch.venue, marketId: title, metric: "watch", windowStart: asOf }),
        kind: "existing_research",
        category: "watchlist",
        venue: String(watch.venue || ""),
        eventId: "",
        marketId: String(watch.marketId || watch.conditionId || watch.ticker || ""),
        title,
        timestamp: asOf,
        metric: "watch_reference",
        measuredValue: Number(watch.threshold) || 1,
        baseline: null,
        units: "watch",
        sourceIds: ["jarvis.watch"],
        datasetRefs: watch.datasetId ? [watch.datasetId] : [],
        scope: "owned_watch",
        completeness: "metadata",
        retrievedAt: asOf,
        freshness: "watch_record",
        uncertainty: "This is a followed-market reference, not a measured change.",
        reason: `You follow ${title}. Pulse is checking this market inside the current preference scope.`,
        tags: [watch.venue, title].filter(Boolean),
        rows: [
          {
            watchId: watch.watchId,
            venue: watch.venue || "",
            marketId: watch.marketId || "",
            ticker: watch.ticker || "",
            predicate: watch.predicate || "",
            threshold: watch.threshold ?? "",
          },
        ],
      });
    }
  } catch (error) {
    coverage.existing_research = { ok: false, asOf, error: String(error.message || error), source: "jarvis.watch" };
  }

  return { candidates: candidates.slice(0, PULSE_CAPS.candidatePool), coverage, asOf, live: true };
}
