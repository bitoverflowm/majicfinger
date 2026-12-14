/**
 * Incremental trade-line series for a shared live dataset.
 * Does not keep a second full tape — only a downsampled plotted window
 * (≤ PLOTTED_TRADE_CAP per outcome side) spanning the full timeline.
 * Source of truth for IDs / count / qty remains the live trade store.
 */

import {
  buildTradeLineOutcomeSeries,
  normalizeTradeRowForShadcnLine,
} from "@/components/dashboardComposer/sheetTradeLineNormalize";
import { downsampleTimeline } from "@/lib/realtime/downsampleTimeline";

/** Max points rendered per outcome side (source tape is not truncated). */
export const PLOTTED_TRADE_CAP = 2500;

/**
 * @typedef {object} IncrementalSeriesMetrics
 * @property {number} fullRebuilds
 * @property {number} deltaApplies
 * @property {number} rowsScanned
 * @property {number} pointsTouched
 * @property {number} seriesLength
 * @property {number} snapshotRebuilds
 * @property {number} plottedLength
 */

/**
 * @param {object} [sheet]
 * @param {{ plottedCap?: number }} [options]
 */
export function createIncrementalTradeLineSeries(sheet = null, options = {}) {
  const plottedCap = Math.max(64, Math.floor(Number(options.plottedCap) || PLOTTED_TRADE_CAP));
  /** @type {Map<string, true>} ids already folded into the plotted window (dedupe only) */
  const plottedIds = new Map();
  /** @type {{ key: string, label: string, colorToken: string, trades: object[] }[]} */
  let series = [];
  /** Approximate source length (from last rebuild / delta adds) — not a second tape. */
  let seriesLength = 0;
  let revision = 0;
  /** @type {IncrementalSeriesMetrics} */
  const metrics = {
    fullRebuilds: 0,
    deltaApplies: 0,
    rowsScanned: 0,
    pointsTouched: 0,
    seriesLength: 0,
    snapshotRebuilds: 0,
    plottedLength: 0,
  };

  function tradeId(row) {
    return String(row?.trade_id || "").trim();
  }

  function setSeriesFromBuilt(built, sourceLen) {
    metrics.snapshotRebuilds += 1;
    plottedIds.clear();
    series = (Array.isArray(built) ? built : []).map((item) => {
      const sampled = downsampleTimeline(item.trades, plottedCap);
      for (const row of sampled) {
        const id = tradeId(row);
        if (id) plottedIds.set(id, true);
      }
      return { ...item, trades: sampled };
    });
    seriesLength = Math.max(0, Math.floor(Number(sourceLen) || 0));
    metrics.seriesLength = seriesLength;
    metrics.plottedLength = series.reduce((n, item) => n + (item.trades?.length || 0), 0);
  }

  /**
   * Full rebuild from a row list (seed / reorder / timeframe exceptional path).
   * @param {object[]} rows
   */
  function rebuildFromRows(rows, nextRevision = revision) {
    metrics.fullRebuilds += 1;
    const list = Array.isArray(rows) ? rows : [];
    /** @type {object[]} */
    const normalized = [];
    /** @type {Map<string, object>} */
    const seen = new Map();
    for (const row of list) {
      metrics.rowsScanned += 1;
      const next = normalizeTradeRowForShadcnLine(row);
      if (!next) continue;
      const id = tradeId(next);
      if (!id || seen.has(id)) continue;
      seen.set(id, next);
      normalized.push(next);
      metrics.pointsTouched += 1;
    }
    const built = buildTradeLineOutcomeSeries(normalized, sheet);
    setSeriesFromBuilt(built, normalized.length);
    revision = Number(nextRevision) || revision;
    return snapshot();
  }

  /**
   * Fold newest delta rows into the plotted window without retaining a full tape.
   * Newest + oldest plotted points are preserved via downsampleTimeline.
   * @param {object[]} prependNewestFirst
   */
  function prependIntoSeries(prependNewestFirst) {
    if (!prependNewestFirst.length) return;
    if (!series.length) {
      const built = buildTradeLineOutcomeSeries(prependNewestFirst, sheet);
      setSeriesFromBuilt(built, prependNewestFirst.length);
      return;
    }

    const paired =
      series.length === 2 &&
      series[0]?.key === "yes" &&
      series[1]?.key === "no";

    if (paired) {
      const yesPrepend = [];
      const noPrepend = [];
      for (const row of prependNewestFirst) {
        const yes = { ...row, outcome: "Yes" };
        const no = { ...row, outcome: "No" };
        const noPrice = row.no_price_dollars ?? row.no_price;
        if (noPrice != null) {
          if (Number(noPrice) <= 1) {
            no.yes_price_dollars = Number(noPrice);
            delete no.yes_price;
          } else {
            no.yes_price = Number(noPrice);
            delete no.yes_price_dollars;
          }
        }
        yesPrepend.push(yes);
        noPrepend.push(no);
      }
      series = [
        {
          ...series[0],
          trades: downsampleTimeline(yesPrepend.concat(series[0].trades || []), plottedCap),
        },
        {
          ...series[1],
          trades: downsampleTimeline(noPrepend.concat(series[1].trades || []), plottedCap),
        },
      ];
      for (const row of prependNewestFirst) {
        const id = tradeId(row);
        if (id) plottedIds.set(id, true);
      }
      metrics.plottedLength = series[0].trades.length + series[1].trades.length;
      return;
    }

    if (series.length === 1) {
      series = [
        {
          ...series[0],
          trades: downsampleTimeline(prependNewestFirst.concat(series[0].trades || []), plottedCap),
        },
      ];
      for (const row of prependNewestFirst) {
        const id = tradeId(row);
        if (id) plottedIds.set(id, true);
      }
      metrics.plottedLength = series[0].trades.length;
      return;
    }

    /** @type {Map<string, object[]>} */
    const byKey = new Map(series.map((item) => [item.key, [...(item.trades || [])]]));
    for (const row of prependNewestFirst) {
      const label = String(row.outcome || row.taker_outcome_side || "")
        .trim()
        .toLowerCase();
      const key = label.replace(/\s+/g, "-");
      const bucket = byKey.get(key) || byKey.get(label);
      if (!bucket) {
        const built = buildTradeLineOutcomeSeries(prependNewestFirst.concat(series.flatMap((s) => s.trades || [])), sheet);
        setSeriesFromBuilt(built, seriesLength + prependNewestFirst.length);
        return;
      }
      bucket.unshift(row);
    }
    series = series.map((item) => ({
      ...item,
      trades: downsampleTimeline(byKey.get(item.key) || item.trades || [], plottedCap),
    }));
    for (const row of prependNewestFirst) {
      const id = tradeId(row);
      if (id) plottedIds.set(id, true);
    }
    metrics.plottedLength = series.reduce((n, item) => n + (item.trades?.length || 0), 0);
  }

  /**
   * @param {{
   *   revision: number,
   *   changed?: boolean,
   *   reordered?: boolean,
   *   addedIds?: string[],
   *   deltaRows?: object[],
   *   rows?: object[] | null,
   * }} event
   */
  function applyDelta(event) {
    if (!event || event.changed === false) {
      return snapshot();
    }
    const nextRevision = Number(event.revision) || 0;
    // Apply each store revision at most once (subscribe + lastDelta must not double-work).
    if (nextRevision > 0 && nextRevision <= revision) {
      return snapshot();
    }
    if (event.reordered || (!series.length && Array.isArray(event.rows) && event.rows.length)) {
      const rows = event.rows || event.deltaRows || [];
      return rebuildFromRows(rows, nextRevision || revision + 1);
    }

    const delta = Array.isArray(event.deltaRows) ? event.deltaRows : [];

    if (!delta.length) {
      if (nextRevision > revision) revision = nextRevision;
      return snapshot();
    }

    metrics.deltaApplies += 1;
    /** @type {object[]} */
    const prepend = [];
    for (const row of delta) {
      metrics.rowsScanned += 1;
      const normalized = normalizeTradeRowForShadcnLine(row);
      if (!normalized) continue;
      const id = tradeId(normalized);
      if (!id || plottedIds.has(id)) continue;
      prepend.push(normalized);
      metrics.pointsTouched += 1;
    }
    if (prepend.length) {
      seriesLength += prepend.length;
      metrics.seriesLength = seriesLength;
      prependIntoSeries(prepend);
    }
    revision = nextRevision > 0 ? nextRevision : revision + 1;
    return snapshot();
  }

  /**
   * Bucket then downsample for Minute / Hour / Day — caller supplies full tape
   * (exceptional getRows). Does not retain that tape.
   * @param {object[]} fullRows
   * @param {(rows: object[]) => object[]} bucketFn
   * @param {number} [nextRevision]
   */
  function rebuildBucketed(fullRows, bucketFn, nextRevision = revision) {
    const list = Array.isArray(fullRows) ? fullRows : [];
    metrics.fullRebuilds += 1;
    const normalized = [];
    const seen = new Map();
    for (const row of list) {
      metrics.rowsScanned += 1;
      const next = normalizeTradeRowForShadcnLine(row);
      if (!next) continue;
      const id = tradeId(next);
      if (!id || seen.has(id)) continue;
      seen.set(id, next);
      normalized.push(next);
    }
    const built = buildTradeLineOutcomeSeries(normalized, sheet).map((item) => ({
      ...item,
      trades: typeof bucketFn === "function" ? bucketFn(item.trades) : item.trades,
    }));
    setSeriesFromBuilt(built, normalized.length);
    revision = Number(nextRevision) || revision;
    return snapshot();
  }

  /**
   * Ordinary poll for a bucketed timeframe: fold only the changed trades into
   * existing buckets — no full tape reseed.
   * @param {object} event
   * @param {number} bucketMs
   */
  function applyBucketDelta(event, bucketMs) {
    if (!event || event.changed === false) return snapshot();
    const nextRevision = Number(event.revision) || 0;
    if (nextRevision > 0 && nextRevision <= revision) return snapshot();
    const ms = Math.max(1, Math.floor(Number(bucketMs) || 0));
    if (!ms) return snapshot();

    if (event.reordered || !series.length) {
      // Exceptional: caller should pass rows and use rebuildBucketed.
      if (Array.isArray(event.rows) && event.rows.length) {
        return rebuildBucketed(
          event.rows,
          (side) => bucketSideNewestFirst(side, ms),
          nextRevision || revision + 1,
        );
      }
      return snapshot();
    }

    const delta = Array.isArray(event.deltaRows) ? event.deltaRows : [];
    if (!delta.length) {
      if (nextRevision > revision) revision = nextRevision;
      return snapshot();
    }

    metrics.deltaApplies += 1;
    /** @type {object[]} */
    const normalized = [];
    for (const row of delta) {
      metrics.rowsScanned += 1;
      const next = normalizeTradeRowForShadcnLine(row);
      if (!next) continue;
      const id = tradeId(next);
      if (!id) continue;
      normalized.push(next);
      metrics.pointsTouched += 1;
    }
    if (!normalized.length) {
      if (nextRevision > revision) revision = nextRevision;
      return snapshot();
    }

    seriesLength += normalized.length;
    metrics.seriesLength = seriesLength;

    const paired =
      series.length === 2 && series[0]?.key === "yes" && series[1]?.key === "no";

    if (paired) {
      const yesDelta = [];
      const noDelta = [];
      for (const row of normalized) {
        const yes = { ...row, outcome: "Yes" };
        const no = { ...row, outcome: "No" };
        const noPrice = row.no_price_dollars ?? row.no_price;
        if (noPrice != null) {
          if (Number(noPrice) <= 1) {
            no.yes_price_dollars = Number(noPrice);
            delete no.yes_price;
          } else {
            no.yes_price = Number(noPrice);
            delete no.yes_price_dollars;
          }
        }
        yesDelta.push(yes);
        noDelta.push(no);
      }
      series = [
        {
          ...series[0],
          trades: downsampleTimeline(
            mergeBucketNewestFirst(series[0].trades || [], yesDelta, ms),
            plottedCap,
          ),
        },
        {
          ...series[1],
          trades: downsampleTimeline(
            mergeBucketNewestFirst(series[1].trades || [], noDelta, ms),
            plottedCap,
          ),
        },
      ];
    } else if (series.length === 1) {
      series = [
        {
          ...series[0],
          trades: downsampleTimeline(
            mergeBucketNewestFirst(series[0].trades || [], normalized, ms),
            plottedCap,
          ),
        },
      ];
    } else {
      // Fallback: rebuild from delta + plotted (still not full tape).
      const built = buildTradeLineOutcomeSeries(
        normalized.concat(series.flatMap((s) => s.trades || [])),
        sheet,
      ).map((item) => ({
        ...item,
        trades: bucketSideNewestFirst(item.trades, ms),
      }));
      setSeriesFromBuilt(built, seriesLength);
      revision = nextRevision > 0 ? nextRevision : revision + 1;
      return snapshot();
    }

    for (const row of series.flatMap((s) => s.trades || [])) {
      const id = tradeId(row);
      if (id) plottedIds.set(id, true);
    }
    metrics.plottedLength = series.reduce((n, item) => n + (item.trades?.length || 0), 0);
    revision = nextRevision > 0 ? nextRevision : revision + 1;
    return snapshot();
  }

  function bucketSideNewestFirst(side, bucketMs) {
    const buckets = new Map();
    for (const row of Array.isArray(side) ? side : []) {
      const t = Number(row?.created_time);
      if (!Number.isFinite(t)) continue;
      const key = Math.floor(t / bucketMs) * bucketMs;
      buckets.set(key, { ...row, created_time: key });
    }
    return [...buckets.values()].sort((a, b) => Number(b.created_time) - Number(a.created_time));
  }

  function mergeBucketNewestFirst(existing, deltaRows, bucketMs) {
    const buckets = new Map();
    for (const row of Array.isArray(existing) ? existing : []) {
      const t = Number(row?.created_time);
      if (!Number.isFinite(t)) continue;
      const key = Math.floor(t / bucketMs) * bucketMs;
      buckets.set(key, { ...row, created_time: key });
    }
    for (const row of Array.isArray(deltaRows) ? deltaRows : []) {
      const t = Number(row?.created_time);
      if (!Number.isFinite(t)) continue;
      const key = Math.floor(t / bucketMs) * bucketMs;
      // Newer trade in the same bucket wins (poll window).
      buckets.set(key, { ...row, created_time: key });
    }
    return [...buckets.values()].sort((a, b) => Number(b.created_time) - Number(a.created_time));
  }

  function snapshot() {
    return {
      revision,
      trades: null,
      series,
      metrics: { ...metrics },
    };
  }

  function getMetrics() {
    return { ...metrics };
  }

  /** Plotted trades only — not a source-of-truth tape. */
  function getTrades() {
    if (series.length === 1) return series[0].trades || [];
    return series.flatMap((item) => item.trades || []);
  }

  function getSeries() {
    return series;
  }

  function getRevision() {
    return revision;
  }

  function getSeriesLength() {
    return seriesLength;
  }

  return {
    rebuildFromRows,
    rebuildBucketed,
    applyDelta,
    applyBucketDelta,
    snapshot,
    getMetrics,
    getTrades,
    getSeries,
    getRevision,
    getSeriesLength,
  };
}

export { downsampleTimeline };
