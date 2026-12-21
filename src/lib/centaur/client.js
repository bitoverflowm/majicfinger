import {
  centaurRestNotConfiguredMessage,
  isCentaurAssetClass,
  resolveCentaurRestConfig,
} from "@/lib/centaur/config";
import { buildSignalEnrichment, uniquePositiveIds } from "@/lib/socialSignals/enrichment";

export class CentaurApiError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {string} message
   * @param {string} [requestId]
   */
  constructor(status, code, message, requestId) {
    super(message);
    this.name = "CentaurApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/**
 * @param {{
 *   assetClass?: string | null,
 *   limit?: number,
 *   cursor?: string | null,
 *   kinds?: string,
 *   assetIds?: number[],
 *   traderIds?: number[],
 *   startTime?: string | null,
 *   endTime?: string | null,
 *   signal?: AbortSignal,
 * }} [opts]
 */
export async function fetchCentaurPartnerFeed(opts = {}) {
  const { apiKey, baseUrl, configured } = resolveCentaurRestConfig();
  if (!configured) {
    throw new CentaurApiError(
      503,
      "NOT_CONFIGURED",
      centaurRestNotConfiguredMessage(),
    );
  }

  const url = new URL("/v2/feed", `${baseUrl}/`);
  const limit = Number.isFinite(opts.limit) ? Math.min(100, Math.max(1, Math.floor(opts.limit))) : 40;
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("kinds", opts.kinds || "trade,view");

  const assetClass = String(opts.assetClass || "")
    .trim()
    .toLowerCase();
  if (assetClass) {
    if (!isCentaurAssetClass(assetClass)) {
      throw new CentaurApiError(400, "INVALID_ASSET_CLASS", `Unknown asset class: ${assetClass}`);
    }
    url.searchParams.set("assetClass", assetClass);
  }

  const assetIds = Array.isArray(opts.assetIds)
    ? opts.assetIds
        .map((value) => Number(value))
        .filter((value) => Number.isSafeInteger(value) && value > 0)
    : [];
  if (assetIds.length) url.searchParams.set("assetIds", [...new Set(assetIds)].join(","));

  const traderIds = Array.isArray(opts.traderIds)
    ? opts.traderIds
        .map((value) => Number(value))
        .filter((value) => Number.isSafeInteger(value) && value > 0)
    : [];
  if (traderIds.length) url.searchParams.set("traderIds", [...new Set(traderIds)].join(","));

  const cursor = String(opts.cursor || "").trim();
  if (cursor) url.searchParams.set("cursor", cursor);

  const startTime = String(opts.startTime || "").trim();
  if (startTime) url.searchParams.set("startTime", startTime);
  const endTime = String(opts.endTime || "").trim();
  if (endTime) url.searchParams.set("endTime", endTime);

  const timeout = AbortSignal.timeout(12_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "x-api-key": apiKey,
      accept: "application/json",
    },
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    signal,
  });

  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true) {
    throw new CentaurApiError(
      response.status || 502,
      body?.error?.code || `HTTP_${response.status || 502}`,
      body?.error?.message || `Centaur returned HTTP ${response.status || 502}.`,
      body?.requestId,
    );
  }

  return {
    results: Array.isArray(body?.data?.results) ? body.data.results : [],
    meta: body?.data?.meta || {},
    requestId: body?.requestId || null,
  };
}

const ASSET_CACHE_TTL_MS = 60_000;
/** @type {Map<string, { at: number, value: { results: object[], meta: object, requestId: string | null } }>} */
const assetListCache = new Map();

function assetCacheKey({ assetClass, search, cursor, limit, assetIds }) {
  return `${assetClass || ""}|${search || ""}|${cursor || ""}|${limit}|${assetIds || ""}`;
}

/**
 * @param {unknown} row
 */
function normalizeListedAsset(row) {
  if (!row || typeof row !== "object") return null;
  const rec = /** @type {Record<string, unknown>} */ (row);
  const id = Number(rec.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const assetClass = String(rec.resolvedAssetClass || rec.assetClass || "")
    .trim()
    .toLowerCase();
  return {
    id,
    symbol: String(rec.symbol || "").trim(),
    name: String(rec.name || "").trim(),
    assetClass: isCentaurAssetClass(assetClass) ? assetClass : assetClass || null,
    logoUrl: String(rec.logoUrl || "").trim() || null,
  };
}

/**
 * GET /v2/assets — server-side only. Cache by class, search, cursor, and limit.
 * @param {{
 *   assetClass?: string | null,
 *   search?: string | null,
 *   limit?: number,
 *   cursor?: string | null,
 *   assetIds?: number[],
 *   signal?: AbortSignal,
 * }} [opts]
 */
export async function fetchCentaurAssets(opts = {}) {
  const { apiKey, baseUrl, configured } = resolveCentaurRestConfig();
  if (!configured) {
    throw new CentaurApiError(
      503,
      "NOT_CONFIGURED",
      centaurRestNotConfiguredMessage(),
    );
  }

  const limit = Number.isFinite(opts.limit) ? Math.min(200, Math.max(1, Math.floor(opts.limit))) : 20;
  const assetClass = String(opts.assetClass || "")
    .trim()
    .toLowerCase();
  if (assetClass && !isCentaurAssetClass(assetClass)) {
    throw new CentaurApiError(400, "INVALID_ASSET_CLASS", `Unknown asset class: ${assetClass}`);
  }
  const search = String(opts.search || "").trim();
  const cursor = String(opts.cursor || "").trim();
  const assetIds = Array.isArray(opts.assetIds)
    ? [...new Set(
        opts.assetIds
          .map((value) => Number(value))
          .filter((value) => Number.isSafeInteger(value) && value > 0),
      )].sort((a, b) => a - b)
    : [];
  const cacheKey = assetCacheKey({
    assetClass,
    search,
    cursor,
    limit,
    assetIds: assetIds.join(","),
  });
  const cached = assetListCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ASSET_CACHE_TTL_MS) return cached.value;

  const url = new URL("/v2/assets", `${baseUrl}/`);
  url.searchParams.set("limit", String(limit));
  if (assetClass) url.searchParams.set("assetClass", assetClass);
  if (search) url.searchParams.set("search", search);
  if (cursor) url.searchParams.set("cursor", cursor);
  if (assetIds.length) url.searchParams.set("assetIds", assetIds.join(","));

  const timeout = AbortSignal.timeout(12_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      "x-api-key": apiKey,
      accept: "application/json",
    },
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    signal,
  });

  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true) {
    throw new CentaurApiError(
      response.status || 502,
      body?.error?.code || `HTTP_${response.status || 502}`,
      body?.error?.message || `Centaur returned HTTP ${response.status || 502}.`,
      body?.requestId,
    );
  }

  const results = (Array.isArray(body?.data?.results) ? body.data.results : [])
    .map(normalizeListedAsset)
    .filter(Boolean);
  const value = {
    results,
    meta: body?.data?.meta || {},
    requestId: body?.requestId || null,
  };
  assetListCache.set(cacheKey, { at: Date.now(), value });
  return value;
}

/**
 * @param {string} path
 * @param {URLSearchParams} params
 * @param {AbortSignal} [signal]
 */
async function centaurGet(path, params, signal) {
  const { apiKey, baseUrl, configured } = resolveCentaurRestConfig();
  if (!configured) {
    throw new CentaurApiError(
      503,
      "NOT_CONFIGURED",
      centaurRestNotConfiguredMessage(),
    );
  }
  const url = new URL(path, `${baseUrl}/`);
  url.search = params.toString();
  const timeout = AbortSignal.timeout(12_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "x-api-key": apiKey,
      accept: "application/json",
    },
    redirect: "error",
    cache: "no-store",
    credentials: "omit",
    signal: requestSignal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true) {
    throw new CentaurApiError(
      response.status || 502,
      body?.error?.code || `HTTP_${response.status || 502}`,
      body?.error?.message || `Centaur returned HTTP ${response.status || 502}.`,
      body?.requestId,
    );
  }
  return body;
}

function positiveIds(values, max = 40) {
  const ids = [];
  for (const value of values || []) {
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
    if (ids.length >= max) break;
  }
  return ids;
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Position marks for feed event position ids.
 * `openPrice` is the documented entry price. `currentReturnPercentage` is live P&L.
 * A window return is used only when that window is ready and the number is present.
 * @param {{ positionIds?: number[], traderIds?: number[], signal?: AbortSignal }} [opts]
 */
export async function fetchCentaurPositionMarks(opts = {}) {
  const positionIds = positiveIds(opts.positionIds);
  const traderIds = positiveIds(opts.traderIds, 20);
  if (!positionIds.length) return { results: [], requestId: null };

  const wanted = new Set(positionIds);
  /** @type {Map<number, Record<string, unknown>>} */
  const history = new Map();
  let cursor = "";
  let requestId = null;
  for (let page = 0; page < 3; page += 1) {
    const params = new URLSearchParams({
      limit: "100",
      positionIds: positionIds.join(","),
    });
    if (cursor) params.set("cursor", cursor);
    const body = await centaurGet("/v2/positions", params, opts.signal);
    requestId = body?.requestId || requestId;
    for (const row of Array.isArray(body?.data?.results) ? body.data.results : []) {
      const id = Number(row?.id);
      if (wanted.has(id)) history.set(id, row);
    }
    cursor = String(body?.data?.meta?.nextCursor || "").trim();
    if (!cursor || history.size >= wanted.size) break;
  }

  /** @type {Map<number, Record<string, unknown>>} */
  const open = new Map();
  if (traderIds.length) {
    cursor = "";
    for (let page = 0; page < 3; page += 1) {
      const params = new URLSearchParams({
        limit: "100",
        traderIds: traderIds.join(","),
      });
      if (cursor) params.set("cursor", cursor);
      const body = await centaurGet("/v2/positions/open", params, opts.signal);
      requestId = body?.requestId || requestId;
      for (const row of Array.isArray(body?.data?.results) ? body.data.results : []) {
        const id = Number(row?.id);
        if (wanted.has(id)) open.set(id, row);
      }
      cursor = String(body?.data?.meta?.nextCursor || "").trim();
      if (!cursor || open.size >= wanted.size) break;
    }
  }

  const results = positionIds.map((id) => {
    const row = history.get(id) || null;
    const live = open.get(id) || null;
    const windows = row?.timeBasedPerformances && typeof row.timeBasedPerformances === "object"
      ? row.timeBasedPerformances
      : {};
    let windowReturn = null;
    for (const window of ["7D", "30D", "1D"]) {
      const perf = windows[window];
      const value = finiteNumber(perf?.returnPercentage);
      if (perf?.status === "ready" && value != null) {
        windowReturn = { window, returnPercentage: value };
        break;
      }
    }
    return {
      positionId: id,
      openPrice: finiteNumber(live?.openPrice ?? row?.openPrice),
      quoteSymbol: String(live?.quoteSymbol || row?.quoteSymbol || "").trim() || null,
      currentReturnPercentage: finiteNumber(live?.currentReturnPercentage),
      windowReturn,
    };
  });

  return { results, requestId };
}

/**
 * Trader identity and stats for Inspect Trader.
 * @param {{ traderId: number, signal?: AbortSignal }} opts
 */
export async function fetchCentaurTraderProfile(opts) {
  const traderId = Number(opts?.traderId);
  if (!Number.isSafeInteger(traderId) || traderId <= 0) {
    throw new CentaurApiError(400, "INVALID_TRADER_ID", "traderId must be a positive Centaur trader ID.");
  }
  const params = new URLSearchParams({ traderIds: String(traderId), limit: "1" });
  const directory = await centaurGet("/v2/traders", params, opts.signal);
  const statsParams = new URLSearchParams({ traderIds: String(traderId) });
  let stats = null;
  let statsError = null;
  try {
    stats = await centaurGet("/v2/traders/stats", statsParams, opts.signal);
  } catch (error) {
    statsError = error instanceof CentaurApiError ? error.message : "Could not load trader stats.";
  }
  const identity = (Array.isArray(directory?.data?.results) ? directory.data.results : []).find(
    (row) => Number(row?.id) === traderId,
  ) || null;
  const stat = (Array.isArray(stats?.data?.results) ? stats.data.results : []).find(
    (row) => Number(row?.traderId) === traderId,
  ) || null;
  const applied = stats?.data?.filtersApplied?.appliedTimeRange;
  const sampleRange =
    applied && typeof applied === "object"
      ? {
          startTime: applied.startTime ? String(applied.startTime) : null,
          endTime: applied.endTime ? String(applied.endTime) : null,
        }
      : null;
  return {
    trader: identity,
    stats: stat,
    statsError,
    sampleRange,
    requestId: directory?.requestId || stats?.requestId || null,
  };
}

const ENRICH_CACHE_TTL_MS = 20_000;
const RANKING_CACHE_TTL_MS = 5 * 60_000;
/** @type {Map<string, { at: number, value: object }>} */
const enrichCache = new Map();
/** @type {Map<string, { at: number, value: object }>} */
const rankingCache = new Map();

function idsParam(ids) {
  return uniquePositiveIds(ids).join(",");
}

async function fetchCentaurPages(path, baseParams, signal, { maxPages = 8 } = {}) {
  const results = [];
  let cursor = "";
  let requestId = null;
  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams(baseParams);
    if (cursor) params.set("cursor", cursor);
    const body = await centaurGet(path, params, signal);
    requestId = body?.requestId || requestId;
    const rows = Array.isArray(body?.data?.results) ? body.data.results : [];
    results.push(...rows);
    cursor = String(body?.data?.meta?.nextCursor || "").trim();
    if (!cursor) break;
  }
  return { results, requestId };
}

async function mapPool(items, limit, mapper) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await mapper(items[index], index);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return out;
}

/**
 * GET /v2/traders/rankings — server-side only. Cached briefly.
 * @param {{
 *   metric?: string,
 *   assetIds?: number[],
 *   timeBasedPerformanceWindow?: string,
 *   minPositions?: number,
 *   limit?: number,
 *   signal?: AbortSignal,
 * }} [opts]
 */
export async function fetchCentaurTraderRankings(opts = {}) {
  const metric = String(opts.metric || "avg_return").trim() || "avg_return";
  const window = String(opts.timeBasedPerformanceWindow || "30D").trim() || "30D";
  const minPositions = Number.isFinite(opts.minPositions) ? Math.max(0, Math.floor(opts.minPositions)) : 10;
  const limit = Number.isFinite(opts.limit) ? Math.min(50, Math.max(1, Math.floor(opts.limit))) : 50;
  const assetIds = uniquePositiveIds(opts.assetIds);
  const cacheKey = `${metric}|${window}|${minPositions}|${limit}|${assetIds.join(",")}`;
  const cached = rankingCache.get(cacheKey);
  if (cached && Date.now() - cached.at < RANKING_CACHE_TTL_MS) return cached.value;

  const params = new URLSearchParams({
    metric,
    timeBasedPerformanceWindow: window,
    minPositions: String(minPositions),
    limit: String(limit),
  });
  if (assetIds.length) params.set("assetIds", assetIds.join(","));

  try {
    const body = await centaurGet("/v2/traders/rankings", params, opts.signal);
    const value = {
      results: Array.isArray(body?.data?.results) ? body.data.results : [],
      requestId: body?.requestId || null,
    };
    rankingCache.set(cacheKey, { at: Date.now(), value });
    return value;
  } catch (error) {
    if (error instanceof CentaurApiError && error.status === 422) {
      const value = { results: [], requestId: error.requestId || null };
      rankingCache.set(cacheKey, { at: Date.now(), value });
      return value;
    }
    throw error;
  }
}

/**
 * Cached batch enrichment for the Social Signals first view.
 * Open returns come from /v2/positions/open. Historical 30D returns come from /v2/positions.
 * Rankings stay on the server and join by traderId.
 * @param {{
 *   positionIds?: number[],
 *   traderIds?: number[],
 *   assetIds?: number[],
 *   signal?: AbortSignal,
 * }} [opts]
 */
export async function fetchCentaurSignalEnrichment(opts = {}) {
  const positionIds = uniquePositiveIds(opts.positionIds);
  const traderIds = uniquePositiveIds(opts.traderIds);
  const assetIds = uniquePositiveIds(opts.assetIds);
  const cacheKey = `${positionIds.join(",")}|${traderIds.join(",")}|${assetIds.join(",")}`;
  const cached = enrichCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ENRICH_CACHE_TTL_MS) return cached.value;

  let requestId = null;
  let openRows = [];
  let historyRows = [];

  if (positionIds.length && traderIds.length) {
    const params = new URLSearchParams({ limit: "200" });
    params.set("traderIds", idsParam(traderIds));
    if (assetIds.length) params.set("assetIds", idsParam(assetIds));
    const open = await fetchCentaurPages("/v2/positions/open", params, opts.signal);
    requestId = open.requestId || requestId;
    const wanted = new Set(positionIds);
    openRows = open.results.filter((row) => wanted.has(Number(row?.id)));
  }

  if (positionIds.length) {
    const params = new URLSearchParams({
      limit: "200",
      positionIds: idsParam(positionIds),
    });
    const history = await fetchCentaurPages("/v2/positions", params, opts.signal);
    requestId = history.requestId || requestId;
    const wanted = new Set(positionIds);
    historyRows = history.results.filter((row) => wanted.has(Number(row?.id)));
  }

  const rankingJobs = [
    fetchCentaurTraderRankings({ metric: "avg_return", signal: opts.signal }),
    fetchCentaurTraderRankings({ metric: "win_rate", signal: opts.signal }),
    fetchCentaurTraderRankings({ metric: "median_return", signal: opts.signal }),
    fetchCentaurTraderRankings({ metric: "sharpe_ratio", signal: opts.signal }),
  ];
  const [avgReturn, winRate, medianReturn, sharpe] = await Promise.all(rankingJobs);
  requestId = avgReturn.requestId || winRate.requestId || medianReturn.requestId || sharpe.requestId || requestId;

  const assetRankings = {};
  if (assetIds.length) {
    const ranked = await mapPool(assetIds, 4, async (assetId) => {
      const page = await fetchCentaurTraderRankings({
        metric: "avg_return",
        assetIds: [assetId],
        signal: opts.signal,
      });
      return { assetId, results: page.results, requestId: page.requestId };
    });
    for (const row of ranked) {
      assetRankings[row.assetId] = row.results;
      requestId = row.requestId || requestId;
    }
  }

  const value = {
    ...buildSignalEnrichment({
      positionIds,
      openRows,
      historyRows,
      avgReturnRows: avgReturn.results,
      winRateRows: winRate.results,
      medianReturnRows: medianReturn.results,
      sharpeRows: sharpe.results,
      assetRankings,
    }),
    requestId,
  };
  enrichCache.set(cacheKey, { at: Date.now(), value });
  return value;
}
