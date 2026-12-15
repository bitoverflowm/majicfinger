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
