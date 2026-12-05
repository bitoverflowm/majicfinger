/**
 * Short client cache + in-flight dedupe for DualVenue explore fetches.
 * Dialog remounts / Strict Mode / feed chip thrash otherwise re-hit the API
 * and trip the soft IP rate limit (empty listings / 429).
 *
 * Never caches empty market lists (a 200 with markets:[] from a soft failure
 * was sticky for 45s and left Duplicate Rerun on “No markets for this feed”).
 * Never attaches a caller AbortSignal to the shared fetch — Strict Mode abort
 * of the first mount must not poison the remount’s in-flight promise.
 */

const DEFAULT_TTL_MS = 45_000;

/** @type {Map<string, { at: number, body: object }>} */
const cache = new Map();
/** @type {Map<string, Promise<object>>} */
const inflight = new Map();

/**
 * @param {unknown} body
 */
function isUsableExploreBody(body) {
  if (!body || typeof body !== "object") return false;
  const markets = /** @type {{ markets?: unknown }} */ (body).markets;
  return Array.isArray(markets) && markets.length > 0;
}

/**
 * @param {string | URLSearchParams} params
 * @param {{
 *   signal?: AbortSignal | null,
 *   ttlMs?: number,
 *   fetcher: (signal?: AbortSignal | null) => Promise<object>,
 * }} options
 * @returns {Promise<object>}
 */
export async function fetchDualVenueExploreCached(params, options) {
  const key = String(params || "");
  const ttlMs = Math.max(1_000, Math.floor(Number(options?.ttlMs) || DEFAULT_TTL_MS));
  const callerSignal = options?.signal || null;

  if (callerSignal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs && isUsableExploreBody(hit.body)) {
    return hit.body;
  }
  // Drop stale empty / unusable entries so a prior soft-empty cannot stick.
  if (hit && !isUsableExploreBody(hit.body)) cache.delete(key);

  let pending = inflight.get(key);
  if (!pending) {
    // Shared fetch is not tied to any one dialog mount’s AbortSignal.
    pending = (async () => {
      const body = await options.fetcher(null);
      if (isUsableExploreBody(body)) {
        cache.set(key, { at: Date.now(), body });
      } else {
        cache.delete(key);
      }
      return body;
    })().finally(() => {
      inflight.delete(key);
    });
    inflight.set(key, pending);
  }

  const body = await new Promise((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (callerSignal) {
      if (callerSignal.aborted) {
        onAbort();
        return;
      }
      callerSignal.addEventListener("abort", onAbort, { once: true });
    }
    pending.then(
      (value) => {
        callerSignal?.removeEventListener?.("abort", onAbort);
        resolve(value);
      },
      (err) => {
        callerSignal?.removeEventListener?.("abort", onAbort);
        reject(err);
      },
    );
  });

  return body;
}

/** Test helper. */
export function clearDualVenueExploreClientCache() {
  cache.clear();
  inflight.clear();
}
