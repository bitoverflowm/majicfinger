"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HubKalshiLiveDemoTradesChart } from "@/components/hubs/kalshiLiveDemo/HubKalshiLiveDemoTradesChart";
import {
  buildTradeLineOutcomeSeries,
  normalizeTradeRowForShadcnLine,
} from "@/components/dashboardComposer/sheetTradeLineNormalize";
import {
  PLOTTED_TRADE_CAP,
  downsampleTimeline,
} from "@/lib/realtime/incrementalTradeLineSeries";
import {
  TIMEFRAME_BUCKET_MS,
  bindLiveTradeChartEngine,
  bucketTradesNewestFirst,
} from "@/lib/realtime/liveTradeChartBinding";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore";
import { cn } from "@/lib/utils";

function tradeTimes(series) {
  const times = [];
  for (const item of series || []) {
    for (const trade of item?.trades || []) {
      const raw = trade?.created_time ?? trade?.timestamp ?? trade?.t;
      const ms = typeof raw === "number" ? raw : Date.parse(raw);
      if (Number.isFinite(ms)) times.push(ms);
    }
  }
  return times;
}

function TradeLineAnnotations({ series, annotations }) {
  const marks = Array.isArray(annotations) ? annotations.filter((item) => item?.x) : [];
  const times = tradeTimes(series);
  if (!marks.length || times.length < 2) return null;
  const min = Math.min(...times);
  const max = Math.max(...times);
  if (!(max > min)) return null;
  const placed = [];
  for (const mark of marks) {
    const at = Date.parse(mark.x);
    if (!Number.isFinite(at)) continue;
    const pad = Math.max(15 * 60 * 1000, (max - min) * 0.02);
    if (at < min - pad || at > max + pad) continue;
    const clamped = Math.min(max, Math.max(min, at));
    const left = ((clamped - min) / (max - min)) * 100;
    const label = String(mark.label || "Mark");
    if (placed.some((row) => row.label === label && Math.abs(row.left - left) < 4)) continue;
    const lane = placed.filter((row) => Math.abs(row.left - left) < 24).length;
    placed.push({ mark, left, label, lane });
  }
  if (!placed.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" data-trade-line-annotations="">
      {placed.map(({ mark, left, label, lane }) => {
        const alignRight = left > 58;
        return (
          <div
            key={mark.id || `${label}-${mark.x}`}
            className="absolute top-2 bottom-6 w-px"
            style={{ left: `${left}%`, background: "#0d99ff" }}
            title={label}
          >
            <span
              className="absolute whitespace-nowrap rounded-sm bg-white/90 px-1 text-[10px] font-medium"
              style={{
                color: "#0d99ff",
                top: `${lane * 18}px`,
                left: alignRight ? "auto" : 8,
                right: alignRight ? 8 : "auto",
              }}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export { buildTradeLineOutcomeSeries, normalizeTradeRowForShadcnLine };
export { TIMEFRAME_BUCKET_MS, bindLiveTradeChartEngine, bucketTradesNewestFirst };

/** Same All / Minute / Hour / Day pills as HubPolymarketLiveTradesDemo. */
const TIMEFRAME_OPTIONS = [
  { id: "all", label: "All trades" },
  { id: "minute", label: "Minute" },
  { id: "hour", label: "Hour" },
  { id: "day", label: "Day" },
];

function rowsFromSheet(sheet) {
  if (Array.isArray(sheet?.records) && sheet.records.length) {
    return sheet.records.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }
  if (Array.isArray(sheet?.rows) && sheet.rows.length) {
    return sheet.rows.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }
  return [];
}

/**
 * Shadcn ChartContainer live-line for a canvas trade sheet (Place path).
 * Init is keyed by datasetId + timeframe only — WorkspaceCanvas sheet prop churn
 * must not reseed. Store revisions apply once via the dataset subscription.
 */
export function SheetTradeLineChart({ sheet, live = false, rows, lastDelta = null, annotations = [], onTimeframeChange }) {
  const [timeframe, setTimeframe] = useState("all");
  const datasetId = String(sheet?.datasetId || "").trim();
  const sheetMetaRef = useRef(sheet);
  sheetMetaRef.current = sheet;
  const bindingRef = useRef(null);
  const [incrementalTick, setIncrementalTick] = useState(0);
  const [bindReady, setBindReady] = useState(() => !datasetId || !!liveTradeDatasetStore.getDataset?.(datasetId));
  // Re-try bind when saved rows arrive after IndexedDB restore (same datasetId).
  const recordsLen = Array.isArray(sheet?.records) ? sheet.records.length : Array.isArray(sheet?.rows) ? sheet.rows.length : 0;

  // Keyed ONLY on datasetId + timeframe — not sheet object / datasetRevision.
  // recordsLen: hydrate may complete after first mount (reload / chart-only).
  useEffect(() => {
    if (!datasetId) {
      bindingRef.current?.unbind?.();
      bindingRef.current = null;
      setBindReady(true);
      return undefined;
    }
    bindingRef.current?.unbind?.();
    const binding = bindLiveTradeChartEngine({
      datasetId,
      timeframe,
      sheetMeta: sheetMetaRef.current,
      store: liveTradeDatasetStore,
      onUpdate: () => setIncrementalTick((n) => n + 1),
    });
    bindingRef.current = binding;
    setBindReady(binding?.ready !== false && !!binding?.getEngine?.());
    setIncrementalTick((n) => n + 1);
    return () => {
      bindingRef.current?.unbind?.();
      bindingRef.current = null;
    };
  }, [datasetId, timeframe, recordsLen]);

  // Cold lastDelta only when the subscription has not already applied this revision.
  useEffect(() => {
    if (!datasetId || !lastDelta || !bindingRef.current) return;
    const engine = bindingRef.current.getEngine?.();
    if (!engine) return;
    const rev = Number(sheet?.datasetRevision) || liveTradeDatasetStore.getRevision(datasetId) || 0;
    if (rev && rev <= engine.getRevision()) return;
    bindingRef.current.applyEvent({
      revision: rev,
      changed: true,
      reordered: Boolean(lastDelta.reordered),
      addedIds: lastDelta.addedIds,
      deltaRows: lastDelta.deltaRows,
      rows: lastDelta.reordered ? liveTradeDatasetStore.getRows(datasetId) : lastDelta.deltaRows,
    });
  }, [datasetId, lastDelta, sheet?.datasetRevision, timeframe]);

  const series = useMemo(() => {
    const fromRows = () => {
      const list = Array.isArray(rows) && rows.length ? rows : rowsFromSheet(sheet);
      const trades = list.map(normalizeTradeRowForShadcnLine).filter(Boolean);
      const split = buildTradeLineOutcomeSeries(trades, sheet);
      return split.map((item) => ({
        ...item,
        trades: downsampleTimeline(bucketTradesNewestFirst(item.trades, timeframe), PLOTTED_TRADE_CAP),
      }));
    };
    if (datasetId && bindingRef.current?.getEngine?.()) {
      void incrementalTick;
      const plotted = bindingRef.current.getEngine().getSeries?.() || [];
      if (plotted.some((item) => (item?.trades || []).length)) return plotted;
    }
    return fromRows();
  }, [datasetId, incrementalTick, rows, sheet, timeframe]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div
          className="inline-flex h-7 items-center rounded-md border border-border/70 bg-background p-0.5"
          role="group"
          aria-label="Chart time frame"
        >
          {TIMEFRAME_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setTimeframe(option.id);
                onTimeframeChange?.(option.id);
              }}
              className={cn(
                "inline-flex h-6 items-center rounded px-2 text-[11px] font-medium transition-colors",
                timeframe === option.id
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
              aria-pressed={timeframe === option.id}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {datasetId && !bindReady ? (
        <div
          className="flex min-h-0 flex-1 items-center justify-center rounded-md bg-muted/40 text-[12px] text-muted-foreground"
          data-testid="sheet-trade-line-chart-loading"
        >
          Loading trades…
        </div>
      ) : (
        <div className="relative min-h-[280px] flex-1">
          <HubKalshiLiveDemoTradesChart
            series={series}
            livePulse={Boolean(live)}
            showDots={false}
            emphasizeLiveDots={false}
            animate={false}
            className="absolute inset-0"
          />
          <TradeLineAnnotations series={series} annotations={annotations} />
        </div>
      )}
    </div>
  );
}
