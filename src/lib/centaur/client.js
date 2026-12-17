import { isCentaurAssetClass, resolveCentaurRestConfig } from "@/lib/centaur/config";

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
 *   signal?: AbortSignal,
 * }} [opts]
 */
export async function fetchCentaurPartnerFeed(opts = {}) {
  const { apiKey, baseUrl, configured } = resolveCentaurRestConfig();
  if (!configured) {
    throw new CentaurApiError(
      503,
      "NOT_CONFIGURED",
      "Centaur REST is not configured. Set CENTAUR_REST_DEV on the server.",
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
      "Centaur REST is not configured. Set CENTAUR_REST_DEV on the server.",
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
      "Centaur REST is not configured. Set CENTAUR_REST_DEV on the server.",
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
