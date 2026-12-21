import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { loadChartOverlay } from "@/lib/socialSignals/chartOverlayLoad";
import {
  centaurHistoryCacheKey,
  overlayContractKey,
  overlayResultKey,
  overlayWindowKey,
  whaleRequestAllowed,
} from "@/lib/socialSignals/chartOverlays";

/**
 * POST /api/social-signals/chart-overlays
 * Body: one enabled layer for the active slide and visible chart window.
 * Streams newline-delimited progress and markers, then a final done event.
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
  const cacheKey =
    layer === "centaur"
      ? centaurHistoryCacheKey(Number(req.body?.assetId) || 0, startMs, endMs)
      : overlayResultKey({
          contract,
          layer,
          context,
          window: overlayWindowKey(startMs, endMs),
        });

  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").trim();
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim() || "http";
  const origin = host ? `${proto}://${host}` : "";

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on("close", onClose);

  res.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const emit = (event) => {
    if (res.writableEnded || controller.signal.aborted) return;
    res.write(`${JSON.stringify(event)}\n`);
    if (typeof res.flush === "function") res.flush();
  };

  try {
    emit({ type: "progress", layer, loaded: 0, total: null });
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
        cursor: String(req.body?.cursor || "").trim() || null,
        cacheKey: layer === "centaur" && req.body?.cursor ? "" : cacheKey,
        origin,
      },
      controller.signal,
      emit,
    );
    emit({ type: "done", ...result, key: cacheKey, layer });
    res.end();
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error("[social-signals/chart-overlays]", error);
      emit({
        type: "done",
        status: "unavailable",
        error: error instanceof Error ? error.message : "Overlay lookup failed",
        note: error instanceof Error ? error.message : "Overlay lookup failed",
        markers: [],
        layer,
      });
    }
    if (!res.writableEnded) res.end();
  } finally {
    res.off("close", onClose);
  }
}
