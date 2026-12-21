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
  signalPostedMarker,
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

export type OverlayLoadProgress = {
  layer: OverlayLayer;
  loaded: number;
  total: number | null;
};

type LayerState = {
  key: string;
  status: string;
  note: string | null;
  markers: OverlayMarker[];
  loaded: number;
  total: number | null;
  partial?: boolean;
  nextCursor?: string | null;
  requestedStartMs?: number | null;
  appliedStartMs?: number | null;
  pageStartMs?: number | null;
  pageEndMs?: number | null;
};

const NARROWED_NOTE = "Partial coverage. Centaur narrowed the requested dates.";

function parseStartMs(value: unknown) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function startNarrowed(requestedStartMs: number | null | undefined, appliedStartMs: number | null | undefined) {
  return requestedStartMs != null && appliedStartMs != null && appliedStartMs > requestedStartMs + 60_000;
}

const EMPTY: LayerState = { key: "", status: "idle", note: null, markers: [], loaded: 0, total: null };

function mergeMarkers(current: OverlayMarker[], incoming: OverlayMarker[]) {
  if (!incoming.length) return current;
  const seen = new Set(current.map((marker) => marker.id));
  const next = current.slice();
  for (const marker of incoming) {
    if (!marker?.id || seen.has(marker.id)) continue;
    seen.add(marker.id);
    next.push(marker);
  }
  return next;
}

async function readOverlayEvents(response: Response, onEvent: (event: Record<string, unknown>) => void) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("ndjson") || !response.body) {
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    onEvent({ type: "done", ...(body || {}), status: body?.status || (response.ok ? "ok" : "unavailable") });
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const flush = (chunk: string, done: boolean) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = done ? "" : lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        onEvent(JSON.parse(trimmed) as Record<string, unknown>);
      } catch {
        /* skip a broken line and keep the stamps already shown */
      }
    }
    if (done && buffer.trim()) {
      try {
        onEvent(JSON.parse(buffer.trim()) as Record<string, unknown>);
      } catch {
        /* ignore a trailing partial line */
      }
      buffer = "";
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    flush(value ? decoder.decode(value, { stream: !done }) : "", done);
    if (done) break;
  }
}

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
        else if (prev[layer].key !== activeKeys[layer]) {
          next[layer] = { key: activeKeys[layer], status: "loading", note: null, markers: [], loaded: 0, total: null };
        }
      }
      return next;
    });

    for (const layer of requests) {
      const key = activeKeys[layer as OverlayLayer];
      if (!key) continue;
      const apply = (patch: (current: LayerState) => LayerState) => {
        setLayers((prev) => {
          if (!acceptOverlayResponse(activeKeys[layer as OverlayLayer], key)) return prev;
          const current = prev[layer as OverlayLayer];
          if (current.key && current.key !== key) return prev;
          return { ...prev, [layer]: patch(current.key === key ? current : { ...EMPTY, key, status: "loading" }) };
        });
      };

      let finished = false;
      void fetch("/api/social-signals/chart-overlays", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson, application/json" },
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
        .then((response) =>
          readOverlayEvents(response, (event) => {
            if (controller.signal.aborted) return;
            const type = String(event.type || "");
            if (type === "progress") {
              const loaded = Number(event.loaded);
              const total = event.total == null ? null : Number(event.total);
              apply((current) => ({
                ...current,
                key,
                status: "loading",
                loaded: Number.isFinite(loaded) ? loaded : current.loaded,
                total: total != null && Number.isFinite(total) ? total : null,
              }));
              return;
            }
            if (type === "markers") {
              const incoming = Array.isArray(event.markers) ? (event.markers as OverlayMarker[]) : [];
              apply((current) => ({
                ...current,
                key,
                status: "loading",
                markers: mergeMarkers(current.markers, incoming),
              }));
              return;
            }
            if (type === "done" || event.status) {
              finished = true;
              const markers = Array.isArray(event.markers) ? (event.markers as OverlayMarker[]) : [];
              const appliedStartMs = layer === "centaur" ? parseStartMs(event.appliedStart) : null;
              const narrowed = layer === "centaur" && startNarrowed(windowMs.startMs, appliedStartMs);
              const nextCursor = typeof event.nextCursor === "string" ? event.nextCursor : null;
              const partial = event.partial === true || narrowed || Boolean(nextCursor);
              const serverNote = (event.note || event.error || null) as string | null;
              apply((current) => ({
                key,
                status: String(event.status || "ok"),
                note: narrowed && !String(serverNote || "").includes("Partial coverage") ? NARROWED_NOTE : serverNote,
                markers: layer === "centaur" ? mergeMarkers(current.markers, markers) : markers.length ? markers : current.markers,
                loaded: current.total ?? current.loaded,
                total: current.total,
                partial,
                nextCursor,
                requestedStartMs: windowMs.startMs,
                appliedStartMs,
                pageStartMs: windowMs.startMs,
                pageEndMs: windowMs.endMs,
              }));
            }
          }),
        )
        .then(() => {
          if (finished || controller.signal.aborted) return;
          apply((current) => ({
            ...current,
            key,
            status: current.markers.length ? "ok" : "unavailable",
            note: current.note || (current.markers.length ? null : "Overlay lookup failed."),
          }));
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) return;
          apply((current) => ({
            key,
            status: "unavailable",
            note: "Overlay lookup failed.",
            markers: current.markers,
            loaded: current.loaded,
            total: current.total,
          }));
        });
    }

    return () => controller.abort();
  }, [market, windowMs, eventTitle, contractLabel, assetId, enabled.news, enabled.centaur, whalesOn, activeKeys]);

  const seed = useMemo(() => {
    if (!enabled.centaur || !windowMs) return [];
    const posted = signalPostedMarker(item) as OverlayMarker | null;
    if (!posted) return [];
    const start = windowMs.startMs / 1000;
    const end = windowMs.endMs / 1000;
    if (posted.time < start || posted.time > end + 60) return [];
    return [posted];
  }, [enabled.centaur, item, windowMs]);

  const loadMoreCentaur = () => {
    const key = activeKeys.centaur;
    const cursor = layers.centaur.nextCursor;
    const requestedStartMs = layers.centaur.requestedStartMs ?? windowMs?.startMs ?? null;
    const appliedStartMs = layers.centaur.appliedStartMs ?? null;
    const earlierGap = startNarrowed(requestedStartMs, appliedStartMs);
    if (!enabled.centaur || !market || !windowMs || !key) return;
    if (!cursor && !earlierGap) return;
    const startMs = cursor ? layers.centaur.pageStartMs ?? windowMs.startMs : requestedStartMs;
    const endMs = cursor ? layers.centaur.pageEndMs ?? windowMs.endMs : appliedStartMs;
    if (startMs == null || endMs == null || endMs <= startMs) return;
    const controller = new AbortController();
    void fetch("/api/social-signals/chart-overlays", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson, application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        layer: "centaur",
        venue: market.venue,
        conditionId: market.conditionId || "",
        ticker: market.ticker || "",
        question: market.question || "",
        eventTitle,
        contractLabel,
        assetId,
        startMs,
        endMs,
        cursor: cursor || undefined,
      }),
    }).then((response) =>
      readOverlayEvents(response, (event) => {
        const type = String(event.type || "");
        if (type === "markers") {
          const incoming = Array.isArray(event.markers) ? (event.markers as OverlayMarker[]) : [];
          setLayers((prev) => {
            if (prev.centaur.key !== key) return prev;
            return { ...prev, centaur: { ...prev.centaur, markers: mergeMarkers(prev.centaur.markers, incoming) } };
          });
        }
        if (type === "done" || event.status) {
          const markers = Array.isArray(event.markers) ? (event.markers as OverlayMarker[]) : [];
          const nextApplied = parseStartMs(event.appliedStart);
          setLayers((prev) => {
            if (prev.centaur.key !== key) return prev;
            const visibleStart = prev.centaur.requestedStartMs ?? windowMs.startMs;
            const appliedStartMsNext = cursor
              ? prev.centaur.appliedStartMs ?? null
              : nextApplied ?? prev.centaur.appliedStartMs ?? null;
            const stillNarrowed = startNarrowed(visibleStart, appliedStartMsNext);
            const nextCursor = typeof event.nextCursor === "string" ? event.nextCursor : null;
            const partial = event.partial === true || stillNarrowed || Boolean(nextCursor);
            const serverNote = (event.note || event.error || null) as string | null;
            const note = stillNarrowed
              ? NARROWED_NOTE
              : partial
                ? String(serverNote || "Partial coverage. Centaur paging stopped before the requested window was exhausted.")
                : serverNote;
            return {
              ...prev,
              centaur: {
                ...prev.centaur,
                status: String(event.status || "ok"),
                note,
                markers: mergeMarkers(prev.centaur.markers, markers),
                partial,
                nextCursor,
                requestedStartMs: visibleStart,
                appliedStartMs: appliedStartMsNext,
                pageStartMs: startMs,
                pageEndMs: endMs,
              },
            };
          });
        }
      }),
    ).catch(() => {
      setLayers((prev) => {
        if (prev.centaur.key !== key) return prev;
        const stillNarrowed = startNarrowed(prev.centaur.requestedStartMs, prev.centaur.appliedStartMs);
        if (!stillNarrowed && !prev.centaur.nextCursor) return prev;
        return {
          ...prev,
          centaur: {
            ...prev.centaur,
            partial: true,
            note: stillNarrowed ? NARROWED_NOTE : prev.centaur.note,
          },
        };
      });
    });
  };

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

  const centaurGap = startNarrowed(layers.centaur.requestedStartMs, layers.centaur.appliedStartMs);
  const centaurNote =
    enabled.centaur && centaurGap && !String(layers.centaur.note || "").includes("Partial coverage")
      ? NARROWED_NOTE
      : enabled.centaur
        ? layers.centaur.note
        : null;
  const notes = [enabled.news ? layers.news.note : null, centaurNote, whalesOn ? layers.whales.note : null].filter(
    Boolean,
  ) as string[];

  const loading = (["news", "centaur", "whales"] as OverlayLayer[])
    .filter((layer) => {
      const on = layer === "whales" ? whalesOn : enabled[layer];
      return on && layers[layer].key === activeKeys[layer] && layers[layer].status === "loading";
    })
    .map((layer) => ({ layer, loaded: layers[layer].loaded, total: layers[layer].total }));

  const centaurMore = Boolean(
    enabled.centaur &&
      layers.centaur.key === activeKeys.centaur &&
      (layers.centaur.partial || centaurGap) &&
      (layers.centaur.nextCursor || centaurGap),
  );

  return { markers, notes, layers, activeKeys, loading, centaurMore, loadMoreCentaur };
}
