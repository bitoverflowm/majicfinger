import { PULSE_CAPS } from "./config.js";
import { candidateId, labeledVolumeSnapshotCandidate, newsCandidate, priceChangeCandidate } from "./candidates.js";
import { preferencesArePersonalized, candidatePassesPreferences } from "./preferences.js";
import { CATEGORIES } from "@/lib/markets/exploreCategories";
import {
  acquirePersonalizedKalshi,
  compareMatchedVenues,
  inspectBoundedTrades,
  measureFollowedMarkets,
  persistOwnedRows,
  snapshotVolume,
} from "./research.js";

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

function publicRankSnapshot(result, venue) {
  const block = [...(result?.data?.exact || []), ...(result?.data?.qualifiedAlternatives || [])].find((row) => row.venue === venue)
    || result?.data?.exact?.[0]
    || result?.data?.qualifiedAlternatives?.[0];
  if (!block) return null;
  const { datasetId, ref, ...rest } = block;
  return {
    ...rest,
    rows: Array.isArray(block.rows) ? block.rows.map((row) => ({ ...row })) : [],
  };
}

async function persistPublicRank(actor, snapshot, venue, deps) {
  if (!snapshot?.rows?.length || !actor?.userId) return { ...snapshot, datasetId: "" };
  const datasetId = await persistOwnedRows(actor, snapshot.rows, {
    catalogId: `research.rank_markets.${venue}`,
    venue,
    source: snapshot.source || `research.rank_markets.${venue}`,
    metric: "window_volume",
    windowHours: 24,
    field: snapshot.field || (venue === "kalshi" ? "volume_24h_fp" : "volume24hr"),
    unit: snapshot.unit,
    label: snapshot.label || snapshot.coverage?.note || "",
    complete: snapshot.coverage?.complete !== false,
  }, deps);
  return { ...snapshot, datasetId };
}

/**
 * Shared observation acquisition. Reuses Lychee rank/list/news/trade/match paths.
 * Public source snapshots may be cached. Each user gets a separately owned dataset.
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

  async function pullPublicRank(venue) {
    const cacheKey = `public-rank:${venue}:${snapshotHours}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
    const rankMarkets = deps.rankMarkets || (await import("../data/marketList.js")).rankMarkets;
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
    const snapshot = publicRankSnapshot(ranked, venue);
    cacheSet(cacheKey, snapshot);
    return snapshot;
  }

  const rankedRows = [];

  async function acquirePolymarket() {
    if (!wantPoly) return;
    if (personalizedScope) {
      try {
        const scoped = await acquirePersonalizedPolymarket({ prefs, actor, asOf, requestedHours, deps });
        coverage.polymarket_volume = scoped.coverage;
        candidates.push(...scoped.candidates);
        rankedRows.push(...(scoped.rows || []));
      } catch (error) {
        coverage.polymarket_volume = { ok: false, asOf, error: String(error.message || error), source: "polymarket.listEvents" };
      }
      return;
    }
    try {
      const snapshot = await pullPublicRank("polymarket");
      const block = await persistPublicRank(actor, snapshot, "polymarket", deps);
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
        rankedRows.push(row);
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

  async function acquireKalshi() {
    if (!wantKalshi) return;
    if (personalizedScope) {
      try {
        const scoped = await acquirePersonalizedKalshi({ prefs, actor, asOf, requestedHours, deps });
        coverage.kalshi_volume = scoped.coverage;
        for (const row of scoped.rows || []) {
          rankedRows.push(row);
          const candidate = labeledVolumeSnapshotCandidate(row, { venue: "kalshi", windowHours: 24, asOf });
          if (!candidate) continue;
          candidate.category = row.category;
          candidate.tags = row.tags;
          candidate.datasetRefs = scoped.datasetId ? [scoped.datasetId] : [];
          candidate.snapshotOnly = requestedHours !== 24;
          candidates.push(candidate);
        }
      } catch (error) {
        coverage.kalshi_volume = { ok: false, asOf, error: String(error.message || error), source: "kalshi.series" };
      }
      return;
    }
    try {
      const snapshot = await pullPublicRank("kalshi");
      const block = await persistPublicRank(actor, snapshot, "kalshi", deps);
      const rows = block?.rows || [];
      coverage.kalshi_volume = {
        ok: rows.length > 0,
        asOf,
        source: snapshot?.source || "kalshi.markets.volume_24h_fp",
        measuredWindowHours: 24,
        requestedWindowHours: requestedHours,
        label: `${block?.coverage?.note || "Kalshi 24h volume snapshot"}${requestedHours === 24 ? "" : "; 24h volume snapshot, not interval volume for the requested window"}`,
        rowCount: rows.length,
        datasetId: block?.datasetId || "",
        complete: block?.coverage?.complete !== false,
      };
      for (const row of rows) {
        rankedRows.push({ ...row, venue: "kalshi" });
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

  async function acquireNews() {
    try {
      const getNewsPulseFeed = deps.getNewsPulseFeed || (await import("@/lib/newsPulse")).getNewsPulseFeed;
      let feed = await getNewsPulseFeed({ force: false });
      if ((!Array.isArray(feed?.items) || !feed.items.length) && !feed?.demo) {
        feed = await getNewsPulseFeed({ force: true });
      }
      const demo = Boolean(feed?.demo) || String(process.env.NEWS_PULSE_DEMO || "") === "1";
      const startMs = Date.parse(window?.requestedStart || "");
      const endMs = Date.parse(window?.requestedEnd || asOf);
      const items = (feed?.items || []).filter((item) => {
        const ts = Number(item?.t);
        const ms = Number.isFinite(ts) ? (ts > 1e12 ? ts : ts * 1000) : Date.parse(item?.t || "");
        if (!Number.isFinite(ms)) return true;
        if (Number.isFinite(startMs) && ms < startMs) return false;
        if (Number.isFinite(endMs) && ms > endMs) return false;
        return true;
      });
      coverage.news = {
        ok: !demo && items.length > 0 && !feed.error,
        asOf: feed?.as_of || asOf,
        source: "lychee.newsPulse",
        demo,
        error: Boolean(feed?.error),
        label: items.length ? "headlines available" : "no headlines in this window",
      };
      if (!demo && !feed?.error) {
        for (const item of items) {
          const candidate = newsCandidate({ ...item, demo: false }, { asOf });
          if (candidate) candidates.push(candidate);
        }
      }
    } catch (error) {
      coverage.news = { ok: false, asOf, error: String(error.message || error), source: "lychee.newsPulse" };
    }
  }

  await Promise.all([acquirePolymarket(), acquireKalshi(), acquireNews()]);

  const extrasEnabled = deps.liveResearch !== false && (
    !deps.fetchJson || deps.fetchHistoricalData || deps.fetchKalshiTrades || deps.rankMarkets || deps.findPolymarketLiveMatchesForKalshi
  );

  const tradeMarkets = [];
  if (wantPoly) {
    tradeMarkets.push(
      ...rankedRows.filter((row) => row.venue === "polymarket" || row.conditionId).slice(0, PULSE_CAPS.tradeMarketsPerVenue),
    );
  }
  if (wantKalshi) {
    tradeMarkets.push(
      ...rankedRows.filter((row) => row.venue === "kalshi" || row.ticker).slice(0, PULSE_CAPS.tradeMarketsPerVenue).map((row) => ({ ...row, venue: "kalshi" })),
    );
  }

  if (!extrasEnabled) {
    coverage.large_executions = {
      ok: false,
      asOf,
      source: "bounded_trade_tape",
      label: "Bounded trade inspection was not run in this acquisition path.",
    };
    coverage.interval_volume = {
      ok: false,
      asOf,
      source: "bounded_trade_tape",
      requestedWindowHours: requestedHours,
      label: requestedHours === 24
        ? "24h snapshot fields are available; exact trade aggregation was not run in this path."
        : "Requested window is not a supported list-market volume field. 24h snapshots stay labeled alternatives.",
    };
  } else try {
    const trades = await inspectBoundedTrades({ markets: tradeMarkets, window, actor, asOf, deps });
    coverage.large_executions = trades.coverage;
    coverage.interval_volume = {
      ok: trades.summaries.some((row) => row.tradeCount > 0),
      asOf,
      source: "bounded_trade_tape",
      requestedWindowHours: requestedHours,
      label: trades.coverage.label,
      markets: trades.coverage.markets,
    };
    candidates.push(...trades.findings);
  } catch (error) {
    coverage.large_executions = { ok: false, asOf, source: "bounded_trade_tape", error: String(error.message || error) };
    coverage.interval_volume = {
      ok: false,
      asOf,
      source: "bounded_trade_tape",
      requestedWindowHours: requestedHours,
      label: requestedHours === 24
        ? "24h snapshot fields are available; bounded trade aggregation failed."
        : "Requested window is not a supported list-market volume field. 24h snapshots stay labeled alternatives.",
      error: String(error.message || error),
    };
  }

  if (wantPoly && wantKalshi && extrasEnabled) {
    try {
      const compared = await compareMatchedVenues({
        kalshiRows: rankedRows.filter((row) => row.venue === "kalshi" || row.ticker),
        polyRows: rankedRows.filter((row) => row.venue === "polymarket" || row.conditionId),
        asOf,
        deps,
      });
      coverage.cross_venue = compared.coverage;
      candidates.push(...compared.findings);
    } catch (error) {
      coverage.cross_venue = { ok: false, asOf, source: "lychee.cross_venue_match", error: String(error.message || error) };
    }
  } else if (!coverage.cross_venue) {
    coverage.cross_venue = {
      ok: false,
      asOf,
      source: "lychee.cross_venue_match",
      label: extrasEnabled
        ? "Cross-venue comparison needs both venues in the current preference scope."
        : "Cross-venue comparison was not run in this acquisition path.",
    };
  }

  try {
    const listWatches = deps.listWatches || (await import("../platform/watchStore.js")).listWatches;
    const watches = actor?.userId ? await listWatches(actor.userId) : [];
    const followed = await measureFollowedMarkets({ watches, rankedRows, asOf });
    coverage.existing_research = {
      ok: true,
      asOf,
      source: "jarvis.watch",
      rowCount: watches.length,
      measured: followed.length,
      label: followed.length
        ? "Followed markets with a measured snapshot or price field."
        : "Followed markets had no measured development in the current snapshot.",
    };
    candidates.push(...followed);
  } catch (error) {
    coverage.existing_research = { ok: false, asOf, error: String(error.message || error), source: "jarvis.watch" };
  }

  return { candidates: candidates.slice(0, PULSE_CAPS.candidatePool), coverage, asOf, live: true, rankedRows };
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
        oneDayPriceChange: market.oneDayPriceChange ?? null,
        lastTradePrice: market.lastTradePrice ?? null,
      });
    }
  }
  return rows;
}

async function persistScopedDataset(actor, rows, meta, deps) {
  return persistOwnedRows(actor, rows, {
    catalogId: "polymarket.listEvents",
    venue: "polymarket",
    source: "lychee:polymarket-gamma/events",
    ...meta,
  }, deps);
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
      rows: [],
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
    .filter((row) => snapshotVolume(row, "polymarket") != null)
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
    rows: listed,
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

export { candidateId };
