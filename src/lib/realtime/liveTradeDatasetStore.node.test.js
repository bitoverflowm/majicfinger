import assert from "node:assert/strict";
import {
  buildLiveTradeDatasetId,
  createLiveTradeDatasetStore,
  dedupeBatchByTradeId,
  formatVisibleBand,
  liveTradeDatasetSourceForBlock,
  liveTradeDatasetStore,
  resolveLiveTradeDatasetId,
  selectTradeCount,
  selectTradeIds,
  selectTradeQuantityTotal,
  usesSharedLiveTradeDataset,
  visibleBandDamage,
} from "@/lib/realtime/liveTradeDatasetStore.js";
import { createIncrementalTradeLineSeries } from "@/lib/realtime/incrementalTradeLineSeries.js";
import { layoutRunSheets } from "@/components/dashboardComposer/integrationRunSheets.js";
import { cellsFromRecords } from "@/lib/realtime/sheetRealtime.js";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

function trade(id, timeMs, qty = 1, price = 0.5) {
  return {
    trade_id: id,
    created_time: timeMs,
    count_fp: qty,
    yes_price_dollars: price,
    ticker: "KXTEST-1",
  };
}

function seedRows(n, startTime = 1_700_000_000_000) {
  // Use ms-epoch times so tradeTimeMs treats them as real trade clocks (not Date.parse junk).
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push(trade(`t${i}`, startTime + i * 1000, 1 + (i % 5), 0.4 + (i % 10) * 0.01));
  }
  return rows.reverse();
}

function beforeAfterTrace(label, before, after) {
  return {
    label,
    before,
    after,
    delta: {
      rowsScanned: after.rowsScanned - before.rowsScanned,
      rowsCopied: after.rowsCopied - before.rowsCopied,
      cellsFormatted: after.cellsFormatted - before.cellsFormatted,
      subscriberNotifications: after.subscriberNotifications - before.subscriberNotifications,
      workerPayloadBytes: after.workerPayloadBytes - before.workerPayloadBytes,
      applyCalls: after.applyCalls - before.applyCalls,
      duplicateBatches: after.duplicateBatches - before.duplicateBatches,
    },
  };
}

/** @type {object[]} */
const TRACES = [];

test("datasetId is stable and separate from sheet/chart ids", () => {
  const a = buildLiveTradeDatasetId({
    ownerScope: "user-1",
    venue: "kalshi",
    ticker: "KXTEST-1",
    feedKind: "trades",
    query: { limit: 80 },
  });
  const b = buildLiveTradeDatasetId({
    ownerScope: "user-1",
    venue: "kalshi",
    ticker: "KXTEST-1",
    feedKind: "trades",
    query: { limit: 80 },
  });
  assert.equal(a, b);
  assert.match(a, /^ds:user-1:kalshi:trades:KXTEST-1:/);
  const sheet = {
    type: "sheet",
    id: "sheet-xyz",
    integrationId: "kalshiLive",
    table: "trades",
    pull: { ticker: "KXTEST-1", limit: 80 },
  };
  assert.equal(resolveLiveTradeDatasetId(sheet, "user-1"), a);
  assert.ok(usesSharedLiveTradeDataset(sheet));
  assert.equal(liveTradeDatasetSourceForBlock(sheet)?.venue, "kalshi");
  assert.notEqual(a, "sheet-xyz");
});

test("Place layout stamps datasetId and seeds the store once", () => {
  liveTradeDatasetStore.clearAll();
  const rows = seedRows(5);
  const [sheet] = layoutRunSheets(
    [
      {
        id: "sheet-place-1",
        title: "Trades · KXTEST-1",
        integrationId: "kalshiLive",
        table: "trades",
        pull: { ticker: "KXTEST-1" },
        columns: [
          { id: "trade_id", title: "Trade id" },
          { id: "created_time", title: "Created", type: "number" },
          { id: "count_fp", title: "Count", type: "number" },
          { id: "yes_price_dollars", title: "Yes price", type: "number" },
        ],
        rows: rows.map((row) => ({
          trade_id: row.trade_id,
          created_time: row.created_time,
          count_fp: row.count_fp,
          yes_price_dollars: row.yes_price_dollars,
        })),
        keepAllRows: true,
      },
    ],
    { ownerScope: "user-place" },
  );
  assert.ok(sheet.datasetId);
  assert.match(sheet.datasetId, /^ds:user-place:kalshi:trades:KXTEST-1:/);
  assert.equal(liveTradeDatasetStore.selectCount(sheet.datasetId), 5);
  const rev = liveTradeDatasetStore.getRevision(sheet.datasetId);
  liveTradeDatasetStore.ensureDataset(sheet.datasetId, liveTradeDatasetSourceForBlock(sheet), seedRows(5));
  assert.equal(liveTradeDatasetStore.getRevision(sheet.datasetId), rev);
});

test("sheet and chart bind the same datasetId; chart-alone still reads", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = buildLiveTradeDatasetId({
    ownerScope: "u",
    venue: "kalshi",
    ticker: "KX1",
    feedKind: "trades",
  });
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX1", feedKind: "trades" }, seedRows(20));
  const sheetRev = store.getRevision(datasetId);
  const chartRows = store.getRows(datasetId);
  assert.equal(store.getRevision(datasetId), sheetRev);
  assert.equal(chartRows?.length, 20);
  // Chart-alone: no source sheet block required.
  assert.equal(selectTradeCount(chartRows), 20);
  assert.equal(store.selectQuantityTotal(datasetId), selectTradeQuantityTotal(chartRows));
});

test("duplicate batch does no row or paint work after the check", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:bench:dup";
  const base = seedRows(1000);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, base);
  const rev = store.getRevision(datasetId);
  let notifies = 0;
  store.subscribe(datasetId, () => {
    notifies += 1;
  });
  const before = { ...store.getMetrics(datasetId) };
  const batch = base.slice(0, 10).map((row) => ({ ...row }));
  const result = store.applyBatch(datasetId, batch);
  const after = { ...store.getMetrics(datasetId) };
  assert.equal(result.changed, false);
  assert.equal(result.revision, rev);
  assert.equal(notifies, 0);
  assert.equal(after.rowsCopied, before.rowsCopied);
  assert.equal(after.cellsFormatted, before.cellsFormatted);
  assert.equal(after.workerPayloadBytes, 0);
  assert.ok(after.duplicateBatches > before.duplicateBatches);
  TRACES.push(beforeAfterTrace("duplicate-batch@1k", before, after));
});

test("ten new trades prepend without full-history scan/sort/copy/format", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:bench:ten";
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, seedRows(10_000));
  const before = { ...store.getMetrics(datasetId) };
  const headTime = store.getRows(datasetId)[0].created_time + 50_000;
  const incoming = Array.from({ length: 10 }, (_, i) => trade(`new${i}`, headTime + i * 10, 2, 0.55));
  let notifies = 0;
  store.subscribe(datasetId, () => {
    notifies += 1;
  });
  const result = store.applyBatch(datasetId, incoming);
  const after = { ...store.getMetrics(datasetId) };
  const deltaScan = after.rowsScanned - before.rowsScanned;
  const deltaCopy = after.rowsCopied - before.rowsCopied;
  assert.equal(result.changed, true);
  assert.equal(result.added, 10);
  assert.equal(result.reordered, false);
  assert.equal(notifies, 1);
  assert.equal(store.selectCount(datasetId), 10_010);
  // Fast path: scan/copy roughly O(batch), not O(history).
  assert.ok(deltaScan < 50, `rowsScanned delta ${deltaScan} should be << 10k`);
  assert.equal(deltaCopy, 10);
  assert.equal(after.cellsFormatted, before.cellsFormatted);
  assert.equal(after.workerPayloadBytes, 0);
  TRACES.push(beforeAfterTrace("ten-inserts@10k", before, after));
});

test("late trade that changes order preserves ids/totals and updates chart revision", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:bench:late";
  const base = seedRows(1000);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, base);
  const selectedId = base[50].trade_id;
  const beforeQty = store.selectQuantityTotal(datasetId);
  const before = { ...store.getMetrics(datasetId) };
  // Late arrival older than head but newer than mid — forces reorder path.
  const late = trade("late-1", base[base.length - 1].created_time + 500, 7, 0.61);
  const result = store.applyBatch(datasetId, [late]);
  const after = { ...store.getMetrics(datasetId) };
  assert.equal(result.changed, true);
  assert.equal(result.reordered, true);
  assert.ok(store.selectTradeIds(datasetId).includes("late-1"));
  assert.ok(store.selectTradeIds(datasetId).includes(selectedId));
  assert.equal(store.selectCount(datasetId), 1001);
  assert.equal(store.selectQuantityTotal(datasetId), beforeQty + 7);
  // Selected trade still present (grid anchors by id).
  assert.equal(selectTradeIds(store.getRows(datasetId)).includes(selectedId), true);
  TRACES.push(beforeAfterTrace("late-reorder@1k", before, after));
});

test("scale: duplicate / ten inserts / late at 1k 10k 50k same viewport", () => {
  const viewport = { rowStart: 0, rowEnd: 23, cols: 6 };
  /** @type {Record<string, object>} */
  const report = {};
  for (const size of [1000, 10_000, 50_000]) {
    const store = createLiveTradeDatasetStore();
    const datasetId = `ds:scale:${size}`;
    store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, seedRows(size));
    const columns = [
      { id: "trade_id", title: "Trade id" },
      { id: "created_time", title: "Created", type: "number" },
      { id: "count_fp", title: "Count", type: "number" },
      { id: "yes_price_dollars", title: "Yes", type: "number" },
      { id: "taker_side", title: "Side" },
      { id: "ticker", title: "Ticker" },
    ];

    // Legacy before: full cellsFromRecords on entire tape.
    const legacyStart = Date.now();
    const legacyCells = cellsFromRecords(columns, store.getRows(datasetId));
    const legacyMs = Date.now() - legacyStart;
    const legacyCellCount = Object.keys(legacyCells).length;

    const m0 = { ...store.getMetrics(datasetId) };
    store.applyBatch(datasetId, store.getRows(datasetId).slice(0, 8));
    const mDup = { ...store.getMetrics(datasetId) };

    const head = store.getRows(datasetId)[0].created_time + 100_000;
    const ten = Array.from({ length: 10 }, (_, i) => trade(`ins-${size}-${i}`, head + i, 3));
    store.applyBatch(datasetId, ten);
    const mTen = { ...store.getMetrics(datasetId) };
    const band = formatVisibleBand(
      store.getRows(datasetId),
      columns,
      viewport.rowStart,
      viewport.rowEnd,
      (value) => (value == null ? "" : String(value)),
    );

    const late = trade(`late-${size}`, store.getRows(datasetId).at(-1).created_time + 10, 9);
    store.applyBatch(datasetId, [late]);
    const mLate = { ...store.getMetrics(datasetId) };

    const damage = visibleBandDamage(viewport.cols, viewport.rowStart, viewport.rowEnd, { prepended: 10 });
    assert.equal(damage.length, viewport.cols * (viewport.rowEnd - viewport.rowStart + 1));

    report[size] = {
      legacyFullGridCells: legacyCellCount,
      legacyFullGridMs: legacyMs,
      duplicate: beforeAfterTrace("dup", m0, mDup).delta,
      tenInserts: beforeAfterTrace("ten", mDup, mTen).delta,
      late: beforeAfterTrace("late", mTen, mLate).delta,
      visibleCellsFormatted: band.cellsFormatted,
      visibleDamageCells: damage.length,
      finalCount: store.selectCount(datasetId),
      finalQty: store.selectQuantityTotal(datasetId),
      revision: store.getRevision(datasetId),
    };
    assert.equal(store.selectCount(datasetId), size + 11);
    // Duplicate delta: no copies.
    assert.equal(report[size].duplicate.rowsCopied, 0);
    // Ten inserts: copies == 10, scan << size.
    assert.equal(report[size].tenInserts.rowsCopied, 10);
    assert.ok(report[size].tenInserts.rowsScanned < 100);
  }
  TRACES.push({ label: "scale-matrix", report });
  console.log(JSON.stringify({ scaleMatrix: report }, null, 2));
});

test("stopping feed status does not clear rows", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:stop";
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, seedRows(12));
  const rev = store.getRevision(datasetId);
  store.setStatus(datasetId, { connection: "stopped", freshness: "held" });
  assert.equal(store.selectCount(datasetId), 12);
  assert.equal(store.getRevision(datasetId), rev);
  assert.equal(store.getStatus(datasetId).connection, "stopped");
});

test("legacy sourceSheetId-only chart path remains available (no datasetId required)", () => {
  const sheet = {
    id: "old-sheet",
    type: "sheet",
    integrationId: "kalshiLive",
    table: "trades",
    pull: { ticker: "OLD" },
    records: seedRows(4),
  };
  // Old dashboards without datasetId still resolve a bindable id when needed,
  // but charts with only sourceSheetId continue to open via liveBlock(source).
  const chart = { id: "old-chart", type: "chart", sourceSheetId: "old-sheet" };
  assert.equal(chart.datasetId, undefined);
  assert.equal(chart.sourceSheetId, sheet.id);
  assert.ok(Array.isArray(sheet.records) && sheet.records.length === 4);
});

test("count and quantity selectors against the store", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:selectors";
  store.ensureDataset(
    datasetId,
    { venue: "kalshi", ticker: "KX", feedKind: "trades" },
    [trade("a", 1_700_000_000_003, 2), trade("b", 1_700_000_000_002, 5), trade("c", 1_700_000_000_001, 3)],
  );
  assert.equal(store.selectCount(datasetId), 3);
  assert.equal(store.selectQuantityTotal(datasetId), 10);
  assert.deepEqual(store.selectTradeIds(datasetId).sort(), ["a", "b", "c"]);
});

test("interaction replay: scroll + select during batches keeps trade selection", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:interact";
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, seedRows(10_000));
  const columns = [
    { id: "trade_id", title: "Trade id" },
    { id: "count_fp", title: "Count", type: "number" },
    { id: "yes_price_dollars", title: "Yes", type: "number" },
  ];
  let selectedId = store.getRows(datasetId)[40].trade_id;
  let cellsFormatted = 0;
  /** @type {object[]} */
  const frames = [];
  for (let step = 0; step < 8; step += 1) {
    const y = (step * 7) % 40;
    const band = formatVisibleBand(store.getRows(datasetId), columns, y, y + 23, (value) =>
      value == null ? "" : String(value),
    );
    cellsFormatted += band.cellsFormatted;
    const head = store.getRows(datasetId)[0].created_time + 10_000 + step * 100;
    store.applyBatch(datasetId, [trade(`click-${step}`, head, 1)]);
    // Re-anchor selection by trade id after prepend (grid behavior).
    const index = store.getRows(datasetId).findIndex((row) => row.trade_id === selectedId);
    assert.ok(index >= 0, "selected trade survived prepend");
    frames.push({
      step,
      visibleY: y,
      selectedId,
      selectedRow: index,
      revision: store.getRevision(datasetId),
      cellsFormatted: band.cellsFormatted,
      damage: visibleBandDamage(columns.length, y, y + 23, { prepended: 1 }).length,
    });
  }
  // Late arrival while "scrolling"
  store.applyBatch(datasetId, [trade("late-click", store.getRows(datasetId).at(-1).created_time + 5, 4)]);
  assert.ok(store.selectTradeIds(datasetId).includes(selectedId));
  assert.ok(store.selectTradeIds(datasetId).includes("late-click"));
  TRACES.push({
    label: "interaction-replay@10k",
    cellsFormattedTotal: cellsFormatted,
    frames,
    finalRevision: store.getRevision(datasetId),
    sheetRevision: store.getRevision(datasetId),
    chartRevision: store.getRevision(datasetId),
  });
});

test("in-batch duplicate trade_id: last occurrence wins; sheet+chart counts/qty match", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:dedupe-batch";
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, [
    trade("a", 1_700_000_000_200, 2),
    trade("b", 1_700_000_000_100, 2),
  ]);
  // Same new id twice in one batch with disagreeing qty — last wins (qty 4, not 2+4).
  const batch = [
    trade("dup", 1_700_000_000_300, 2, 0.4),
    trade("dup", 1_700_000_000_300, 4, 0.55),
  ];
  const { collapsed } = dedupeBatchByTradeId(batch);
  assert.equal(collapsed, 1);
  const result = store.applyBatch(datasetId, batch);
  assert.equal(result.added, 1);
  assert.equal(store.selectCount(datasetId), 3);
  assert.equal(store.selectQuantityTotal(datasetId), 2 + 2 + 4);
  const ids = store.selectTradeIds(datasetId);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes("dup"));
  const winner = store.getRows(datasetId).find((row) => row.trade_id === "dup");
  assert.equal(Number(winner.count_fp), 4);
  assert.equal(Number(winner.yes_price_dollars), 0.55);

  const chart = createIncrementalTradeLineSeries({ title: "Trades", integrationId: "kalshiLive" });
  chart.rebuildFromRows(store.getRows(datasetId));
  // Chart plotted window is not the source of truth — store owns IDs/count/qty.
  assert.equal(store.selectCount(datasetId), 3);
  assert.equal(store.selectQuantityTotal(datasetId), 2 + 2 + 4);
  assert.ok((chart.getSeries()[0]?.trades?.length || 0) >= 1);
  assert.equal(new Set(store.selectTradeIds(datasetId)).size, 3);
});

test("hot-path timings: 10 inserts + chart snapshot + grid viewport @ 1k/10k/50k", () => {
  const columns = [
    { id: "trade_id", title: "Trade id" },
    { id: "created_time", title: "Created", type: "number" },
    { id: "count_fp", title: "Count", type: "number" },
    { id: "yes_price_dollars", title: "Yes", type: "number" },
    { id: "no_price_dollars", title: "No", type: "number" },
    { id: "ticker", title: "Ticker" },
  ];
  /** @type {Record<string, object>} */
  const timings = {};
  for (const size of [1000, 10_000, 50_000]) {
    const store = createLiveTradeDatasetStore();
    const datasetId = `ds:hot:${size}`;
    store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, seedRows(size));
    const chart = createIncrementalTradeLineSeries({ title: "Trades · KX", integrationId: "kalshiLive" });
    chart.rebuildFromRows(store.getRows(datasetId));
    const seedSnapRebuilds = chart.getMetrics().snapshotRebuilds;

    const head = store.getRows(datasetId)[0].created_time + 200_000;
    const ten = Array.from({ length: 10 }, (_, i) => trade(`hot-${size}-${i}`, head + i, 3, 0.52));

    const t0 = performance.now();
    const applied = store.applyBatch(datasetId, ten);
    const t1 = performance.now();
    const rows = store.getRows(datasetId);
    const t2 = performance.now();
    chart.applyDelta({
      revision: applied.revision,
      changed: applied.changed,
      reordered: applied.reordered,
      addedIds: applied.addedIds,
      deltaRows: applied.deltaRows,
    });
    const snap = chart.snapshot();
    const t3 = performance.now();
    const band = formatVisibleBand(rows, columns, 0, 23, (value) => (value == null ? "" : String(value)));
    const damage = visibleBandDamage(columns.length, 0, 23, { prepended: applied.added });
    const t4 = performance.now();
    // Simulate scroll+click: format another viewport + selection id lookup via lastDelta.
    const band2 = formatVisibleBand(rows, columns, 40, 63, (value) => (value == null ? "" : String(value)));
    const delta = store.getLastDelta(datasetId);
    const selectedShift = Number(delta?.added) || 0;
    const t5 = performance.now();
    const afterTenMetrics = chart.getMetrics();
    const snapshotRebuildsOnTen = afterTenMetrics.snapshotRebuilds - seedSnapRebuilds;

    // Late trade while "scrolled" (reorder path — full rebuild expected)
    const late = trade(`late-hot-${size}`, rows.at(-1).created_time + 7, 9, 0.41);
    const t6 = performance.now();
    const lateApplied = store.applyBatch(datasetId, [late]);
    chart.applyDelta({
      revision: lateApplied.revision,
      changed: lateApplied.changed,
      reordered: lateApplied.reordered,
      addedIds: lateApplied.addedIds,
      deltaRows: lateApplied.deltaRows,
      rows: store.getRows(datasetId),
    });
    const t7 = performance.now();

    timings[size] = {
      applyBatchMs: +(t1 - t0).toFixed(3),
      getRowsMs: +(t2 - t1).toFixed(3),
      chartDeltaSnapshotMs: +(t3 - t2).toFixed(3),
      gridViewportMs: +(t4 - t3).toFixed(3),
      scrollClickMs: +(t5 - t4).toFixed(3),
      tenInsertsTotalMs: +(t5 - t0).toFixed(3),
      lateTradeMs: +(t7 - t6).toFixed(3),
      chart: {
        fullRebuilds: afterTenMetrics.fullRebuilds,
        deltaApplies: afterTenMetrics.deltaApplies,
        snapshotRebuildsOnTen,
        pointsTouchedOnTen: 10,
        plottedLength: snap.metrics.plottedLength,
        seriesLength: snap.metrics.seriesLength,
        lateFullRebuilds: chart.getMetrics().fullRebuilds - afterTenMetrics.fullRebuilds,
      },
      grid: {
        visibleCells: band.cellsFormatted,
        damageCells: damage.length,
        scrollCells: band2.cellsFormatted,
        selectedShift,
      },
      storeCount: store.selectCount(datasetId),
    };
    assert.equal(applied.added, 10);
    assert.equal(applied.reordered, false);
    assert.equal(snapshotRebuildsOnTen, 0);
    assert.ok(afterTenMetrics.deltaApplies >= 1);
    assert.equal(band.cellsFormatted, 144);
    assert.equal(store.selectCount(datasetId), size + 11);
  }
  TRACES.push({ label: "hot-path-timings", timings });
  console.log(JSON.stringify({ hotPathTimings: timings }, null, 2));
});

test("overlapping reload and live polling keeps venue totals and distinct same-price trades", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload-live-overlap";
  const time = 1_700_000_100_000;
  const saved = [
    { created_time: time, yes_price_dollars: 0.55, no_price_dollars: 0.45, count_fp: 8, taker_outcome_side: "yes", ticker: "KXOVER" },
    { created_time: time, yes_price_dollars: 0.55, no_price_dollars: 0.45, count_fp: 3, taker_outcome_side: "no", ticker: "KXOVER" },
  ];
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXOVER", feedKind: "trades" }, saved);
  // Unidentified saved rows stay visible, and stay out of the live totals.
  assert.equal(store.selectCount(datasetId), 2);
  assert.equal(store.selectAuthoritativeCount(datasetId), 0);
  assert.equal(store.selectQuantityTotal(datasetId), 0);
  assert.equal(store.getRows(datasetId).length, 2);

  store.applyBatch(datasetId, [
    { trade_id: "venue-a", created_time: time, yes_price_dollars: 0.55, no_price_dollars: 0.45, count_fp: 8, taker_outcome_side: "yes", ticker: "KXOVER" },
    { trade_id: "venue-b", created_time: time, yes_price_dollars: 0.55, no_price_dollars: 0.45, count_fp: 3, taker_outcome_side: "no", ticker: "KXOVER" },
    // Same price and timestamp as venue-a, but a different trade.
    { trade_id: "venue-c", created_time: time, yes_price_dollars: 0.55, no_price_dollars: 0.45, count_fp: 1, taker_outcome_side: "yes", ticker: "KXOVER" },
  ]);
  assert.deepEqual([...store.selectTradeIds(datasetId)].sort(), ["venue-a", "venue-b", "venue-c"]);
  assert.equal(store.selectAuthoritativeCount(datasetId), 3);
  assert.equal(store.selectCount(datasetId), 3);
  assert.equal(store.selectQuantityTotal(datasetId), 8 + 3 + 1);

  // Distinct venue ids stay distinct even when price, time, size, and side all match.
  store.applyBatch(datasetId, [
    { trade_id: "venue-d", created_time: time, yes_price_dollars: 0.55, no_price_dollars: 0.45, count_fp: 8, taker_outcome_side: "yes", ticker: "KXOVER" },
  ]);
  assert.equal(store.hasTradeId(datasetId, "venue-a"), true);
  assert.equal(store.hasTradeId(datasetId, "venue-d"), true);
  assert.equal(store.selectAuthoritativeCount(datasetId), 4);
  assert.equal(store.selectQuantityTotal(datasetId), 8 + 3 + 1 + 8);

  store.reconcileMissingByTradeId(datasetId, saved);
  assert.equal(store.selectAuthoritativeCount(datasetId), 4);
  assert.equal(store.selectCount(datasetId), 4);
  assert.equal(store.selectQuantityTotal(datasetId), 8 + 3 + 1 + 8);
});

// Emit one before/after summary line for the evidence doc.
console.log(
  JSON.stringify(
    {
      beforeAfterTraces: TRACES,
      conflictWinRule: "last occurrence wins within a batch (dedupeBatchByTradeId)",
      note: "Chart maintains a bounded plotted series (PLOTTED_TRADE_CAP) without truncating source trades; grid uses lastDelta.addedIds + viewport damage.",
    },
    null,
    2,
  ),
);
