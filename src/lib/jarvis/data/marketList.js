import { ENDPOINTS } from "@/components/integrationsView/integrationPlayground/integrations/polymarket/config";
import { buildKalshiLiveMarketsDiscoveryQueryParams } from "@/lib/kalshiLive/marketDiscovery";
import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";
import { dataResult } from "./result.js";

const GAMMA_BASE = (process.env.POLYMARKET_GAMMA_API_URL || "https://gamma-api.polymarket.com").replace(/\/$/, "");

const POLY_ORDER_FIELDS = new Set([
  "volume24hr",
  "volume",
  "volume1wk",
  "volume1mo",
  "volume1yr",
  "liquidity",
  "endDate",
  "startDate",
  "oneHourPriceChange",
  "oneDayPriceChange",
  "oneWeekPriceChange",
  "oneMonthPriceChange",
  "oneYearPriceChange",
]);

const POLY_PRICE_CHANGE_WINDOWS = Object.freeze({
  1: "oneHourPriceChange",
  24: "oneDayPriceChange",
  168: "oneWeekPriceChange",
  720: "oneMonthPriceChange",
  8760: "oneYearPriceChange",
});

/** Volume windows the current market-list fields can measure. Hours, not labels. */
export const POLY_VOLUME_WINDOWS = Object.freeze({
  24: { field: "volume24hr", unit: "usd_volume", label: "Polymarket Gamma volume24hr" },
  168: { field: "volume1wk", unit: "usd_volume", label: "Polymarket Gamma volume1wk" },
  720: { field: "volume1mo", unit: "usd_volume", label: "Polymarket Gamma volume1mo" },
  8760: { field: "volume1yr", unit: "usd_volume", label: "Polymarket Gamma volume1yr" },
});

export const KALSHI_VOLUME_WINDOWS = Object.freeze({
  24: { field: "volume_24h_fp", unit: "kalshi_fixed_point_contracts", label: "Kalshi volume_24h_fp" },
});

function operationId(command, fallback) {
  return command.operationId || command.commandId || fallback;
}

function finiteOrNull(value) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function clampInt(value, fallback, min, max) {
  const n = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

async function defaultFetchJson(url, { attempts = 5, baseDelayMs = 800 } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      if (res.status === 429 && attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** attempt));
        continue;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const err = new Error(text || `Request failed (${res.status})`);
        if ((res.status === 429 || /too many requests/i.test(text)) && attempt < attempts - 1) {
          lastError = err;
          await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** attempt));
          continue;
        }
        throw err;
      }
      return res.json();
    } catch (error) {
      lastError = error;
      const message = String(error?.message || error);
      if (/too many requests/i.test(message) && attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** attempt));
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error("Request failed after retries");
}

function venuesFrom(args) {
  const venue = String(args?.venue || "both");
  if (venue === "polymarket" || venue === "kalshi") return [venue];
  return ["polymarket", "kalshi"];
}

function formatLocal(iso, timeZone) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timeZone || "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function measurementWindow({ windowHours, nowMs = Date.now(), timeZone = "UTC" } = {}) {
  const hours = Number(windowHours);
  const endMs = nowMs;
  const startMs = endMs - hours * 60 * 60 * 1000;
  const startUtc = new Date(startMs).toISOString();
  const endUtc = new Date(endMs).toISOString();
  return {
    windowHours: hours,
    startUtc,
    endUtc,
    startLocal: formatLocal(startUtc, timeZone),
    endLocal: formatLocal(endUtc, timeZone),
    timeZone: timeZone || "UTC",
  };
}

function polyRow(market) {
  const tags = Array.isArray(market.tags)
    ? market.tags.map((tag) => String(tag?.label || tag?.slug || tag || "").trim()).filter(Boolean)
    : [];
  return {
    venue: "polymarket",
    marketId: market.conditionId || market.condition_id || market.id || null,
    gammaId: market.id != null ? String(market.id) : null,
    title: market.question || market.title || "",
    question: market.question || market.title || "",
    slug: market.slug || null,
    closed: market.closed === true,
    category: market.category || tags[0] || "",
    tags,
    eventTitle: market.eventTitle || market.event_title || "",
    volume: finiteOrNull(market.volumeNum ?? market.volume),
    volume24hr: finiteOrNull(market.volume24hr),
    volume1wk: finiteOrNull(market.volume1wk),
    volume1mo: finiteOrNull(market.volume1mo),
    volume1yr: finiteOrNull(market.volume1yr),
    oneHourPriceChange: finiteOrNull(market.oneHourPriceChange),
    oneDayPriceChange: finiteOrNull(market.oneDayPriceChange),
    oneWeekPriceChange: finiteOrNull(market.oneWeekPriceChange),
    startDate: market.startDate || null,
    endDate: market.endDate || null,
  };
}

function kalshiRow(market) {
  return {
    venue: "kalshi",
    marketId: market.ticker || null,
    title: market.yes_sub_title || market.title || market.ticker || "",
    eventId: market.event_ticker || null,
    status: market.status || null,
    volume: finiteOrNull(market.volume_fp ?? market.volume),
    volume24hr: finiteOrNull(market.volume_24h_fp ?? market.volume_24h),
    closeTime: market.close_time || null,
  };
}

export function polymarketGammaListParams(operation, args = {}) {
  const endpoint = ENDPOINTS.find((row) => row.query === operation);
  const params = new URLSearchParams();
  for (const key of (endpoint?.params || []).map((param) => param.key)) {
    if (key === "outcomeOptimizedFormat") continue;
    if (args[key] == null || args[key] === "") continue;
    params.set(key, String(args[key]));
  }
  if (!params.has("limit")) params.set("limit", "20");
  return params;
}

export async function fetchPolymarketGammaList(operation, args, fetchJson) {
  const params = polymarketGammaListParams(operation, args);
  const path = operation === "listEvents" ? "events" : "markets";
  const body = await fetchJson(`${GAMMA_BASE}/${path}?${params}`);
  return {
    rows: Array.isArray(body) ? body : [],
    source: `lychee:polymarket-gamma/${path}`,
    query: Object.fromEntries(params.entries()),
  };
}

export async function fetchKalshiLiveMarketsPage(args, fetchJson) {
  const built = buildKalshiLiveMarketsDiscoveryQueryParams(
    {
      status: args.status || "",
      mveFilter: args.mveFilter || "exclude",
      eventTicker: args.eventTicker || "",
      seriesTicker: args.seriesTicker || "",
      tickers: args.tickers || "",
      minCreatedTs: args.minCreatedTs || "",
      maxCreatedTs: args.maxCreatedTs || "",
      minUpdatedTs: args.minUpdatedTs || "",
      maxUpdatedTs: args.maxUpdatedTs || "",
      minCloseTs: args.minCloseTs || "",
      maxCloseTs: args.maxCloseTs || "",
      minSettledTs: args.minSettledTs || "",
      maxSettledTs: args.maxSettledTs || "",
    },
    { limit: args.limit || 100 },
  );
  const params = new URLSearchParams(built);
  if (args.cursor) params.set("cursor", String(args.cursor));
  const body = await fetchJson(`${kalshiLiveUrl("markets")}?${params}`);
  return {
    rows: Array.isArray(body?.markets) ? body.markets : [],
    source: "lychee:kalshi-live/markets",
    query: Object.fromEntries(params.entries()),
    nextCursor: String(body?.cursor || "").trim() || null,
  };
}

async function listPolymarket(args, fetchJson) {
  const limit = clampInt(args.limit, 20, 1, 100);
  if (args.order && !POLY_ORDER_FIELDS.has(String(args.order))) {
    throw new Error(`Polymarket listMarkets order must be one of ${[...POLY_ORDER_FIELDS].join(", ")}.`);
  }
  const page = await fetchPolymarketGammaList(
    "listMarkets",
    {
      ...args,
      limit,
      offset: args.offset != null ? clampInt(args.offset, 0, 0, 100000) : args.offset,
      ascending: args.order ? args.ascending === true : args.ascending,
    },
    fetchJson,
  );
  const rows = page.rows.map(polyRow);
  return {
    venue: "polymarket",
    source: page.source,
    operation: "listMarkets",
    query: page.query,
    rows,
    nextCursor: null,
    coverage: {
      complete: rows.length < limit,
      note: "Gamma listMarkets returns one page. A full page means more markets may exist after this offset.",
    },
  };
}

async function listKalshi(args, fetchJson) {
  const page = await fetchKalshiLiveMarketsPage({ ...args, limit: clampInt(args.limit, 100, 1, 200) }, fetchJson);
  const rows = page.rows.map(kalshiRow);
  return {
    venue: "kalshi",
    source: page.source,
    operation: "markets",
    query: page.query,
    rows,
    nextCursor: page.nextCursor,
    coverage: {
      complete: !page.nextCursor,
      note: page.nextCursor
        ? "Kalshi GET /markets returned a cursor. This page is not the full market universe."
        : "Kalshi GET /markets returned no further cursor for this query.",
    },
  };
}

export async function listMarkets(command, deps = {}) {
  const args = command.args || {};
  const venue = String(args.venue || "").trim();
  if (venue !== "polymarket" && venue !== "kalshi" && venue !== "both") {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "research.list_markets",
      operationId: operationId(command, "list-markets"),
      explanation: "Listing markets needs venue polymarket, kalshi, or both. Keyword search is a different operation.",
    });
  }
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const pages = [];
  const warnings = [];
  for (const item of venuesFrom(args)) {
    try {
      pages.push(item === "polymarket" ? await listPolymarket(args, fetchJson) : await listKalshi(args, fetchJson));
    } catch (err) {
      warnings.push(`${item}: ${err.message}`);
    }
  }
  if (!pages.length) {
    return dataResult({
      status: "error",
      capabilityId: command.capabilityId || "research.list_markets",
      operationId: operationId(command, "list-markets"),
      explanation: `Market list failed. ${warnings.join(" ")}`,
      data: { warnings },
    });
  }
  const rows = pages.flatMap((page) => page.rows);
  return dataResult({
    status: warnings.length ? "partial" : "success",
    capabilityId: command.capabilityId || "research.list_markets",
    operationId: operationId(command, "list-markets"),
    explanation: `Listed ${rows.length} markets from the canonical venue list operations.`,
    counts: { matched: rows.length, returned: rows.length },
    sources: pages.map((page) => ({ sourceId: page.source, venue: page.venue, coverage: page.coverage.note })),
    data: {
      pages,
      warnings,
      note: "start_date and end_date filters are market schedule bounds, not a traded-volume window.",
    },
  });
}

function supportedWindow(venue, windowHours, metric) {
  if (metric === "lifetime_volume") {
    return venue === "polymarket"
      ? { field: "volume", unit: "usd_volume", label: "Polymarket Gamma lifetime volume" }
      : { field: "volume", unit: "kalshi_fixed_point_contracts", label: "Kalshi volume_fp" };
  }
  const table = venue === "polymarket" ? POLY_VOLUME_WINDOWS : KALSHI_VOLUME_WINDOWS;
  return table[windowHours] || null;
}

async function rankPolymarket(windowSpec, limit, fetchJson) {
  const page = await listPolymarket(
    { limit, order: windowSpec.field === "volume" ? "volume" : windowSpec.field, ascending: false, closed: false, active: true },
    fetchJson,
  );
  const ranked = page.rows
    .filter((row) => row[windowSpec.field === "volume" ? "volume" : windowSpec.field] != null)
    .slice(0, limit)
    .map((row, index) => ({
      rank: index + 1,
      ...row,
      rankedValue: row[windowSpec.field === "volume" ? "volume" : windowSpec.field],
      rankedField: windowSpec.field,
      unit: windowSpec.unit,
    }));
  return {
    venue: "polymarket",
    exactForField: true,
    field: windowSpec.field,
    unit: windowSpec.unit,
    label: windowSpec.label,
    source: page.source,
    coverage: {
      complete: true,
      note: "Gamma order ranks the active market list by this field. This is not a six-hour trade aggregation.",
    },
    rows: ranked,
  };
}

async function rankKalshi(windowSpec, limit, fetchJson, deps = {}) {
  if (!deps.fetchJson && typeof deps.discoverKalshi !== "function") {
    const discover = (await import("@/lib/kalshiLive/fetchKalshiLiveFeaturedMarkets")).fetchKalshiLiveDiscoveryFeaturedMarkets;
    const featured = await discover({ limit });
    const field = windowSpec.field === "volume" ? "volume" : "volume24hr";
    const rows = featured.slice(0, limit).map((row, index) => ({
      rank: index + 1,
      venue: "kalshi",
      marketId: row.ticker || null,
      title: row.title || row.ticker || "",
      eventId: row.eventTicker || row.event_ticker || null,
      rankedValue: field === "volume" ? null : row.volume24h ?? null,
      rankedField: windowSpec.field,
      unit: windowSpec.unit,
      volume24hr: row.volume24h ?? null,
    }));
    return {
      venue: "kalshi",
      exactForField: false,
      field: windowSpec.field,
      unit: windowSpec.unit,
      label: windowSpec.label,
      source: "lychee:kalshi-live/discovery-featured",
      coverage: {
        complete: false,
        note: "Kalshi GET /markets has no server volume sort. This ranking uses Lychee's existing discovery featured pool, which probes open markets and is not an exchange-wide ranking.",
      },
      rows,
    };
  }
  const scanned = [];
  let cursor = "";
  let pages = 0;
  const maxPages = 3;
  while (pages < maxPages) {
    const page = await listKalshi({ limit: 200, status: "open", cursor }, fetchJson);
    scanned.push(...page.rows);
    pages += 1;
    cursor = page.nextCursor || "";
    if (!cursor) break;
  }
  const field = windowSpec.field === "volume" ? "volume" : "volume24hr";
  const ranked = scanned
    .filter((row) => row[field] != null)
    .sort((a, b) => b[field] - a[field])
    .slice(0, limit)
    .map((row, index) => ({
      rank: index + 1,
      ...row,
      rankedValue: row[field],
      rankedField: windowSpec.field,
      unit: windowSpec.unit,
    }));
  const complete = !cursor;
  return {
    venue: "kalshi",
    exactForField: complete,
    field: windowSpec.field,
    unit: windowSpec.unit,
    label: windowSpec.label,
    source: "lychee:kalshi-live/markets",
    coverage: {
      complete,
      scanned: scanned.length,
      pages,
      note: complete
        ? "Kalshi GET /markets has no server volume sort. Every open-market page in this query was scanned and ranked locally."
        : "Kalshi GET /markets has no server volume sort. Ranking used a capped scan and is not an exchange-wide ranking.",
    },
    rows: ranked,
  };
}

export async function rankMarkets(command, deps = {}) {
  const args = command.args || {};
  const windowHours = Number(args.windowHours);
  const metric = args.metric === "lifetime_volume" || args.metric === "price_change" ? args.metric : "window_volume";
  if (metric !== "lifetime_volume" && (!Number.isFinite(windowHours) || windowHours <= 0)) {
    return dataResult({
      status: "needs_clarification",
      capabilityId: command.capabilityId || "research.rank_markets",
      operationId: operationId(command, "rank-markets"),
      explanation: "Ranking needs windowHours for the traded-volume window, or metric lifetime_volume.",
    });
  }
  const limit = clampInt(args.limit, 5, 1, 20);
  const venues = venuesFrom(args);
  const nowMs = deps.nowMs || Date.now();
  const timeZone = command.actor?.timezone || args.timeZone || "UTC";
  const window = metric === "lifetime_volume" ? null : measurementWindow({ windowHours, nowMs, timeZone });
  const fetchJson = deps.fetchJson || defaultFetchJson;
  const exact = [];
  const limitations = [];
  const alternatives = [];
  const warnings = [];

  if (metric === "price_change") {
    for (const venue of venues) {
      const field = venue === "polymarket" ? POLY_PRICE_CHANGE_WINDOWS[windowHours] : null;
      if (!field) {
        limitations.push({
          venue,
          requestedWindowHours: windowHours,
          exact: false,
          reason:
            venue === "polymarket"
              ? "Polymarket listMarkets exposes oneHourPriceChange, oneDayPriceChange, oneWeekPriceChange, oneMonthPriceChange, and oneYearPriceChange. Other price-change windows are not fields."
              : "Kalshi previous_price_dollars is a previous price, not a stated price-change window. It is not treated as a 24-hour or arbitrary-hour change.",
        });
        continue;
      }
      try {
        const page = await listPolymarket({ limit, order: field, ascending: false, closed: false, active: true }, fetchJson);
        exact.push({
          venue,
          exactForField: true,
          field,
          unit: "price_change",
          label: `Polymarket Gamma ${field}`,
          source: page.source,
          coverage: { complete: true, note: `Gamma order ranks active markets by ${field}.` },
          rows: page.rows.slice(0, limit).map((row, index) => ({
            rank: index + 1,
            ...row,
            rankedValue: row[field],
            rankedField: field,
            unit: "price_change",
          })),
        });
      } catch (err) {
        warnings.push(`${venue}: ${err.message}`);
      }
    }
  } else for (const venue of venues) {
    const spec = supportedWindow(venue, windowHours, metric);
    if (!spec) {
      limitations.push({
        venue,
        requestedWindowHours: windowHours,
        exact: false,
        reason:
          venue === "polymarket"
            ? "Polymarket listMarkets exposes lifetime volume and 24h, 1wk, 1mo, and 1yr volume. It has no six-hour or arbitrary-hour traded-volume field. Market start_date filters are not a volume window."
            : "Kalshi markets expose volume_fp and volume_24h_fp only. There is no six-hour or arbitrary-hour traded-volume field, and GET /markets has no server volume sort.",
      });
      if (args.includeQualifiedAlternative !== false) {
        const alt = supportedWindow(venue, 24, "window_volume");
        try {
          const ranked =
            venue === "polymarket"
              ? await rankPolymarket(alt, limit, fetchJson)
              : await rankKalshi(alt, limit, fetchJson, deps);
          alternatives.push({
            ...ranked,
            qualified: true,
            requestedWindowHours: windowHours,
            measuredWindowHours: 24,
            warning: `This is ${alt.label}, not volume over the requested ${windowHours} hours.`,
          });
        } catch (err) {
          warnings.push(`${venue} alternative: ${err.message}`);
        }
      }
      continue;
    }
    try {
      const ranked = venue === "polymarket" ? await rankPolymarket(spec, limit, fetchJson) : await rankKalshi(spec, limit, fetchJson, deps);
      exact.push(ranked);
    } catch (err) {
      warnings.push(`${venue}: ${err.message}`);
    }
  }

  const exactComplete = limitations.length === 0 && exact.length === venues.length && exact.every((row) => row.exactForField);
  const status = exactComplete ? "success" : exact.length || alternatives.length ? "partial" : warnings.length ? "error" : "unavailable";
  const explanation = exactComplete
    ? `Ranked markets by the supported ${metric === "price_change" ? `${windowHours}-hour price-change` : metric === "lifetime_volume" ? "lifetime volume" : `${windowHours}-hour volume`} field.`
    : limitations.length
      ? "Exact ranking for the requested measurement window is not available from current market-list fields. Qualified alternatives, when present, use a different measurement and are labeled as such."
      : "The requested field is supported, but at least one venue ranking is not exchange-wide. Coverage notes say what was scanned.";
  return dataResult({
    status,
    capabilityId: command.capabilityId || "research.rank_markets",
    operationId: operationId(command, "rank-markets"),
    explanation,
    errorCode: exactComplete ? undefined : limitations.length ? "volume_window_unsupported" : "coverage_incomplete",
    counts: {
      matched: exact.reduce((sum, row) => sum + row.rows.length, 0),
      returned: exact.reduce((sum, row) => sum + row.rows.length, 0) + alternatives.reduce((sum, row) => sum + row.rows.length, 0),
    },
    sources: [...exact, ...alternatives].map((row) => ({
      sourceId: row.source,
      venue: row.venue,
      coverage: row.coverage.note,
    })),
    data: {
      requested: {
        metric,
        windowHours: metric === "lifetime_volume" ? null : windowHours,
        limit,
        venues,
        assumption: "Top markets are ranked separately for each venue. Venue volume units are not combined.",
      },
      window,
      exact,
      limitations,
      qualifiedAlternatives: alternatives,
      warnings,
      tradeAggregation: {
        available: false,
        reason:
          "Existing trade history pulls are per market. There is no exchange-wide six-hour trade aggregation in the current integrations.",
      },
    },
  });
}
