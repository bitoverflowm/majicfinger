"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { OverlayMarker } from "@/components/socialSignals/useChartOverlays";
import { UserAvatar } from "@/components/ui/user-avatar";
import { chartValueAtTime, clusterMarkers, placeOverlayCard, spreadWhaleMarkers, whaleOddsForChart } from "@/lib/socialSignals/chartOverlays";
import { LIVELINE_PAD, livelineLineLayout } from "@/lib/socialSignals/livelineProjection";
import { cn } from "@/lib/utils";

const RING: Record<string, string> = {
  news: "#c4a574",
  centaur: "#7aa2ff",
  whales: "#28CC95",
};

function formatFillNumber(value: number, digits: number) {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(value);
}

function formatUnderlyingPrice(value: number) {
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: abs >= 1 ? 2 : 0,
    maximumFractionDigits: digits,
  }).format(value);
}

function clusterRowLabel(marker: OverlayMarker) {
  if (marker.layer === "whales") {
    const wallet = String(marker.detail?.wallet || "");
    const short = wallet.length > 12 ? `${wallet.slice(0, 6)}…${wallet.slice(-4)}` : wallet || "Wallet";
    return `${short} · ${String(marker.detail?.outcomeLabel || "Buy")}`;
  }
  if (marker.layer === "news") return String(marker.detail?.headline || marker.label || "News");
  return String(marker.detail?.traderName || marker.label || marker.id);
}

function formatWhen(detail: Record<string, unknown> | undefined) {
  const ms = Number(detail?.timeMs);
  const sec = Number(detail?.timeSec);
  const date = Number.isFinite(ms) ? new Date(ms) : Number.isFinite(sec) ? new Date(sec * 1000) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function CentaurDetail({
  marker,
  onInspectTrader,
}: {
  marker: OverlayMarker;
  onInspectTrader?: (traderId: number, name: string) => void;
}) {
  const detail = marker.detail || {};
  const price = detail.price == null ? null : Number(detail.price);
  const messageId = String(detail.messageId || "").trim();
  const [source, setSource] = useState<{ status: string; text?: string; url?: string; writtenAt?: string; error?: string } | null>(null);

  useEffect(() => {
    if (!messageId) return undefined;
    const controller = new AbortController();
    setSource({ status: "loading" });
    void fetch("/api/social-signals/centaur-message", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ messageId }),
      signal: controller.signal,
    })
      .then((response) => response.json())
      .then((body) => {
        if (controller.signal.aborted) return;
        if (body?.status === "ok" && body.message) {
          setSource({
            status: "ok",
            text: String(body.message.text || ""),
            url: String(body.message.url || ""),
            writtenAt: String(body.message.writtenAt || ""),
          });
          return;
        }
        setSource({
          status: String(body?.status || "unavailable"),
          error: String(body?.error || (body?.status === "denied" ? "Centaur source access was denied." : "Source message unavailable.")),
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSource({ status: "unavailable", error: "Source message unavailable." });
      });
    return () => controller.abort();
  }, [messageId]);

  const reportLabels = Array.isArray(detail.reportLabels) ? detail.reportLabels.map((label) => String(label)) : [];
  return (
    <div className="space-y-1" data-centaur-detail="">
      <p className="text-[12px] font-medium">{String(detail.traderName || marker.label || "Trader")}</p>
      <p className="text-[11px]">
        {[detail.action, detail.direction].filter(Boolean).join(" · ") || "Underlying action"}
        {reportLabels.length ? ` · ${reportLabels.join(" · ")}` : ""}
      </p>
      {price != null && Number.isFinite(price) ? (
        <p className="text-[11px] tabular-nums" data-centaur-underlying-price="">
          {String(detail.priceKind || "Price")} {formatUnderlyingPrice(price)}
          {detail.quoteSymbol ? ` ${detail.quoteSymbol}` : ""}
          {detail.priceStatus && detail.priceStatus !== "final" ? ` · ${detail.priceStatus}` : ""}
        </p>
      ) : null}
      <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]">
        Event time {formatWhen(detail)}
      </p>
      {source?.writtenAt ? (
        <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]" data-centaur-posted="">
          Posted {new Date(source.writtenAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
        </p>
      ) : null}
      <p className="text-[10px] leading-4 text-[#6f675e] dark:text-[#9a9288]">{String(detail.venueNote || "")}</p>
      {source?.status === "loading" ? <p className="text-[11px]">Loading source…</p> : null}
      {source?.text ? <p className="text-[11px] leading-4" data-centaur-source-text="">{source.text}</p> : null}
      {source?.error ? <p className="text-[11px] text-[#6f675e] dark:text-[#9a9288]">{source.error}</p> : null}
      {/^https?:\/\//i.test(String(source?.url || detail.sourceUrl || "")) ? (
        <a href={String(source?.url || detail.sourceUrl)} target="_blank" rel="noreferrer" className="block truncate text-[11px] underline">
          {String(source?.url || detail.sourceUrl)}
        </a>
      ) : null}
      {marker.traderId ? (
        <button
          type="button"
          className="text-[11px] font-medium underline"
          onClick={() => onInspectTrader?.(marker.traderId as number, String(detail.traderName || marker.label || "Trader"))}
        >
          Trader profile
        </button>
      ) : null}
    </div>
  );
}

function DetailBody({
  marker,
  onInspectTrader,
  onResearchHolder,
}: {
  marker: OverlayMarker;
  onInspectTrader?: (traderId: number, name: string) => void;
  onResearchHolder?: () => void;
}) {
  const detail = marker.detail || {};
  if (detail.kind === "news") {
    return (
      <div className="space-y-1">
        <p className="text-[12px] font-medium leading-4">{String(detail.headline || "")}</p>
        <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]">
          {String(detail.publisher || "Publisher")} · {String(detail.timeLabel || "First seen")} {formatWhen(detail)}
        </p>
        {detail.url ? (
          <a href={String(detail.url)} target="_blank" rel="noreferrer" className="text-[11px] font-medium underline">
            Original article
          </a>
        ) : null}
      </div>
    );
  }
  if (detail.kind === "signal") {
    return (
      <div className="space-y-1">
        <p className="text-[12px] font-medium">Signal posted</p>
        <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]">
          {String(detail.traderName || "Trader")} · {formatWhen(detail)}
        </p>
        {/^https?:\/\//i.test(String(detail.sourceUrl || "")) ? (
          <a href={String(detail.sourceUrl)} target="_blank" rel="noreferrer" className="block truncate text-[11px] underline">
            {String(detail.sourceUrl)}
          </a>
        ) : null}
      </div>
    );
  }
  if (detail.kind === "centaur") {
    return <CentaurDetail marker={marker} onInspectTrader={onInspectTrader} />;
  }
  if (detail.kind === "whale") {
    return (
      <div className="space-y-1">
        {detail.traderName ? <p className="text-[12px] font-medium">{String(detail.traderName)}</p> : null}
        <p className="break-all font-mono text-[11px]">{String(detail.wallet || "")}</p>
        <p className="text-[12px] font-medium">{String(detail.outcomeLabel || "")}</p>
        <p className="text-[11px] tabular-nums">
          {detail.shares != null ? `${formatFillNumber(Number(detail.shares), 2)} shares` : "Shares unknown"}
          {detail.fillPrice != null ? ` · fill ${formatFillNumber(Number(detail.fillPrice), 4)}` : ""}
          {detail.notional != null ? ` · $${formatFillNumber(Number(detail.notional), 2)}` : ""}
        </p>
        <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]">{formatWhen(detail)}</p>
        {onResearchHolder ? (
          <button type="button" className="text-[11px] font-medium underline" onClick={onResearchHolder}>
            Holder research
          </button>
        ) : null}
      </div>
    );
  }
  return <p className="text-[12px]">{marker.label}</p>;
}

export function ChartOverlayLayer({
  markers,
  points,
  windowSecs,
  currentValue,
  chartOutcome = "yes",
  hiddenSeries,
  onInspectTrader,
  onResearchHolder,
}: {
  markers: OverlayMarker[];
  points: { time: number; value: number }[];
  windowSecs: number;
  currentValue: number;
  chartOutcome?: "yes" | "no";
  hiddenSeries?: ReadonlySet<string>;
  onInspectTrader?: (traderId: number, name: string) => void;
  onResearchHolder?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [listId, setListId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [cardBox, setCardBox] = useState({ left: 8, top: 8, maxHeight: 96 });

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return undefined;
    const update = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setNowSec(Date.now() / 1000);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!pinnedId && !listId && !previewId) return;
      event.stopPropagation();
      setPinnedId(null);
      setListId(null);
      setPreviewId(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pinnedId, listId, previewId]);

  useEffect(() => {
    if (!pinnedId && !listId && !previewId) return undefined;
    const closeOpen = () => {
      setPinnedId(null);
      setListId(null);
      setPreviewId(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const card = cardRef.current;
      if (card?.contains(target)) return;
      const marker =
        target instanceof Element ? target.closest("[data-overlay-stamp]") : null;
      if (marker && rootRef.current?.contains(marker)) return;
      closeOpen();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [pinnedId, listId, previewId]);

  const layout = useMemo(() => {
    if (!size.width || !size.height) return null;
    return livelineLineLayout({
      width: size.width,
      height: size.height,
      windowSecs,
      nowSec,
      padding: LIVELINE_PAD,
      momentum: true,
      points,
      currentValue,
    });
  }, [size.width, size.height, windowSecs, nowSec, points, currentValue]);

  const clusters = useMemo(() => {
    if (!layout) return [];
    const placed: Array<OverlayMarker & { x: number; y: number }> = [];
    const whales: Array<OverlayMarker & { x: number; y: number }> = [];
    const centaurTrades: Array<OverlayMarker & { x: number; y: number }> = [];
    for (const marker of markers) {
      if (marker.seriesId && hiddenSeries?.has(marker.seriesId)) continue;
      if (!layout.inWindow(marker.time)) continue;
      const x = layout.toX(marker.time);
      if (x < layout.pad.left - 8 || x > layout.pad.left + layout.chartW + 8) continue;
      if (marker.layer === "whales") {
        const odds = whaleOddsForChart(marker, chartOutcome);
        if (odds == null || !Number.isFinite(odds)) continue;
        whales.push({ ...marker, x, y: layout.toY(odds) });
        continue;
      }
      if (marker.layer === "news" || (marker.layer === "centaur" && marker.detail?.kind === "centaur")) {
        const odds = chartValueAtTime(points, marker.time, currentValue);
        if (odds == null || !Number.isFinite(odds)) continue;
        centaurTrades.push({ ...marker, x, y: layout.toY(odds) });
        continue;
      }
      const useRail = marker.rail || marker.odds == null || !Number.isFinite(marker.odds);
      const y = useRail ? layout.railY() : layout.toY(Number(marker.odds));
      placed.push({ ...marker, x, y });
    }
    return [...clusterMarkers(placed, 16), ...spreadWhaleMarkers(whales, 22), ...spreadWhaleMarkers(centaurTrades, 22)];
  }, [layout, markers, chartOutcome, points, currentValue, hiddenSeries]);

  const openId = pinnedId || previewId;
  const openCluster = clusters.find((cluster) => cluster.id === openId || cluster.markers.some((marker) => marker.id === openId));
  const cardMarker =
    openCluster && openCluster.markers.length === 1
      ? openCluster.markers[0]
      : openCluster?.markers.find((marker) => marker.id === openId) || null;
  const cardOpen = Boolean(openCluster && (listId === openCluster.id || (cardMarker && (pinnedId || previewId))));

  useLayoutEffect(() => {
    if (!cardOpen || !openCluster || !size.width || !size.height) return undefined;
    const card = cardRef.current;
    if (!card) return undefined;
    const anchorX = openCluster.x;
    const anchorY = openCluster.y;
    const place = () => {
      const next = placeOverlayCard({
        anchorX,
        anchorY,
        cardWidth: card.offsetWidth,
        cardHeight: card.scrollHeight,
        areaWidth: size.width,
        areaHeight: size.height,
      });
      setCardBox((prev) =>
        prev.left === next.left && prev.top === next.top && prev.maxHeight === next.maxHeight ? prev : next,
      );
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(card);
    return () => observer.disconnect();
  }, [cardOpen, openCluster?.x, openCluster?.y, openCluster?.id, size.width, size.height, listId, cardMarker?.id]);

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-[2]" data-chart-overlays="">
      {clusters.map((cluster) => {
        const lead = cluster.markers[0];
        const count = cluster.markers.length;
        const left = Math.min(Math.max(cluster.x, 12), Math.max(12, size.width - 12));
        const top = Math.min(Math.max(cluster.y, 12), Math.max(12, size.height - 12));
        return (
          <button
            key={cluster.id}
            type="button"
            className="pointer-events-auto absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full border-2 bg-[#f7f4ef] text-[9px] font-semibold text-[#1c1916] shadow-sm dark:bg-[#161310] dark:text-[#f4efe8]"
            style={{ left, top, borderColor: RING[lead.layer] || "#7aa2ff" }}
            data-overlay-stamp={lead.layer}
            data-overlay-cluster={count > 1 ? String(count) : ""}
            aria-label={count > 1 ? `${count} ${lead.layer} events` : `${lead.layer} ${lead.label || ""}`}
            onMouseEnter={() => setPreviewId(cluster.id)}
            onMouseLeave={() => setPreviewId((current) => (current === cluster.id ? null : current))}
            onFocus={() => setPreviewId(cluster.id)}
            onBlur={() => setPreviewId((current) => (current === cluster.id ? null : current))}
            onClick={(event) => {
              event.stopPropagation();
              if (count > 1) {
                setListId(cluster.id);
                setPinnedId(cluster.id);
                return;
              }
              setListId(null);
              setPinnedId((current) => (current === lead.id ? null : lead.id));
            }}
          >
            {count > 1 ? (
              <span>{count}</span>
            ) : lead.layer === "whales" || lead.layer === "centaur" ? (
              <UserAvatar
                src={lead.avatarUrl}
                handle={String(lead.detail?.wallet || lead.traderId || lead.id)}
                name={lead.label}
                size={24}
                className="size-full"
                data-overlay-avatar={lead.avatarUrl ? "photo" : "generated"}
              />
            ) : lead.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lead.avatarUrl} alt="" className="size-full object-cover" />
            ) : (
              <span>{lead.initials || lead.label?.slice(0, 2) || "•"}</span>
            )}
            <span
              className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full border border-[#f7f4ef] dark:border-[#161310]"
              style={{ backgroundColor: RING[lead.layer] }}
              aria-hidden
            />
          </button>
        );
      })}

      {cardOpen && openCluster ? (
        <div
          ref={cardRef}
          className={cn(
            "pointer-events-auto absolute z-[3] w-[min(16rem,calc(100%-1rem))] overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] p-2.5 text-[#1c1916] shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916] dark:text-[#f4efe8]",
          )}
          style={{
            left: cardBox.left,
            top: cardBox.top,
            maxHeight: cardBox.maxHeight || Math.max(96, size.height - 16),
          }}
          data-overlay-card=""
          data-overlay-pinned={pinnedId ? "true" : "false"}
          role="dialog"
          aria-label="Chart event details"
        >
          {listId === openCluster.id && openCluster.markers.length > 1 && !cardMarker ? (
            <ul className="max-h-36 space-y-1 overflow-y-auto" data-overlay-cluster-list="">
              {openCluster.markers.map((marker) => (
                <li key={marker.id}>
                  <button
                    type="button"
                    className="w-full truncate rounded-md px-1.5 py-1 text-left text-[11px] hover:bg-[#efe8df] dark:hover:bg-[#2a2520]"
                    onClick={() => setPinnedId(marker.id)}
                  >
                    {clusterRowLabel(marker)}
                  </button>
                </li>
              ))}
            </ul>
          ) : cardMarker ? (
            <DetailBody marker={cardMarker} onInspectTrader={onInspectTrader} onResearchHolder={onResearchHolder} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
