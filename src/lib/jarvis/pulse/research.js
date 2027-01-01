import { PULSE_ACTIVITY_THRESHOLDS, PULSE_CAPS } from "./config.js";
import { compareEquivalentWindows, equivalentBaselineWindow, largePrintVersusTape } from "../research/anomaly.js";
import { candidateId } from "./candidates.js";
import { candidatePassesPreferences } from "./preferences.js";
import { WAR_ROOM_TO_KALSHI_SERIES_CATEGORIES } from "@/lib/markets/exploreCategories";
import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function unixSeconds(iso) {
  const ms = Date.parse(iso || "");
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

export function kalshiCategoryForPreferences(prefs) {
  const category = (prefs?.categories || [])[0];
  const id = String(category?.id || category?.label || "").toLowerCase();
  if (!id) {
    if ((prefs?.locations || []).some((row) => /weather/i.test(String(row.label || row.id || "")))) {
      return "Climate & Weather";
    }
    return "";
  }
  const mapped = WAR_ROOM_TO_KALSHI_SERIES_CATEGORIES[id];
  if (mapped?.[0]) return mapped[0];
  if (/weather|climate/.test(id)) return "Climate & Weather";
  if (/sport/.test(id)) return "Sports";
  if (/crypto|bitcoin/.test(id)) return "Crypto";
  if (/politic|election/.test(id)) return "Elections";
  if (/econ|fed|inflation/.test(id)) return "Economics";
  return "";
}

export function snapshotVolume(row, venue) {
  if (venue === "kalshi") return finite(row.volume_24h_fp ?? row.volume24hr ?? row.volume24h);
  return finite(row.volume24hr);
}

export function kalshiTradeNotional(row) {
  const contracts = finite(row.count_fp ?? row.count ?? row.size);
  const price = finite(row.yes_price_dollars ?? row.yes_price);
  if (contracts == null) return { contracts: null, usd: null };
  const usd = price == null ? null : contracts * price;
  return { contracts, usd };
}

export function polymarketTradeNotional(row) {
  const size = finite(row.size ?? row.amount);
  const price = finite(row.price);
  if (size == null) return { contracts: null, usd: null };
  return { contracts: size, usd: price == null ? null : size * price };
}

async function defaultFetchJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `Request failed (${res.status})`);
  }
  return res.json();
}

export async function persistOwnedRows(actor, rows, meta, deps = {}) {
  if (!rows.length || !actor?.userId) return "";
  const { getSharedDatasetStore, hashRows, newDatasetId } = await import("../data/datasetStore.js");
  const { schemaFromRows } = await import("../data/missing.js");
  const store = deps.store || getSharedDatasetStore();
  const record = await store.put({
    datasetId: newDatasetId(),
    userId: String(actor.userId),
    catalogId: meta.catalogId || "jarvis.pulse",
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    complete: meta.complete !== false,
    incomplete: meta.complete === false,
    warnings: [meta.label].filter(Boolean),
    sources: [{ sourceId: meta.source || "jarvis.pulse", venue: meta.venue || "" }],
    hash: hashRows(rows),
    query: meta,
    provenance: { kind: "jarvis.pulse", ...meta },
  });
  return record.datasetId;
}

export async function acquirePersonalizedKalshi({ prefs, actor, asOf, requestedHours, deps = {} }) {
  const category = kalshiCategoryForPreferences(prefs);
  if (!category) {
    return {
      candidates: [],
      coverage: {
        ok: false,
        asOf,
        source: "kalshi.series",
        label: "Personalized Pulse needs a category that maps to a Kalshi series category. The featured-market ranking was not used as a substitute.",
      },
    };
  }
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const seriesUrl = `${kalshiLiveUrl("series")}?category=${encodeURIComponent(category)}&include_volume=true`;
  const seriesBody = deps.fetchKalshiSeries
    ? await deps.fetchKalshiSeries({ category })
    : await fetchJson(seriesUrl);
  const series = (Array.isArray(seriesBody?.series) ? seriesBody.series : Array.isArray(seriesBody) ? seriesBody : [])
    .map((row) => ({
      ticker: String(row.ticker || row.series_ticker || ""),
      title: String(row.title || row.ticker || ""),
      category: String(row.category || category),
      volume: finite(row.volume_fp ?? row.volume) || 0,
    }))
    .filter((row) => row.ticker)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 6);

  const fetchMarkets = deps.fetchKalshiLiveMarketsPage || (await import("../data/marketList.js")).fetchKalshiLiveMarketsPage;
  const markets = [];
  for (const item of series) {
    const page = await fetchMarkets({ seriesTicker: item.ticker, status: "open", limit: 20, mveFilter: "exclude" }, fetchJson);
    for (const market of page.rows || []) {
      markets.push({
        venue: "kalshi",
        marketId: market.ticker || null,
        ticker: market.ticker || null,
        title: market.yes_sub_title || market.title || market.ticker || "",
        eventId: market.event_ticker || null,
        category: item.category,
        tags: [item.category, item.title, market.title, market.yes_sub_title].filter(Boolean),
        volume_24h_fp: finite(market.volume_24h_fp ?? market.volume_24h),
        volume24hr: finite(market.volume_24h_fp ?? market.volume_24h),
        last_price_dollars: finite(market.last_price_dollars ?? market.yes_bid_dollars),
        yes_bid_dollars: finite(market.yes_bid_dollars),
        yes_ask_dollars: finite(market.yes_ask_dollars),
      });
    }
  }

  const listed = markets
    .filter((row) => candidatePassesPreferences({
      title: row.title,
      venue: "kalshi",
      category: row.category,
      tags: row.tags,
      location: `${row.title} ${row.category}`,
      marketId: row.marketId,
    }, prefs))
    .filter((row) => row.volume24hr != null)
    .sort((a, b) => Number(b.volume24hr) - Number(a.volume24hr))
    .slice(0, Math.min(10, PULSE_CAPS.rowsPerDataset));

  const datasetId = await persistOwnedRows(actor, listed, {
    catalogId: "kalshiLive.markets",
    venue: "kalshi",
    source: "lychee:kalshi-live/series+markets",
    category,
    metric: "volume_24h_snapshot",
    requestedWindowHours: requestedHours,
    label: "Kalshi 24h contract-volume snapshot from series in the saved category. This is not an exchange-wide ranking and not interval volume.",
    complete: false,
  }, deps);

  return {
    rows: listed,
    datasetId,
    coverage: {
      ok: listed.length > 0,
      asOf,
      source: "kalshi.series.category",
      category,
      measuredWindowHours: 24,
      requestedWindowHours: requestedHours,
      label: `Kalshi 24h volume snapshot from ${category} series matching saved preferences. Featured-market results are not described as exchange-wide.`,
      rowCount: listed.length,
      datasetId,
      complete: false,
    },
  };
}

function tradeTimestamp(row) {
  const raw = row.timestamp || row.created_time || row.createdTime || row.time;
  if (raw == null || raw === "") return "";
  if (typeof raw === "number" || /^\d+$/.test(String(raw))) {
    const n = Number(raw);
    const ms = n > 1e12 ? n : n * 1000;
    return new Date(ms).toISOString();
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(raw);
}

function inWindow(iso, start, end) {
  const ts = Date.parse(iso || "");
  const from = Date.parse(start || "");
  const to = Date.parse(end || "");
  if (!Number.isFinite(ts)) return true;
  if (Number.isFinite(from) && ts < from) return false;
  if (Number.isFinite(to) && ts > to) return false;
  return true;
}

export function largeExecutionCandidate(row, { asOf, window, tapeValues } = {}) {
  const usd = finite(row.usdNotional);
  const contracts = finite(row.contracts);
  const venue = row.venue;
  const measured = venue === "kalshi" ? contracts : usd;
  if (measured == null) return null;
  const vsTape = largePrintVersusTape({ printValue: measured, tapeValues });
  if (!vsTape.unusual) return null;
  const title = String(row.marketTitle || row.ticker || row.conditionId || "Market");
  return {
    id: candidateId({ kind: "large_execution", venue, marketId: row.marketId, metric: "trade_size", windowStart: row.timestamp || asOf }),
    kind: "large_execution",
    category: "trades",
    venue,
    eventId: "",
    marketId: String(row.marketId || ""),
    title: `${title} large execution`,
    timestamp: row.timestamp || asOf,
    windowStart: window?.requestedStart || null,
    windowEnd: window?.requestedEnd || asOf,
    metric: venue === "kalshi" ? "contracts" : "usd_notional",
    measuredValue: measured,
    baseline: finite(row.baseline ?? vsTape.median),
    units: venue === "kalshi" ? "kalshi_fixed_point_contracts" : "usd_volume",
    sourceIds: [row.source || (venue === "kalshi" ? "kalshi.trades" : "polymarket.historical.trades")],
    datasetRefs: row.datasetId ? [row.datasetId] : [],
    scope: "sampled_market_tape",
    completeness: "trade_sample",
    retrievedAt: asOf,
    freshness: "trade_timestamp",
    uncertainty: "This is a sampled tape on a bounded set of markets, not an exchange-wide scan. Wallet identity and insider status are not inferred. A large print is compared with the median of the same tape.",
    reason: `${title} printed ${measured} ${venue === "kalshi" ? "contracts" : "USD notional"} on ${venue}${row.side ? ` (${row.side})` : ""}${row.outcome ? ` ${row.outcome}` : ""} at ${row.timestamp || asOf}, versus a tape median of ${vsTape.median}.`,
    tags: [venue, title, row.outcome, row.side].filter(Boolean),
    rows: [row],
  };
}

export function intervalActivityCandidate(summary, { asOf, window }) {
  if (!summary || summary.tradeCount < 1) return null;
  const venue = summary.venue;
  const measured = venue === "kalshi" ? summary.contracts : summary.usdNotional;
  if (measured == null) return null;
  const comparison = compareEquivalentWindows({
    currentValue: measured,
    baselineValue: summary.baseline,
    baselineSamples: summary.baselineSamples,
    currentSamples: summary.tradeCount,
  });
  if (!comparison.unusual) return null;
  const baseline = finite(summary.baseline);
  return {
    id: candidateId({ kind: "unusual_activity", venue, marketId: summary.marketId, metric: "interval_notional", windowStart: window?.requestedStart }),
    kind: "unusual_activity",
    category: "activity",
    venue,
    eventId: "",
    marketId: String(summary.marketId || ""),
    title: summary.title,
    timestamp: asOf,
    windowStart: window?.requestedStart || null,
    windowEnd: window?.requestedEnd || asOf,
    metric: "interval_trade_aggregate",
    measuredValue: measured,
    baseline,
    baselineSamples: summary.baselineSamples || 0,
    units: venue === "kalshi" ? "kalshi_fixed_point_contracts" : "usd_volume",
    sourceIds: [summary.source],
    datasetRefs: summary.datasetId ? [summary.datasetId] : [],
    scope: "sampled_market_tape",
    completeness: "trade_aggregate",
    retrievedAt: asOf,
    freshness: "requested_window",
    uncertainty: "Interval totals come from a bounded trade sample on selected markets. The baseline is the preceding window of equal length, not a 24h snapshot.",
    reason: `${summary.title} traded ${summary.tradeCount} sampled prints totaling ${measured} ${venue === "kalshi" ? "contracts" : "USD"} in the requested window versus ${baseline} in the preceding equivalent window.`,
    tags: [venue, summary.title],
    rows: summary.rows || [],
  };
}

export async function inspectBoundedTrades({ markets, window, actor, asOf, deps = {} }) {
  const start = window?.requestedStart;
  const end = window?.requestedEnd || asOf;
  const minTs = unixSeconds(start);
  const maxTs = unixSeconds(end);
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const findings = [];
  const summaries = [];
  const coverage = { ok: false, asOf, source: "bounded_trade_tape", markets: [], errors: [] };

  const selected = (markets || []).slice(0, PULSE_CAPS.tradeMarketsPerVenue * 2);
  for (const market of selected) {
    const venue = market.venue;
    try {
      let raw = [];
      let source = "";
      if (venue === "kalshi") {
        const ticker = market.marketId || market.ticker;
        if (!ticker) continue;
        if (deps.fetchKalshiTrades) {
          raw = await deps.fetchKalshiTrades({ ticker, minTs, maxTs });
        } else {
          const params = new URLSearchParams({ ticker: String(ticker), limit: String(PULSE_CAPS.tradesPerMarket) });
          if (minTs != null) params.set("min_ts", String(minTs));
          if (maxTs != null) params.set("max_ts", String(maxTs));
          const body = await fetchJson(`${kalshiLiveUrl("markets/trades")}?${params}`);
          raw = Array.isArray(body?.trades) ? body.trades : [];
        }
        source = "lychee:kalshi-live/trades";
      } else {
        const conditionId = market.conditionId || market.marketId;
        if (!conditionId) continue;
        const fetchHistorical = deps.fetchHistoricalData || (await import("@/lib/mcp/data/historical")).fetchHistoricalData;
        const pulled = await fetchHistorical({
          venue: "polymarket",
          condition_id: conditionId,
          start_utc: start,
          end_utc: end,
          data_type: "trades",
        });
        raw = (pulled?.datasets || []).flatMap((dataset) => dataset.rows || []).slice(0, PULSE_CAPS.tradesPerMarket);
        source = "lychee:historical/polymarket-trades";
      }

      const rows = [];
      for (const item of raw) {
        const timestamp = tradeTimestamp(item);
        if (!inWindow(timestamp, start, end)) continue;
        const notion = venue === "kalshi" ? kalshiTradeNotional(item) : polymarketTradeNotional(item);
        rows.push({
          venue,
          marketId: market.marketId || market.ticker || market.conditionId,
          marketTitle: market.title || market.question || "",
          ticker: market.ticker || market.marketId || "",
          conditionId: market.conditionId || "",
          outcome: item.outcome || item.taker_outcome_side || "",
          side: item.side || item.taker_side || item.taker_outcome_side || "",
          timestamp,
          contracts: notion.contracts,
          usdNotional: notion.usd,
          price: finite(item.price ?? item.yes_price_dollars),
          size: finite(item.size ?? item.count ?? notion.contracts),
          source,
        });
      }
      const tapeValues = rows.map((row) => (venue === "kalshi" ? row.contracts : row.usdNotional));
      for (const row of rows) {
        const others = tapeValues.filter((value, index) => rows[index] !== row);
        const candidate = largeExecutionCandidate(row, { asOf, window, tapeValues: others });
        if (candidate) findings.push(candidate);
      }

      const contracts = rows.reduce((sum, row) => sum + (Number(row.contracts) || 0), 0);
      const usdNotional = rows.reduce((sum, row) => sum + (Number(row.usdNotional) || 0), 0);
      const datasetId = await persistOwnedRows(actor, rows, {
        catalogId: venue === "kalshi" ? "kalshiLive.trades" : "polymarketHistorical.trades",
        venue,
        source,
        metric: "window_trades",
        windowStart: start,
        windowEnd: end,
        label: "Sampled trades in the requested window. Not an exchange-wide history.",
        complete: raw.length < PULSE_CAPS.tradesPerMarket,
      }, deps);
      for (const candidate of findings) {
        if (candidate.marketId === (market.marketId || market.ticker || market.conditionId) && !candidate.datasetRefs.length && datasetId) {
          candidate.datasetRefs = [datasetId];
          candidate.rows = rows.filter((row) => row.marketId === candidate.marketId);
        }
      }

      let baselineValue = null;
      let baselineSamples = 0;
      const baselineWindow = equivalentBaselineWindow(window);
      if (baselineWindow && deps.skipBaseline !== true) {
        try {
          const prior = await inspectBoundedTrades({
            markets: [market],
            window: baselineWindow,
            actor,
            asOf: baselineWindow.requestedEnd,
            deps: { ...deps, skipBaseline: true },
          });
          const priorSummary = prior.summaries[0];
          baselineSamples = priorSummary?.tradeCount || 0;
          baselineValue = venue === "kalshi" ? priorSummary?.contracts : priorSummary?.usdNotional;
        } catch {
          baselineValue = null;
          baselineSamples = 0;
        }
      }

      const summary = {
        venue,
        marketId: market.marketId || market.ticker || market.conditionId,
        title: market.title || market.question || "",
        tradeCount: rows.length,
        contracts,
        usdNotional,
        baseline: baselineValue,
        baselineSamples,
        source,
        datasetId,
        rows,
      };
      summaries.push(summary);
      const interval = intervalActivityCandidate(summary, { asOf, window });
      if (interval) findings.push(interval);
      coverage.markets.push({ venue, marketId: summary.marketId, tradeCount: rows.length, source });
    } catch (error) {
      coverage.errors.push(`${venue}:${market.marketId || market.title}: ${error.message || error}`);
    }
  }

  coverage.ok = coverage.markets.length > 0;
  coverage.label = coverage.ok
    ? "Bounded trade inspection on selected active markets. This is not an exchange-wide tape."
    : coverage.errors[0] || "No bounded trade sample was available.";
  return { findings, summaries, coverage };
}

export function priceFromMarket(row, venue) {
  if (venue === "kalshi") return finite(row.last_price_dollars ?? row.yes_bid_dollars ?? row.last_price);
  const prices = row.outcomePrices || row.outcome_prices;
  if (Array.isArray(prices) && prices.length) return finite(prices[0]);
  return finite(row.lastTradePrice ?? row.bestBid ?? row.price);
}

export async function compareMatchedVenues({ kalshiRows, polyRows, asOf, deps = {} }) {
  const findings = [];
  const coverage = {
    ok: false,
    asOf,
    source: "lychee.cross_venue_match",
    label: "Cross-venue comparison uses Lychee market matching. Observed price gaps are not executable arbitrage unless bids, asks, fees, size, and resolution rules are all present.",
    matches: [],
  };
  const seeds = (kalshiRows || []).slice(0, PULSE_CAPS.crossVenueMatches);
  if (!seeds.length) {
    coverage.label = "No Kalshi markets were available to match against Polymarket.";
    return { findings, coverage };
  }

  const findMatches = deps.findPolymarketLiveMatchesForKalshi
    || (await import("@/lib/predictionMarkets/matchKalshiToPolymarketLive")).findPolymarketLiveMatchesForKalshi;
  const fetchSuggestions = deps.fetchPolymarketSuggestions;
  const gamma = (process.env.POLYMARKET_GAMMA_API_URL || "https://gamma-api.polymarket.com").replace(/\/$/, "");
  const fetchJson = deps.fetchJson || defaultFetchJson;

  for (const kalshi of seeds) {
    try {
      const match = await findMatches(
        {
          ticker: kalshi.marketId || kalshi.ticker,
          title: kalshi.title,
          seriesTicker: String(kalshi.eventId || kalshi.marketId || "").split("-")[0] || "",
        },
        {
          fetchSuggestions: fetchSuggestions || (async (q) => {
            const body = await fetchJson(`${gamma}/public-search?q=${encodeURIComponent(q)}&limit_per_type=8&search_profiles=false`);
            return {
              suggestions: [
                ...(Array.isArray(body?.markets) ? body.markets : []).map((row) => ({
                  entity: "market",
                  title: row.question || row.title || "",
                  conditionId: row.conditionId || row.condition_id || null,
                  slug: row.slug || null,
                  raw: row,
                })),
              ],
            };
          }),
          fetchEventsBySeries: async () => [],
        },
      );
      const winner = match?.preselected;
      if (!winner || (winner.tier !== "exact" && winner.tier !== "close")) continue;
      const poly = winner.market || {};
      const polyPrice = priceFromMarket(poly.raw || poly, "polymarket") ?? priceFromMarket(
        (polyRows || []).find((row) => row.conditionId === (poly.conditionId || poly.condition_id)) || {},
        "polymarket",
      );
      const kalshiPrice = priceFromMarket(kalshi, "kalshi");
      if (polyPrice == null || kalshiPrice == null) {
        coverage.matches.push({
          kalshi: kalshi.marketId,
          polymarket: poly.conditionId || poly.condition_id || "",
          tier: winner.tier,
          status: "price_missing",
        });
        continue;
      }
      const gap = kalshiPrice - polyPrice;
      coverage.matches.push({
        kalshi: kalshi.marketId,
        polymarket: poly.conditionId || poly.condition_id || poly.title,
        tier: winner.tier,
        kalshiPrice,
        polyPrice,
        gap,
      });
      if (Math.abs(gap) < PULSE_ACTIVITY_THRESHOLDS.crossVenueMinGap) continue;
      findings.push({
        id: candidateId({ kind: "cross_venue", venue: "cross", marketId: kalshi.marketId, metric: "price_gap", windowStart: asOf }),
        kind: "cross_venue",
        category: "cross_venue",
        venue: "cross",
        eventId: "",
        marketId: String(kalshi.marketId || ""),
        title: `${kalshi.title} vs ${poly.title || poly.question || "Polymarket match"}`,
        timestamp: asOf,
        metric: "observed_price_gap",
        measuredValue: gap,
        baseline: polyPrice,
        units: "probability_points",
        sourceIds: ["kalshi.markets", "polymarket.listMarkets", "lychee.matchKalshiToPolymarketLive"],
        datasetRefs: [],
        scope: "matched_contracts",
        completeness: winner.tier,
        retrievedAt: asOf,
        freshness: "as_of_fetch",
        uncertainty: "This is an observed last/list price difference on a matched pair. Bids, asks, fees, size, and resolution-rule differences are not fully verified, so this is not executable arbitrage.",
        reason: `Matched ${winner.tier} pair: Kalshi ${kalshiPrice} vs Polymarket ${polyPrice} (gap ${gap.toFixed(3)}). Not labeled as arbitrage.`,
        tags: [kalshi.title, poly.title || poly.question, "cross-venue"],
        rows: [
          {
            kalshiTicker: kalshi.marketId,
            kalshiTitle: kalshi.title,
            kalshiPrice,
            polymarketConditionId: poly.conditionId || poly.condition_id || "",
            polymarketTitle: poly.title || poly.question || "",
            polymarketPrice: polyPrice,
            gap,
            matchTier: winner.tier,
            executableArbitrage: false,
          },
        ],
      });
    } catch (error) {
      coverage.errors = [...(coverage.errors || []), String(error.message || error)];
    }
  }

  coverage.ok = coverage.matches.length > 0;
  if (!coverage.ok && !coverage.errors?.length) {
    coverage.label = "No genuinely matched cross-venue pair had comparable prices in this bounded scan.";
  }
  return { findings, coverage };
}

export async function measureFollowedMarkets({ watches, rankedRows, asOf }) {
  const findings = [];
  const byId = new Map();
  for (const row of rankedRows || []) {
    const id = String(row.marketId || row.conditionId || row.ticker || "");
    if (id) byId.set(id, row);
  }
  for (const watch of (watches || []).slice(0, 8)) {
    if (watch.status && watch.status !== "active") continue;
    const marketId = String(watch.marketId || watch.conditionId || watch.ticker || "");
    const row = byId.get(marketId);
    if (!row) continue;
    const change = finite(row.oneDayPriceChange ?? row.price_change);
    const volume = snapshotVolume(row, watch.venue || row.venue);
    if (change == null && volume == null) continue;
    const measured = change != null ? change : volume;
    findings.push({
      id: candidateId({ kind: "existing_research", venue: watch.venue || row.venue, marketId, metric: change != null ? "price_change" : "volume_24h_snapshot", windowStart: asOf }),
      kind: "existing_research",
      category: "watchlist",
      venue: String(watch.venue || row.venue || ""),
      eventId: "",
      marketId,
      title: String(row.title || row.question || marketId),
      timestamp: asOf,
      metric: change != null ? "followed_price_change" : "followed_volume_snapshot",
      measuredValue: measured,
      baseline: change != null ? 0 : null,
      units: change != null ? "probability_change" : (watch.venue === "kalshi" ? "kalshi_fixed_point_contracts" : "usd_volume"),
      sourceIds: ["jarvis.watch", watch.venue === "kalshi" ? "kalshi.markets" : "polymarket.listMarkets"],
      datasetRefs: [],
      scope: "owned_watch",
      completeness: change != null ? "field" : "snapshot",
      retrievedAt: asOf,
      freshness: "as_of_fetch",
      uncertainty: change != null ? "Followed-market price field window is the source field, not an arbitrary login interval." : "Followed-market volume is a labeled 24h snapshot.",
      reason: change != null
        ? `Followed market ${row.title || marketId} one-day price change is ${change}.`
        : `Followed market ${row.title || marketId} is on the labeled 24h volume snapshot at ${volume}.`,
      tags: [watch.venue, row.title, marketId].filter(Boolean),
      rows: [{ ...row, watchId: watch.watchId, predicate: watch.predicate || "", threshold: watch.threshold ?? "" }],
    });
  }
  return findings;
}
