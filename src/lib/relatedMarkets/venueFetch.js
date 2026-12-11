/**
 * Same-origin venue proxy fetch with Retry-After / exponential backoff on 429.
 */

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

function retryAfterMs(res, attempt) {
  const header = Number(res.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(30_000, header * 1000);
  return Math.min(30_000, 1000 * 2 ** Math.min(attempt, 4));
}

/**
 * @param {string} url
 * @param {{
 *   signal?: AbortSignal,
 *   retries?: number,
 *   minGapMs?: number,
 * }} [opts]
 */
export async function venueFetchJson(url, opts = {}) {
  const retries = opts.retries ?? 5;
  const minGapMs = opts.minGapMs ?? 0;
  if (minGapMs > 0) await sleep(minGapMs, opts.signal);

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal: opts.signal,
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { res, body };

    const rateLimited =
      res.status === 429 || /too many requests|rate limit/i.test(String(body?.message || body?.error || ""));
    lastError = new Error(
      typeof body?.message === "string"
        ? body.message
        : typeof body?.error === "string"
          ? body.error
          : res.statusText || "Request failed",
    );
    // @ts-expect-error status for callers
    lastError.status = res.status;

    if (rateLimited && attempt < retries) {
      await sleep(retryAfterMs(res, attempt), opts.signal);
      continue;
    }
    throw lastError;
  }
  throw lastError || new Error("Request failed");
}
