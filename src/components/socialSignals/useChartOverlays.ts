"use client";

import { useEffect, useMemo, useState } from "react";

import type { FeedItem } from "@/components/socialSignals/SocialSignalCard";
import type { SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";
import {
  acceptOverlayResponse,
  overlayContractKey,
  overlayResultKey,
  overlayWindowKey,
  plannedOverlayRequests,
  seedCentaurTrades,
  whaleRequestAllowed,
} from "@/lib/socialSignals/chartOverlays";

export type OverlayLayer = "news" | "centaur" | "whales";

export type OverlayMarker = {
  id: string;
  layer: OverlayLayer;
  time: number;
  rail?: boolean;
  odds?: number | null;
  label?: string;
  avatarUrl?: string | null;
  initials?: string;
  traderId?: number | null;
  detail?: Record<string, unknown>;
};

export type OverlayToggles = { news: boolean; centaur: boolean; whales: boolean };

type LayerState = {
  key: string;
  status: string;
  note: string | null;
  markers: OverlayMarker[];
};

const EMPTY: LayerState = { key: "", status: "idle", note: null, markers: [] };

export function useChartOverlays({
  market,
  item,
  assetId,
  eventTitle,
  contractLabel,
  enabled,
  windowMs,
}: {
  market: SocialRelatedMarket | null;
  item: FeedItem;
  assetId: number | null;
  eventTitle: string;
  contractLabel: string;
  enabled: OverlayToggles;
  windowMs: { startMs: number; endMs: number } | null;
}) {
  const [layers, setLayers] = useState<Record<OverlayLayer, LayerState>>({
    news: EMPTY,
    centaur: EMPTY,
    whales: EMPTY,
  });

  const contract = overlayContractKey(market);
  const windowKey = windowMs ? overlayWindowKey(windowMs.startMs, windowMs.endMs) : "";
  const context = `${market?.question || ""}~${eventTitle}~${assetId || ""}`;
  const whalesOn = Boolean(enabled.whales && market && whaleRequestAllowed(market.venue, market.conditionId));

  const activeKeys = useMemo(() => {
    const keys: Record<OverlayLayer, string> = { news: "", centaur: "", whales: "" };
    if (!market || !windowKey) return keys;
    if (enabled.news) keys.news = overlayResultKey({ contract, layer: "news", context, window: windowKey });
    if (enabled.centaur) keys.centaur = overlayResultKey({ contract, layer: "centaur", context, window: windowKey });
    if (whalesOn) keys.whales = overlayResultKey({ contract, layer: "whales", context, window: windowKey });
    return keys;
  }, [market, windowKey, enabled.news, enabled.centaur, whalesOn, contract, context]);

  useEffect(() => {
    const requests = plannedOverlayRequests({
      news: enabled.news,
      centaur: enabled.centaur,
      whales: whalesOn,
    });
    if (!market || !windowMs || !requests.length) {
      setLayers({ news: EMPTY, centaur: EMPTY, whales: EMPTY });
      return undefined;
    }

    const controller = new AbortController();
    setLayers((prev) => {
      const next = { ...prev };
      for (const layer of ["news", "centaur", "whales"] as OverlayLayer[]) {
        if (!activeKeys[layer]) next[layer] = EMPTY;
        else if (prev[layer].key !== activeKeys[layer]) next[layer] = { key: activeKeys[layer], status: "loading", note: null, markers: [] };
      }
      return next;
    });

    for (const layer of requests) {
      const key = activeKeys[layer as OverlayLayer];
      if (!key) continue;
      const load = (attempt: number) => {
        void fetch("/api/social-signals/chart-overlays", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            layer,
            venue: market.venue,
            conditionId: market.conditionId || "",
            ticker: market.ticker || "",
            question: market.question || "",
            eventTitle,
            contractLabel,
            assetId,
            yesTokenId: market.tokenId || "",
            noTokenId: market.noTokenId || "",
            startMs: windowMs.startMs,
            endMs: windowMs.endMs,
          }),
        })
          .then((response) => response.json().catch(() => null))
          .then((body) => {
            if (controller.signal.aborted) return;
            const status = String(body?.status || "ok");
            const retryable = layer === "news" && ["limited", "busy", "unavailable"].includes(status) && attempt < 2;
            if (retryable) {
              // GDELT cools down for a minute after it asks us to slow down.
              window.setTimeout(() => {
                if (!controller.signal.aborted) load(attempt + 1);
              }, 65_000);
            }
            setLayers((prev) => {
              if (!acceptOverlayResponse(activeKeys[layer as OverlayLayer], key)) return prev;
              if (prev[layer as OverlayLayer].key && prev[layer as OverlayLayer].key !== key) return prev;
              const markers = Array.isArray(body?.markers) ? (body.markers as OverlayMarker[]) : [];
              return {
                ...prev,
                [layer]: {
                  key,
                  status,
                  note: body?.note || body?.error || null,
                  markers,
                },
              };
            });
          })
          .catch((error: unknown) => {
            if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) return;
            setLayers((prev) => {
              if (prev[layer as OverlayLayer].key !== key) return prev;
              return {
                ...prev,
                [layer]: { key, status: "unavailable", note: "Overlay lookup failed.", markers: [] },
              };
            });
          });
      };
      load(0);
    }

    return () => controller.abort();
  }, [market, windowMs, eventTitle, contractLabel, assetId, enabled.news, enabled.centaur, whalesOn, activeKeys]);

  const seed = useMemo(() => {
    if (!enabled.centaur || !windowMs || !assetId) return [];
    return seedCentaurTrades(item, assetId, windowMs.startMs / 1000, windowMs.endMs / 1000) as OverlayMarker[];
  }, [enabled.centaur, item, assetId, windowMs]);

  const markers = useMemo(() => {
    const out: OverlayMarker[] = [];
    const seen = new Set<string>();
    const push = (marker: OverlayMarker) => {
      if (!marker?.id || seen.has(marker.id)) return;
      seen.add(marker.id);
      out.push(marker);
    };
    if (enabled.news && layers.news.key === activeKeys.news) layers.news.markers.forEach(push);
    if (enabled.centaur) {
      seed.forEach(push);
      if (layers.centaur.key === activeKeys.centaur) layers.centaur.markers.forEach(push);
    }
    if (whalesOn && layers.whales.key === activeKeys.whales) layers.whales.markers.forEach(push);
    return out;
  }, [enabled.news, enabled.centaur, whalesOn, layers, activeKeys, seed]);

  const notes = [enabled.news ? layers.news.note : null, enabled.centaur ? layers.centaur.note : null, whalesOn ? layers.whales.note : null].filter(
    Boolean,
  ) as string[];

  return { markers, notes, layers, activeKeys };
}
