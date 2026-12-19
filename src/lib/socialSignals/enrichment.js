/**
 * Join Centaur position and ranking reads onto Social Signals feed events.
 * Missing numbers stay omitted. A true zero return is kept.
 */

export function finiteNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function uniquePositiveIds(values, max = 200) {
  const ids = [];
  for (const value of values || []) {
    const id = positiveId(value);
    if (id && !ids.includes(id)) ids.push(id);
    if (ids.length >= max) break;
  }
  return ids;
}

export function actionPriceLabel(type) {
  const kind = String(type || "")
    .trim()
    .toLowerCase();
  if (kind === "open") return "Entry";
  if (kind === "increase" || kind === "add") return "Add";
  if (kind === "decrease" || kind === "trim") return "Trim";
  if (kind === "close") return "Close";
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : null;
}

export function priceQualifier(event) {
  if (event?.assumed === true) return "Inferred";
  const status = String(event?.priceStatus || "")
    .trim()
    .toLowerCase();
  if (status === "provisional") return "Provisional";
  return null;
}

export function indexById(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const id = positiveId(row?.id);
    if (id) map.set(id, row);
  }
  return map;
}

/**
 * Attach live open return only when the open-position row id matches the event positionId.
 */
export function openReturnForPosition(openById, positionId) {
  const id = positiveId(positionId);
  if (!id) return null;
  const row = openById.get(id);
  if (!row || positiveId(row.id) !== id) return null;
  return finiteNumber(row.currentReturnPercentage);
}

export function openPositionFields(openById, positionId) {
  const id = positiveId(positionId);
  if (!id) return null;
  const row = openById.get(id);
  if (!row || positiveId(row.id) !== id) return null;
  return {
    openPrice: finiteNumber(row.openPrice),
    currentPrice: finiteNumber(row.currentPrice),
    currentReturnPercentage: finiteNumber(row.currentReturnPercentage),
    quoteSymbol: String(row.quoteSymbol || "").trim() || null,
  };
}

/**
 * Historical 30D return is usable only when the window status is ready and the
 * number is present. Null stays omitted; 0 is a real return.
 */
export function readyWindowReturn(position, window = "30D") {
  const performances =
    position?.timeBasedPerformances && typeof position.timeBasedPerformances === "object"
      ? position.timeBasedPerformances
      : {};
  const perf = performances[window];
  if (!perf || String(perf.status || "").toLowerCase() !== "ready") return null;
  return finiteNumber(perf.returnPercentage);
}

export function rankingRow(row) {
  const traderId = positiveId(row?.traderId);
  const rank = finiteNumber(row?.rank);
  if (!traderId || rank == null) return null;
  const perf = row?.timeBasedPerformance && typeof row.timeBasedPerformance === "object" ? row.timeBasedPerformance : {};
  return {
    traderId,
    rank,
    metricValue: finiteNumber(row?.metricValue),
    scoredPositionsCount: finiteNumber(perf?.coverage?.scoredPositionsCount),
    averageReturnPercentage: finiteNumber(perf?.averageReturnPercentage),
    medianReturnPercentage: finiteNumber(perf?.medianReturnPercentage),
    winRatePercentage: finiteNumber(perf?.winRatePercentage),
    sharpeRatio: finiteNumber(perf?.sharpeRatio),
  };
}

export function indexRankings(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const parsed = rankingRow(row);
    if (parsed) map.set(parsed.traderId, parsed);
  }
  return map;
}

function mergeTraderStats(target, row) {
  if (!row) return target;
  return {
    rank: target.rank ?? row.rank,
    scoredPositionsCount: target.scoredPositionsCount ?? row.scoredPositionsCount,
    averageReturnPercentage: target.averageReturnPercentage ?? row.averageReturnPercentage,
    medianReturnPercentage: target.medianReturnPercentage ?? row.medianReturnPercentage,
    winRatePercentage: target.winRatePercentage ?? row.winRatePercentage,
    sharpeRatio: target.sharpeRatio ?? row.sharpeRatio,
    avgReturnRank: target.avgReturnRank ?? (row.metric === "avg_return" ? row.rank : null),
    winRateRank: target.winRateRank ?? (row.metric === "win_rate" ? row.rank : null),
    medianReturnRank: target.medianReturnRank ?? (row.metric === "median_return" ? row.rank : null),
    sharpeRank: target.sharpeRank ?? (row.metric === "sharpe_ratio" ? row.rank : null),
  };
}

/**
 * Build the enrichment payload the first Social Signals view consumes.
 */
export function buildSignalEnrichment({
  positionIds = [],
  openRows = [],
  historyRows = [],
  avgReturnRows = [],
  winRateRows = [],
  medianReturnRows = [],
  sharpeRows = [],
  assetRankings = {},
} = {}) {
  const openById = indexById(openRows);
  const historyById = indexById(historyRows);
  const positions = {};
  for (const positionId of uniquePositiveIds(positionIds)) {
    const open = openPositionFields(openById, positionId);
    const history = historyById.get(positionId) || null;
    const openReturn = open ? open.currentReturnPercentage : null;
    const historical = !open;
    const return30d = historical ? readyWindowReturn(history, "30D") : null;
    positions[positionId] = {
      positionId,
      open: Boolean(open),
      openPrice: open?.openPrice ?? finiteNumber(history?.openPrice),
      currentPrice: open?.currentPrice ?? null,
      currentReturnPercentage: openReturn,
      return30d,
      quoteSymbol: open?.quoteSymbol || String(history?.quoteSymbol || "").trim() || null,
    };
  }

  const traders = {};
  const applyMetric = (rows, metric) => {
    for (const row of rows || []) {
      const parsed = rankingRow(row);
      if (!parsed) continue;
      const current = traders[parsed.traderId] || {
        rank: null,
        scoredPositionsCount: null,
        averageReturnPercentage: null,
        medianReturnPercentage: null,
        winRatePercentage: null,
        sharpeRatio: null,
        avgReturnRank: null,
        winRateRank: null,
        medianReturnRank: null,
        sharpeRank: null,
      };
      traders[parsed.traderId] = mergeTraderStats(current, { ...parsed, metric });
      if (metric === "avg_return") traders[parsed.traderId].rank = parsed.rank;
    }
  };
  applyMetric(avgReturnRows, "avg_return");
  applyMetric(winRateRows, "win_rate");
  applyMetric(medianReturnRows, "median_return");
  applyMetric(sharpeRows, "sharpe_ratio");

  const assets = {};
  for (const [assetIdRaw, rows] of Object.entries(assetRankings || {})) {
    const assetId = positiveId(assetIdRaw);
    if (!assetId) continue;
    const ranked = {};
    for (const row of rows || []) {
      const parsed = rankingRow(row);
      if (!parsed) continue;
      ranked[parsed.traderId] = {
        rank: parsed.rank,
        metricValue: parsed.metricValue,
        scoredPositionsCount: parsed.scoredPositionsCount,
      };
    }
    assets[assetId] = ranked;
  }

  return { positions, traders, assets };
}
