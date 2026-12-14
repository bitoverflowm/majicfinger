/**
 * Chart engine binding keyed by datasetId + timeframe only.
 * Sheet object identity / live revision props must not reseed.
 * Each store revision is applied at most once.
 */

import {
  createIncrementalTradeLineSeries,
} from "@/lib/realtime/incrementalTradeLineSeries";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore";

export const TIMEFRAME_BUCKET_MS = {
  all: null,
  minute: 60 * 1000,
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
};

function tradeTimeMs(row) {
  const raw = row?.created_time ?? row?.created_ts ?? row?.ts ?? row?.timestamp ?? row?.observed_at;
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw < 1e12 ? raw * 1000 : raw;
  const ms = Date.parse(String(raw));
  return Number.isFinite(ms) ? ms : null;
}

/** Newest-first bucket list (one point per bucket). */
export function bucketTradesNewestFirst(trades, timeframe) {
  const bucketMs = TIMEFRAME_BUCKET_MS[timeframe];
  if (bucketMs == null) return trades;
  const buckets = new Map();
  for (const row of trades) {
    const t = tradeTimeMs(row);
    if (t == null) continue;
    const key = Math.floor(t / bucketMs) * bucketMs;
    buckets.set(key, { ...row, created_time: key });
  }
  return [...buckets.values()].sort((a, b) => (tradeTimeMs(b) || 0) - (tradeTimeMs(a) || 0));
}

/**
 * @param {{
 *   datasetId: string,
 *   timeframe?: string,
 *   sheetMeta?: object | null,
 *   store?: typeof liveTradeDatasetStore,
 *   onUpdate?: () => void,
 * }} opts
 */
export function bindLiveTradeChartEngine({
  datasetId,
  timeframe = "all",
  sheetMeta = null,
  store = liveTradeDatasetStore,
  onUpdate,
} = {}) {
  const id = String(datasetId || "").trim();
  if (!id) {
    return {
      engine: null,
      unbind() {},
      applyEvent() {},
      getEngine: () => null,
    };
  }

  const engine = createIncrementalTradeLineSeries(sheetMeta);
  const tf = String(timeframe || "all");
  const bucketMs = TIMEFRAME_BUCKET_MS[tf];

  // Exceptional seed / timeframe bind — one full read.
  const seed = store.getRows(id) || [];
  const seedRev = store.getRevision(id) || 0;
  if (tf === "all" || bucketMs == null) {
    engine.rebuildFromRows(seed, seedRev);
  } else {
    engine.rebuildBucketed(seed, (side) => bucketTradesNewestFirst(side, tf), seedRev);
  }
  onUpdate?.();

  const unsub = store.subscribe(id, (event) => {
    if (event?.type !== "rows") return;
    applyEvent(event);
  });

  function applyEvent(event) {
    if (!event || event.changed === false) return;
    if (tf === "all" || bucketMs == null) {
      engine.applyDelta({
        revision: event.revision,
        changed: event.changed,
        reordered: event.reordered,
        addedIds: event.addedIds,
        deltaRows: event.deltaRows,
        rows: event.reordered ? store.getRows(id) : event.deltaRows,
      });
    } else if (event.reordered) {
      engine.applyBucketDelta(
        {
          ...event,
          rows: store.getRows(id) || [],
        },
        bucketMs,
      );
    } else {
      engine.applyBucketDelta(event, bucketMs);
    }
    onUpdate?.();
  }

  return {
    engine,
    unbind: () => unsub?.(),
    applyEvent,
    getEngine: () => engine,
  };
}
