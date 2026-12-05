/**
 * Short client cache + in-flight dedupe for DualVenue explore fetches.
 * Dialog remounts / Strict Mode / feed chip thrash otherwise re-hit the API
 * and trip the soft IP rate limit (empty listings / 429).
 */

const DEFAULT_TTL_MS = 45_000;

/** @type {Map<string, { at: number, body: object }>} */
const cache = new Map();
/** @type {Map<string, Promise<object>>} */
const inflight = new Map();

/**
 * @param {string | URLSearchParams} params
 * @param {{
 *   signal?: AbortSignal | null,
 *   ttlMs?: number,
 *   fetcher: () => Promise<object>,
 * }} options
 * @returns {Promise<object>}
 */
export async function fetchDualVenueExploreCached(params, options) {
  const key = String(params || "");
  const ttlMs = Math.max(1_000, Math.floor(Number(options?.ttlMs) || DEFAULT_TTL_MS));
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) {
    return hit.body;
  }
  const pending = inflight.get(key);
  if (pending) return pending;

  const run = (async () => {
    const body = await options.fetcher();
    if (!options?.signal?.aborted) {
      cache.set(key, { at: Date.now(), body });
    }
    return body;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, run);
  return run;
}

/** Test helper. */
export function clearDualVenueExploreClientCache() {
  cache.clear();
  inflight.clear();
}
