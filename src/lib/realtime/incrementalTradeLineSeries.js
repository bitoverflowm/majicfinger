/**
 * Incremental trade-line series for a shared live dataset.
 * Applies batch deltas instead of remapping the full tape on every tick.
 */

import {
  buildTradeLineOutcomeSeries,
  normalizeTradeRowForShadcnLine,
} from "@/components/dashboardComposer/sheetTradeLineNormalize";

/**
 * @typedef {object} IncrementalSeriesMetrics
 * @property {number} fullRebuilds
 * @property {number} deltaApplies
 * @property {number} rowsScanned
 * @property {number} pointsTouched
 * @property {number} seriesLength
 */

/**
 * @param {object} [sheet]
 */
export function createIncrementalTradeLineSeries(sheet = null) {
  /** @type {Map<string, object>} */
  const byId = new Map();
  /** @type {object[]} newest-first normalized trades */
  let trades = [];
  let revision = 0;
  /** @type {IncrementalSeriesMetrics} */
  const metrics = {
    fullRebuilds: 0,
    deltaApplies: 0,
    rowsScanned: 0,
    pointsTouched: 0,
    seriesLength: 0,
  };

  function tradeId(row) {
    return String(row?.trade_id || "").trim();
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
      if (!id) continue;
      byId.set(id, normalized);
      trades.push(normalized);
      metrics.pointsTouched += 1;
    }
    metrics.seriesLength = trades.length;
    return snapshot();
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
      // Keep newest-first: deltaRows should already be newest-first within the batch.
      trades = prepend.concat(trades);
      metrics.seriesLength = trades.length;
    }
    revision = nextRevision;
    return snapshot();
  }

  function snapshot() {
    const series = buildTradeLineOutcomeSeries(trades, sheet);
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

  function getRevision() {
    return revision;
  }

  return {
    rebuildFromRows,
    applyDelta,
    snapshot,
    getMetrics,
    getTrades,
    getRevision,
  };
}
