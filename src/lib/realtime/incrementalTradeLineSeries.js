/**
 * Incremental trade-line series for a shared live dataset.
 * Applies batch deltas to a bounded plotted window without remapping the full tape
 * on every tick. Source trades stay complete; only the plotted series is capped.
 */

import {
  buildTradeLineOutcomeSeries,
  normalizeTradeRowForShadcnLine,
} from "@/components/dashboardComposer/sheetTradeLineNormalize";

/** Newest points kept for chart paint (source tape is not truncated). */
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
  /** @type {Map<string, object>} */
  const byId = new Map();
  /** @type {object[]} newest-first normalized trades (full source) */
  let trades = [];
  /** @type {{ key: string, label: string, colorToken: string, trades: object[] }[]} */
  let series = [];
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

  function trimPlotted(list) {
    if (!Array.isArray(list) || list.length <= plottedCap) return list;
    return list.slice(0, plottedCap);
  }

  function rebuildSeriesFromTrades() {
    metrics.snapshotRebuilds += 1;
    const built = buildTradeLineOutcomeSeries(trades, sheet);
    series = built.map((item) => ({
      ...item,
      trades: trimPlotted(item.trades),
    }));
    metrics.plottedLength = series.reduce((n, item) => n + (item.trades?.length || 0), 0);
    metrics.seriesLength = trades.length;
  }

  function rebuildFromRows(rows) {
    byId.clear();
    trades = [];
    metrics.fullRebuilds += 1;
    const list = Array.isArray(rows) ? rows : [];
    for (const row of list) {
      metrics.rowsScanned += 1;
      const normalized = normalizeTradeRowForShadcnLine(row);
      if (!normalized) continue;
      const id = tradeId(normalized);
      if (!id || byId.has(id)) continue;
      byId.set(id, normalized);
      trades.push(normalized);
      metrics.pointsTouched += 1;
    }
    metrics.seriesLength = trades.length;
    rebuildSeriesFromTrades();
    return snapshot();
  }

  /**
   * Prepend normalized rows into existing outcome series when shape matches.
   * Falls back to full rebuild when series layout is unknown / mismatched.
   * @param {object[]} prependNewestFirst
   */
  function prependIntoSeries(prependNewestFirst) {
    if (!series.length || !prependNewestFirst.length) {
      rebuildSeriesFromTrades();
      return;
    }
    // Detect paired Yes/No layout (Kalshi).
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
        { ...series[0], trades: trimPlotted(yesPrepend.concat(series[0].trades || [])) },
        { ...series[1], trades: trimPlotted(noPrepend.concat(series[1].trades || [])) },
      ];
      metrics.plottedLength = series[0].trades.length + series[1].trades.length;
      return;
    }

    if (series.length === 1) {
      series = [
        {
          ...series[0],
          trades: trimPlotted(prependNewestFirst.concat(series[0].trades || [])),
        },
      ];
      metrics.plottedLength = series[0].trades.length;
      return;
    }

    // Multi-outcome: prepend into matching buckets by outcome label.
    /** @type {Map<string, object[]>} */
    const byKey = new Map(series.map((item) => [item.key, [...(item.trades || [])]]));
    let matched = 0;
    for (const row of prependNewestFirst) {
      const label = String(row.outcome || row.taker_outcome_side || "")
        .trim()
        .toLowerCase();
      const key = label.replace(/\s+/g, "-");
      if (!byKey.has(key) && !byKey.has(label)) {
        rebuildSeriesFromTrades();
        return;
      }
      const bucket = byKey.get(key) || byKey.get(label);
      bucket.unshift(row);
      matched += 1;
    }
    if (!matched) {
      rebuildSeriesFromTrades();
      return;
    }
    series = series.map((item) => ({
      ...item,
      trades: trimPlotted(byKey.get(item.key) || item.trades || []),
    }));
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
    const nextRevision = Number(event.revision) || revision;
    if (event.reordered || !trades.length) {
      const rows = event.rows || event.deltaRows || [];
      revision = nextRevision;
      return rebuildFromRows(rows);
    }

    const delta = Array.isArray(event.deltaRows)
      ? event.deltaRows
      : Array.isArray(event.addedIds) && Array.isArray(event.rows)
        ? event.addedIds.map((id) => event.rows.find((row) => tradeId(row) === id)).filter(Boolean)
        : [];

    if (!delta.length) {
      revision = nextRevision;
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
      if (!id || byId.has(id)) continue;
      byId.set(id, normalized);
      prepend.push(normalized);
      metrics.pointsTouched += 1;
    }
    if (prepend.length) {
      trades = prepend.concat(trades);
      metrics.seriesLength = trades.length;
      prependIntoSeries(prepend);
    }
    revision = nextRevision;
    return snapshot();
  }

  function snapshot() {
    // Cached series — no full rebuild on the common prepend path.
    return {
      revision,
      trades,
      series,
      metrics: { ...metrics },
    };
  }

  function getMetrics() {
    return { ...metrics };
  }

  function getTrades() {
    return trades;
  }

  function getSeries() {
    return series;
  }

  function getRevision() {
    return revision;
  }

  return {
    rebuildFromRows,
    applyDelta,
    snapshot,
    getMetrics,
    getTrades,
    getSeries,
    getRevision,
  };
}
