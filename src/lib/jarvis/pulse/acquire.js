import { PULSE_CAPS } from "./config.js";
import { candidateId, labeledVolumeSnapshotCandidate, newsCandidate, priceChangeCandidate } from "./candidates.js";
import { preferencesArePersonalized, candidatePassesPreferences } from "./preferences.js";
import { CATEGORIES } from "@/lib/markets/exploreCategories";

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
  const personalizedScope = preferencesArePersonalized(prefs) &&
    (((prefs?.categories || []).length > 0) || ((prefs?.locations || []).length > 0));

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

  if (wantPoly && personalizedScope) {
    try {
      const scoped = await acquirePersonalizedPolymarket({ prefs, actor, asOf, requestedHours, deps });
      coverage.polymarket_volume = scoped.coverage;
      candidates.push(...scoped.candidates);
    } catch (error) {
      coverage.polymarket_volume = { ok: false, asOf, error: String(error.message || error), source: "polymarket.listEvents" };
    }
  } else if (wantPoly) {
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

  if (wantKalshi && personalizedScope) {
    coverage.kalshi_volume = {
      ok: false,
      asOf,
      source: "kalshi.markets",
      label: "Personalized Pulse did not substitute a global Kalshi volume ranking for a category or location filter. Kalshi series category listing is not applied in this automatic briefing.",
    };
  } else if (wantKalshi) {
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

function tagSlugForPreferences(prefs) {
  const category = (prefs?.categories || [])[0];
  const id = String(category?.id || category?.label || "").toLowerCase();
  const known = CATEGORIES.find((row) => row.id === id || row.label.toLowerCase() === id);
  if (known?.tags?.[0]) return known.tags[0];
  if (id) return id;
  if ((prefs?.locations || []).some((row) => /weather/i.test(String(row.label || row.id || "")))) return "weather";
  return "";
}

function flattenEventMarkets(events, tagSlug) {
  const rows = [];
  for (const event of Array.isArray(events) ? events : []) {
    const eventTitle = String(event?.title || event?.ticker || "");
    const eventTags = Array.isArray(event?.tags)
      ? event.tags.map((tag) => String(tag?.label || tag?.slug || tag || "")).filter(Boolean)
      : [];
    for (const market of Array.isArray(event?.markets) ? event.markets : []) {
      rows.push({
        venue: "polymarket",
        marketId: market.conditionId || market.condition_id || market.id || null,
        conditionId: market.conditionId || market.condition_id || null,
        title: market.question || market.title || eventTitle,
        question: market.question || market.title || eventTitle,
        slug: market.slug || event.slug || null,
        category: tagSlug || market.category || "",
        tags: [...eventTags, tagSlug, market.question || market.title || ""].filter(Boolean),
        eventTitle,
        volume24hr: market.volume24hr ?? market.volume24h ?? null,
        volume: market.volumeNum ?? market.volume ?? null,
        oneDayPriceChange: market.oneDayPriceChange ?? null,
      });
    }
  }
  return rows;
}

async function persistScopedDataset(actor, rows, meta, deps) {
  if (!rows.length || !actor?.userId) return "";
  const { getSharedDatasetStore, hashRows, newDatasetId } = await import("../data/datasetStore.js");
  const { schemaFromRows } = await import("../data/missing.js");
  const store = deps.store || getSharedDatasetStore();
  const record = await store.put({
    datasetId: newDatasetId(),
    userId: String(actor.userId),
    catalogId: "polymarket.listEvents",
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    complete: true,
    incomplete: false,
    warnings: [meta.label].filter(Boolean),
    sources: [{ sourceId: "lychee:polymarket-gamma/events", venue: "polymarket" }],
    hash: hashRows(rows),
    query: meta,
    provenance: { kind: "jarvis.pulse", ...meta },
  });
  return record.datasetId;
}

async function acquirePersonalizedPolymarket({ prefs, actor, asOf, requestedHours, deps }) {
  const tagSlug = tagSlugForPreferences(prefs);
  const fetchEvents = deps.fetchPolymarketGammaList || (await import("../data/marketList.js")).fetchPolymarketGammaList;
  const fetchJson = deps.fetchJson || (async (url) => {
    const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return res.json();
  });
  if (!tagSlug) {
    return {
      candidates: [],
      coverage: {
        ok: false,
        asOf,
        source: "polymarket.listEvents",
        label: "Personalized Pulse needs a category tag or location that maps to an implemented Polymarket list. The global volume ranking was not used as a substitute.",
      },
    };
  }
  const page = await fetchEvents(
    "listEvents",
    { tag_slug: tagSlug, closed: false, order: "volume24hr", ascending: false, limit: 40 },
    fetchJson,
  );
  const listed = flattenEventMarkets(page.rows || page, tagSlug)
    .filter((row) => candidatePassesPreferences({
      title: row.title,
      venue: "polymarket",
      category: row.category,
      tags: row.tags,
      location: `${row.title} ${row.eventTitle || ""}`,
      marketId: row.conditionId,
    }, prefs))
    .sort((a, b) => Number(b.volume24hr || 0) - Number(a.volume24hr || 0))
    .slice(0, Math.min(10, PULSE_CAPS.rowsPerDataset));
  const datasetId = await persistScopedDataset(actor, listed, {
    tagSlug,
    metric: "volume_24h_snapshot",
    requestedWindowHours: requestedHours,
    label: "24h volume snapshot filtered to saved Pulse preferences; not interval volume",
  }, deps);
  const candidates = [];
  for (const row of listed) {
    const candidate = labeledVolumeSnapshotCandidate(row, { venue: "polymarket", windowHours: 24, asOf });
    if (!candidate) continue;
    candidate.category = row.category;
    candidate.tags = row.tags;
    candidate.datasetRefs = datasetId ? [datasetId] : [];
    candidate.snapshotOnly = requestedHours !== 24;
    candidates.push(candidate);
    const change = priceChangeCandidate(row, { venue: "polymarket", asOf, field: "oneDayPriceChange" });
    if (change) {
      change.category = row.category;
      change.tags = row.tags;
      candidates.push(change);
    }
  }
  return {
    candidates,
    coverage: {
      ok: listed.length > 0,
      asOf,
      source: "polymarket.listEvents.tag_slug",
      tagSlug,
      measuredWindowHours: 24,
      requestedWindowHours: requestedHours,
      label: "24h volume snapshot from Polymarket events matching the saved preference tag; not a global ranking and not interval volume",
      rowCount: listed.length,
      datasetId,
    },
  };
}
