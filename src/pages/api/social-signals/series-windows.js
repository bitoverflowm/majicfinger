import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { loadSeriesWindows } from "@/lib/socialSignals/seriesWindows";

function queryParam(req, name) {
  const raw = req.query[name];
  return String(Array.isArray(raw) ? raw[0] : raw || "").trim();
}

/**
 * GET /api/social-signals/series-windows
 * venue=polymarket&seriesId=...
 * venue=kalshi&seriesTicker=...
 *
 * On-demand series windows. Does not infer series membership from slug text.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Use GET" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "social-series-windows",
      max: 40,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  try {
    const payload = await loadSeriesWindows({
      venue: queryParam(req, "venue"),
      seriesId: queryParam(req, "seriesId"),
      seriesTicker: queryParam(req, "seriesTicker"),
      eventId: queryParam(req, "eventId"),
    });
    return res.status(200).json(payload);
  } catch (error) {
    const status = Number(error?.status);
    return res.status(status >= 400 && status < 600 ? status : 502).json({
      error: error instanceof Error ? error.message : "Series windows unavailable",
    });
  }
}
