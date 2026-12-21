"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { OverlayMarker } from "@/components/socialSignals/useChartOverlays";
import { clusterMarkers } from "@/lib/socialSignals/chartOverlays";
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
        <p className="text-[10px] leading-4 text-[#6f675e] dark:text-[#9a9288]">{String(detail.contextNote || "")}</p>
      </div>
    );
  }
  if (detail.kind === "centaur") {
    const price = detail.price == null ? null : Number(detail.price);
    return (
      <div className="space-y-1">
        <p className="text-[12px] font-medium">{String(detail.traderName || marker.label || "Trader")}</p>
        <p className="text-[11px]">
          {[detail.action, detail.direction].filter(Boolean).join(" · ") || "Underlying action"}
        </p>
        {price != null && Number.isFinite(price) ? (
          <p className="text-[11px] tabular-nums">
            {String(detail.priceKind || "Price")} {formatUnderlyingPrice(price)}
            {detail.quoteSymbol ? ` ${detail.quoteSymbol}` : ""}
            {detail.priceStatus && detail.priceStatus !== "final" ? ` · ${detail.priceStatus}` : ""}
          </p>
        ) : null}
        <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]">
          {String(detail.timeLabel || "Posted")} {formatWhen(detail)}
        </p>
        <p className="text-[10px] leading-4 text-[#6f675e] dark:text-[#9a9288]">{String(detail.venueNote || "")}</p>
        {/^https?:\/\//i.test(String(detail.sourceUrl || "")) ? (
          <a href={String(detail.sourceUrl)} target="_blank" rel="noreferrer" className="block truncate text-[11px] underline">
            {String(detail.sourceUrl)}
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
  if (detail.kind === "whale") {
    return (
      <div className="space-y-1">
        <p className="break-all font-mono text-[11px]">{String(detail.wallet || "")}</p>
        <p className="text-[12px] font-medium">{String(detail.outcomeLabel || "")}</p>
        <p className="text-[11px] tabular-nums">
          {detail.shares != null ? `${formatFillNumber(Number(detail.shares), 2)} shares` : "Shares unknown"}
          {detail.fillPrice != null ? ` · fill ${formatFillNumber(Number(detail.fillPrice), 4)}` : ""}
          {detail.notional != null ? ` · $${formatFillNumber(Number(detail.notional), 2)}` : ""}
        </p>
        <p className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]">{formatWhen(detail)}</p>
        <p className="text-[10px] leading-4 text-[#6f675e] dark:text-[#9a9288]">{String(detail.holderNote || "")}</p>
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
  onInspectTrader,
  onResearchHolder,
}: {
  markers: OverlayMarker[];
  points: { time: number; value: number }[];
  windowSecs: number;
  currentValue: number;
  onInspectTrader?: (traderId: number, name: string) => void;
  onResearchHolder?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [listId, setListId] = useState<string | null>(null);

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
    for (const marker of markers) {
      if (!layout.inWindow(marker.time)) continue;
      const x = layout.toX(marker.time);
      const useRail = marker.rail || marker.odds == null || !Number.isFinite(marker.odds);
      const y = useRail ? layout.railY() : layout.toY(Number(marker.odds));
      if (x < layout.pad.left - 8 || x > layout.pad.left + layout.chartW + 8) continue;
      placed.push({ ...marker, x, y });
    }
    return clusterMarkers(placed, 16);
  }, [layout, markers]);

  const openId = pinnedId || previewId;
  const openCluster = clusters.find((cluster) => cluster.id === openId || cluster.markers.some((marker) => marker.id === openId));
  const cardMarker =
    openCluster && openCluster.markers.length === 1
      ? openCluster.markers[0]
      : openCluster?.markers.find((marker) => marker.id === openId) || null;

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

      {openCluster && (listId === openCluster.id || (cardMarker && (pinnedId || previewId))) ? (
        <div
          className={cn(
            "pointer-events-auto absolute z-[3] w-[min(16rem,calc(100%-1rem))] rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] p-2.5 text-[#1c1916] shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916] dark:text-[#f4efe8]",
          )}
          style={{
            left: Math.min(Math.max(8, openCluster.x - 180), Math.max(8, size.width - 228)),
            top: Math.min(Math.max(8, openCluster.y - 148), Math.max(8, size.height - 168)),
            maxHeight: Math.max(96, size.height - 16),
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
