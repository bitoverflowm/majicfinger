/**
 * Chart engine binding keyed by datasetId + timeframe only.
 * Sheet object identity / live revision props must not reseed.
 * Each store revision is applied at most once.
 *
 * Bucketed views use one winner rule everywhere: latest by original
 * timestamp (+ stable trade_id tie-break). See tradeBucketWinner.js.
 */

import {
  createIncrementalTradeLineSeries,
} from "@/lib/realtime/incrementalTradeLineSeries";
import {
  hydrateLiveTradeDatasetFromSaved,
  liveTradeDatasetStore,
} from "@/lib/realtime/liveTradeDatasetStore";
import {
  bucketTradesLatestOriginal,
} from "@/lib/realtime/tradeBucketWinner";

export const TIMEFRAME_BUCKET_MS = {
  all: null,
  minute: 60 * 1000,
  hour: 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
};

/** @deprecated use bucketTradesLatestOriginal — kept name for call sites */
export function bucketTradesNewestFirst(trades, timeframe) {
  const bucketMs = TIMEFRAME_BUCKET_MS[timeframe];
  if (bucketMs == null) return trades;
  return bucketTradesLatestOriginal(trades, bucketMs);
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
      ready: false,
      unbind() {},
      applyEvent() {},
      getEngine: () => null,
    };
  }

  // Reload: saved datasetId must be registered in this JS runtime before subscribe.
  // A Place-time seed that dropped rows leaves an empty dataset; refill from saved rows.
  if (!store.getDataset?.(id) || !(store.selectCount?.(id) > 0)) {
    hydrateLiveTradeDatasetFromSaved(store, id, sheetMeta);
  }
  if (!store.getDataset?.(id)) {
    // Not ready yet (e.g. waiting for IndexedDB restore). Caller should retry.
    return {
      engine: null,
      ready: false,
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
    engine.rebuildBucketed(seed, (side) => bucketTradesLatestOriginal(side, bucketMs), seedRev);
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
    ready: true,
    unbind: () => unsub?.(),
    applyEvent,
    getEngine: () => engine,
  };
}
