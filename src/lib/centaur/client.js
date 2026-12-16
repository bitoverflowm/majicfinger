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

function assetCacheKey({ assetClass, search, cursor, limit }) {
  return `${assetClass || ""}|${search || ""}|${cursor || ""}|${limit}`;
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
  };
}

/**
 * GET /v2/assets — server-side only. Cache by class, search, cursor, and limit.
 * @param {{
 *   assetClass?: string | null,
 *   search?: string | null,
 *   limit?: number,
 *   cursor?: string | null,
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
  const cacheKey = assetCacheKey({ assetClass, search, cursor, limit });
  const cached = assetListCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ASSET_CACHE_TTL_MS) return cached.value;

  const url = new URL("/v2/assets", `${baseUrl}/`);
  url.searchParams.set("limit", String(limit));
  if (assetClass) url.searchParams.set("assetClass", assetClass);
  if (search) url.searchParams.set("search", search);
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
