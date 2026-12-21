import { kalshiLiveUrl } from "@/lib/kalshiLive/kalshiLiveApiBase";

function queryParam(req, name) {
  const raw = req.query[name];
  return String(Array.isArray(raw) ? raw[0] : raw || "").trim();
}

/**
 * Proxy GET /milestones — optionally scoped by related_event_ticker.
 * @see https://docs.kalshi.com/api-reference/milestones/get-milestones
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  const relatedEventTicker = queryParam(req, "related_event_ticker");
  const cursor = queryParam(req, "cursor");
  const rawLimit = queryParam(req, "limit");
  const limit = rawLimit ? Math.min(200, Math.max(1, Number(rawLimit) || 20)) : 20;

  const qs = new URLSearchParams();
  if (relatedEventTicker) qs.set("related_event_ticker", relatedEventTicker);
  if (cursor) qs.set("cursor", cursor);
  qs.set("limit", String(limit));

  const url = `${kalshiLiveUrl("milestones")}?${qs.toString()}`;

  try {
    const upstream = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const body = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const retryAfter = upstream.headers.get("retry-after");
      if (retryAfter) res.setHeader("Retry-After", retryAfter);
      return res.status(upstream.status >= 400 ? upstream.status : 502).json({
        error:
          typeof body?.message === "string"
            ? body.message
            : typeof body?.error === "string"
              ? body.error
              : upstream.statusText || "Kalshi milestones request failed",
        ...body,
      });
    }
    return res.status(200).json(body);
  } catch (e) {
    return res.status(502).json({
      error: e instanceof Error ? e.message : "Failed to reach Kalshi milestones API",
    });
  }
}
