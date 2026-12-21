import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { loadChartOverlay } from "@/lib/socialSignals/chartOverlayLoad";
import {
  overlayContractKey,
  overlayResultKey,
  overlayWindowKey,
  whaleRequestAllowed,
} from "@/lib/socialSignals/chartOverlays";

/**
 * POST /api/social-signals/chart-overlays
 * Body: one enabled layer for the active slide and visible chart window.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Use POST" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "social-chart-overlays",
      max: 40,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const layer = String(req.body?.layer || "").trim();
  if (!["news", "centaur", "whales"].includes(layer)) {
    return res.status(400).json({ error: "layer must be news, centaur, or whales", markers: [] });
  }

  const venue = String(req.body?.venue || "").trim();
  const conditionId = String(req.body?.conditionId || "").trim();
  const ticker = String(req.body?.ticker || "").trim();
  if (layer === "whales" && !whaleRequestAllowed(venue, conditionId)) {
    return res.status(200).json({
      status: "rejected",
      markers: [],
      note: "Whale Buys is available on Polymarket only.",
    });
  }

  const startMs = Number(req.body?.startMs);
  const endMs = Number(req.body?.endMs);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return res.status(400).json({ error: "startMs and endMs must bound the visible chart window", markers: [] });
  }

  const contract = overlayContractKey({ venue, conditionId, ticker });
  if (!contract || contract.endsWith(":")) {
    return res.status(400).json({ error: "An exact contract id is required", markers: [] });
  }

  const context = [
    String(req.body?.question || "").slice(0, 180),
    String(req.body?.eventTitle || "").slice(0, 120),
    String(req.body?.assetId || ""),
  ].join("~");
  const cacheKey = overlayResultKey({
    contract,
    layer,
    context,
    window: overlayWindowKey(startMs, endMs),
  });

  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim() || "http";
  const origin = host ? `${proto}://${host}` : "";

  try {
    const result = await loadChartOverlay(
      {
        layer,
        venue,
        conditionId,
        ticker,
        question: String(req.body?.question || "").slice(0, 240),
        eventTitle: String(req.body?.eventTitle || "").slice(0, 180),
        contractLabel: String(req.body?.contractLabel || "").slice(0, 180),
        assetId: Number(req.body?.assetId) || null,
        yesTokenId: String(req.body?.yesTokenId || "").trim(),
        noTokenId: String(req.body?.noTokenId || "").trim(),
        startMs,
        endMs,
        cacheKey,
        origin,
      },
      undefined,
    );
    res.setHeader("Cache-Control", "private, max-age=30");
    return res.status(200).json({ ...result, key: cacheKey });
  } catch (error) {
    console.error("[social-signals/chart-overlays]", error);
    return res.status(502).json({
      status: "unavailable",
      error: error instanceof Error ? error.message : "Overlay lookup failed",
      markers: [],
    });
  }
}
