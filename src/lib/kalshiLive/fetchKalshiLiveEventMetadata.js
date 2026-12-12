/**
 * Fetch Kalshi event metadata (featured/image + market_details[].image_url) once per event.
 *
 * @param {{ eventTicker: string; signal?: AbortSignal }} opts
 * @returns {Promise<Record<string, unknown>>}
 */
export async function fetchKalshiLiveEventMetadata(opts) {
  const eventTicker = String(opts.eventTicker || "").trim().toUpperCase();
  if (!eventTicker) throw new Error("Event ticker is required.");

  const qs = new URLSearchParams({ ticker: eventTicker });
  const res = await fetch(`/api/integrations/kalshi-live/events/metadata?${qs}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal: opts.signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof body?.message === "string"
        ? body.message
        : typeof body?.error === "string"
          ? body.error
          : res.statusText || "Event metadata request failed";
    const err = new Error(msg);
    // @ts-expect-error status for callers
    err.status = res.status;
    throw err;
  }
  return body && typeof body === "object" ? body : {};
}
