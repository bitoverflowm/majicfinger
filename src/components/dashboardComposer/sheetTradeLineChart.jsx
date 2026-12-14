"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HubKalshiLiveDemoTradesChart } from "@/components/hubs/kalshiLiveDemo/HubKalshiLiveDemoTradesChart";
import {
  buildTradeLineOutcomeSeries,
  normalizeTradeRowForShadcnLine,
} from "@/components/dashboardComposer/sheetTradeLineNormalize";
import { createIncrementalTradeLineSeries } from "@/lib/realtime/incrementalTradeLineSeries";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore";
import { cn } from "@/lib/utils";

export { buildTradeLineOutcomeSeries, normalizeTradeRowForShadcnLine };

/** Same All / Minute / Hour / Day pills as HubPolymarketLiveTradesDemo. */
const TIMEFRAME_OPTIONS = [
  { id: "all", label: "All trades" },
  { id: "minute", label: "Minute" },
  { id: "hour", label: "Hour" },
  { id: "day", label: "Day" },
];

const TIMEFRAME_BUCKET_MS = {
  all: null,
  minute: 60 * 1000,
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
};

function rowsFromSheet(sheet) {
  if (Array.isArray(sheet?.records) && sheet.records.length) {
    return sheet.records.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }
  if (Array.isArray(sheet?.rows) && sheet.rows.length) {
    return sheet.rows.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }
  return [];
}

function tradeTimeMs(row) {
  const raw = row?.created_time ?? row?.created_ts ?? row?.ts ?? row?.timestamp ?? row?.observed_at;
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw < 1e12 ? raw * 1000 : raw;
  const ms = Date.parse(String(raw));
  return Number.isFinite(ms) ? ms : null;
}

function bucketTrades(trades, timeframe) {
  const bucketMs = TIMEFRAME_BUCKET_MS[timeframe];
  if (bucketMs == null) return trades;
  const buckets = new Map();
  for (const row of trades) {
    const t = tradeTimeMs(row);
    if (t == null) continue;
    const key = Math.floor(t / bucketMs) * bucketMs;
    buckets.set(key, { ...row, created_time: key });
  }
  return [...buckets.values()].sort((a, b) => (tradeTimeMs(a) || 0) - (tradeTimeMs(b) || 0));
}

/**
 * Shadcn ChartContainer live-line for a canvas trade sheet (Place path).
 * Shared-dataset path applies batch deltas incrementally instead of remapping history.
 */
export function SheetTradeLineChart({ sheet, live = false, rows, lastDelta = null }) {
  const [timeframe, setTimeframe] = useState("all");
  const datasetId = String(sheet?.datasetId || "").trim();
  const datasetRevision = Number(sheet?.datasetRevision) || (datasetId ? liveTradeDatasetStore.getRevision(datasetId) : 0) || 0;
  const incrementalRef = useRef(null);
  const [incrementalTick, setIncrementalTick] = useState(0);

  useEffect(() => {
    if (!datasetId) {
      incrementalRef.current = null;
      return undefined;
    }
    if (!incrementalRef.current) {
      incrementalRef.current = createIncrementalTradeLineSeries(sheet);
      const seed = liveTradeDatasetStore.getRows(datasetId) || rowsFromSheet(sheet);
      incrementalRef.current.rebuildFromRows(seed);
      setIncrementalTick((n) => n + 1);
    }
    const unsub = liveTradeDatasetStore.subscribe(datasetId, (event) => {
      if (event?.type !== "rows") return;
      const engine = incrementalRef.current;
      if (!engine) return;
      engine.applyDelta({
        revision: event.revision,
        changed: event.changed,
        reordered: event.reordered,
        addedIds: event.addedIds,
        deltaRows: event.deltaRows,
        rows: event.reordered ? liveTradeDatasetStore.getRows(datasetId) : event.deltaRows,
      });
      setIncrementalTick((n) => n + 1);
    });
    return () => {
      unsub?.();
    };
  }, [datasetId, sheet]);

  // Session lastDelta (when subscribe is cold) — still incremental.
  useEffect(() => {
    if (!datasetId || !lastDelta || !incrementalRef.current) return;
    incrementalRef.current.applyDelta({
      revision: datasetRevision,
      changed: true,
      reordered: Boolean(lastDelta.reordered),
      addedIds: lastDelta.addedIds,
      deltaRows: lastDelta.deltaRows,
      rows: lastDelta.reordered ? liveTradeDatasetStore.getRows(datasetId) : lastDelta.deltaRows,
    });
    setIncrementalTick((n) => n + 1);
  }, [datasetId, datasetRevision, lastDelta]);

  const trades = useMemo(() => {
    if (datasetId && incrementalRef.current) {
      void incrementalTick;
      return incrementalRef.current.getTrades();
    }
    const list = Array.isArray(rows) && rows.length ? rows : rowsFromSheet(sheet);
    return list.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }, [datasetId, incrementalTick, rows, sheet]);

  const series = useMemo(() => {
    if (datasetId && incrementalRef.current) {
      void incrementalTick;
      // Cached plotted series — no O(N) rebuild on prepend ticks.
      const plotted = incrementalRef.current.getSeries?.() || incrementalRef.current.snapshot().series;
      return plotted.map((item) => ({
        ...item,
        trades: bucketTrades(item.trades, timeframe),
      }));
    }
    const split = buildTradeLineOutcomeSeries(trades, sheet);
    return split.map((item) => ({
      ...item,
      trades: bucketTrades(item.trades, timeframe),
    }));
  }, [datasetId, incrementalTick, trades, sheet, timeframe]);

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
              onClick={() => setTimeframe(option.id)}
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
      <HubKalshiLiveDemoTradesChart
        series={series}
        livePulse={Boolean(live)}
        // Smooth line by default — no per-trade point markers (All / Minute / Hour / Day still apply).
        showDots={false}
        emphasizeLiveDots={false}
        animate={false}
        className="min-h-0 flex-1"
      />
    </div>
  );
}
