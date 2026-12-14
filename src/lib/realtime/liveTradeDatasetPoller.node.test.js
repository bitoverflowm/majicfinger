import assert from "node:assert/strict";
import { createLiveTradeDatasetPollerRegistry } from "@/lib/realtime/liveTradeDatasetPoller.js";
import { createLiveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore.js";
import { createIncrementalTradeLineSeries } from "@/lib/realtime/incrementalTradeLineSeries.js";
import { formatVisibleBand, visibleBandDamage } from "@/lib/realtime/liveTradeDatasetStore.js";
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
    no_price_dollars: 1 - price,
    ticker: "KXTEST-1",
  };
}

function seedRows(n, startTime = 1_700_000_000_000) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push(trade(`t${i}`, startTime + i * 1000, 1 + (i % 5), 0.4 + (i % 10) * 0.01));
  }
  return rows.reverse();
}

test("poller is keyed by dataset — remount does not start a second transport", () => {
  const registry = createLiveTradeDatasetPollerRegistry();
  let starts = 0;
  const startTransport = () => {
    starts += 1;
    return { stop() {} };
  };
  const a = registry.attachConsumer("ds:1", "page:sheet", {
    block: { id: "sheet" },
    def: { endpoint: "trades" },
    startTransport,
    handlers: {},
  });
  assert.equal(a.started, true);
  assert.equal(starts, 1);
  const b = registry.attachConsumer("ds:1", "page:chart", {
    block: { id: "chart" },
    def: { endpoint: "trades" },
    startTransport,
    handlers: {},
  });
  assert.equal(b.reused, true);
  assert.equal(starts, 1);
  assert.equal(registry.startCount("ds:1"), 1);
  assert.equal(registry.consumerCount("ds:1"), 2);
});

test("removing sheet keeps poller while chart consumer remains", () => {
  const registry = createLiveTradeDatasetPollerRegistry();
  let stopped = 0;
  const startTransport = () => ({
    stop() {
      stopped += 1;
    },
  });
  registry.attachConsumer("ds:2", "page:sheet", { block: {}, def: {}, startTransport, handlers: {} });
  registry.attachConsumer("ds:2", "page:chart", { block: {}, def: {}, startTransport, handlers: {} });
  const det = registry.detachConsumer("ds:2", "page:sheet");
  assert.equal(det.stopped, false);
  assert.equal(det.remaining, 1);
  assert.equal(stopped, 0);
  assert.equal(registry.isRunning("ds:2"), true);
  const last = registry.detachConsumer("ds:2", "page:chart");
  assert.equal(last.stopped, true);
  assert.equal(stopped, 1);
});

test("explicit stop tears down even with consumers", () => {
  const registry = createLiveTradeDatasetPollerRegistry();
  let stopped = 0;
  registry.attachConsumer("ds:3", "page:sheet", {
    block: {},
    def: {},
    startTransport: () => ({
      stop() {
        stopped += 1;
      },
    }),
    handlers: {},
  });
  registry.attachConsumer("ds:3", "page:chart", {
    block: {},
    def: {},
    startTransport: () => ({ stop() {} }),
    handlers: {},
  });
  assert.equal(registry.stopDataset("ds:3"), true);
  assert.equal(stopped, 1);
  assert.equal(registry.isRunning("ds:3"), false);
  assert.equal(registry.consumerCount("ds:3"), 0);
});

test("incremental chart series applies batch deltas without full remap", () => {
  const series = createIncrementalTradeLineSeries({ title: "Trades · KX", integrationId: "kalshiLive" });
  const base = seedRows(1000);
  series.rebuildFromRows(base);
  const afterSeed = series.getMetrics();
  assert.equal(afterSeed.fullRebuilds, 1);
  assert.equal(series.getSeriesLength(), 1000);
  assert.ok(series.getSeries().length >= 1);

  const head = base[0].created_time + 50_000;
  const deltaRows = Array.from({ length: 10 }, (_, i) => trade(`n${i}`, head + i, 2, 0.55));
  series.applyDelta({
    revision: 2,
    changed: true,
    reordered: false,
    addedIds: deltaRows.map((row) => row.trade_id),
    deltaRows,
  });
  const afterDelta = series.getMetrics();
  assert.equal(afterDelta.deltaApplies, 1);
  assert.equal(afterDelta.fullRebuilds, 1);
  assert.ok(afterDelta.rowsScanned - afterSeed.rowsScanned < 50);
  assert.equal(series.getSeriesLength(), 1010);
  assert.equal(series.snapshot().series.length >= 1, true);
});

test("grid+chart traces at 1k/10k/50k (batch deltas, visible band, incremental series)", () => {
  const columns = [
    { id: "trade_id", title: "Trade id" },
    { id: "created_time", title: "Created", type: "number" },
    { id: "count_fp", title: "Count", type: "number" },
    { id: "yes_price_dollars", title: "Yes", type: "number" },
    { id: "no_price_dollars", title: "No", type: "number" },
    { id: "ticker", title: "Ticker" },
  ];
  const viewport = { rowStart: 0, rowEnd: 23 };
  /** @type {Record<string, object>} */
  const report = {};

  for (const size of [1000, 10_000, 50_000]) {
    const store = createLiveTradeDatasetStore();
    const datasetId = `ds:trace:${size}`;
    store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, seedRows(size));
    const chart = createIncrementalTradeLineSeries({ title: "Trades · KX", integrationId: "kalshiLive" });
    chart.rebuildFromRows(store.getRows(datasetId));

    const legacyStart = Date.now();
    const legacyCells = cellsFromRecords(columns, store.getRows(datasetId));
    const legacyChartStart = Date.now();
    // Legacy chart: full normalize + series rebuild
    const legacySeries = createIncrementalTradeLineSeries({ title: "Trades · KX", integrationId: "kalshiLive" });
    legacySeries.rebuildFromRows(store.getRows(datasetId));
    const legacyChartMs = Date.now() - legacyChartStart;
    const legacyMs = Date.now() - legacyStart;

    const m0 = { ...store.getMetrics(datasetId) };
    const c0 = chart.getMetrics();
    store.applyBatch(datasetId, store.getRows(datasetId).slice(0, 8));
    chart.applyDelta({ revision: store.getRevision(datasetId), changed: false });
    const mDup = { ...store.getMetrics(datasetId) };
    const cDup = chart.getMetrics();

    const head = store.getRows(datasetId)[0].created_time + 100_000;
    const ten = Array.from({ length: 10 }, (_, i) => trade(`ins-${size}-${i}`, head + i, 3, 0.52));
    const applied = store.applyBatch(datasetId, ten);
    const chartAfter = chart.applyDelta({
      revision: applied.revision,
      changed: applied.changed,
      reordered: applied.reordered,
      addedIds: applied.addedIds,
      deltaRows: applied.deltaRows,
    });
    const band = formatVisibleBand(
      store.getRows(datasetId),
      columns,
      viewport.rowStart,
      viewport.rowEnd,
      (value) => (value == null ? "" : String(value)),
    );
    const damage = visibleBandDamage(columns.length, viewport.rowStart, viewport.rowEnd, {
      prepended: applied.added,
    });
    const mTen = { ...store.getMetrics(datasetId) };
    const cTen = chart.getMetrics();

    const late = trade(`late-${size}`, store.getRows(datasetId).at(-1).created_time + 10, 9, 0.48);
    const lateApplied = store.applyBatch(datasetId, [late]);
    chart.applyDelta({
      revision: lateApplied.revision,
      changed: lateApplied.changed,
      reordered: lateApplied.reordered,
      addedIds: lateApplied.addedIds,
      deltaRows: lateApplied.deltaRows,
      rows: store.getRows(datasetId),
    });
    const mLate = { ...store.getMetrics(datasetId) };
    const cLate = chart.getMetrics();

    report[size] = {
      legacy: {
        fullGridCells: Object.keys(legacyCells).length,
        fullGridMs: legacyMs,
        fullChartRebuildMs: legacyChartMs,
        fullChartPoints: legacySeries.getTrades().length,
      },
      duplicate: {
        store: { rowsScanned: mDup.rowsScanned - m0.rowsScanned, rowsCopied: mDup.rowsCopied - m0.rowsCopied, notifications: mDup.subscriberNotifications - m0.subscriberNotifications },
        chart: { fullRebuilds: cDup.fullRebuilds - c0.fullRebuilds, deltaApplies: cDup.deltaApplies - c0.deltaApplies, pointsTouched: cDup.pointsTouched - c0.pointsTouched },
      },
      tenInserts: {
        store: {
          rowsScanned: mTen.rowsScanned - mDup.rowsScanned,
          rowsCopied: mTen.rowsCopied - mDup.rowsCopied,
          notifications: mTen.subscriberNotifications - mDup.subscriberNotifications,
        },
        grid: { visibleCellsFormatted: band.cellsFormatted, visibleDamageCells: damage.length },
        chart: {
          fullRebuilds: cTen.fullRebuilds - cDup.fullRebuilds,
          deltaApplies: cTen.deltaApplies - cDup.deltaApplies,
          rowsScanned: cTen.rowsScanned - cDup.rowsScanned,
          pointsTouched: cTen.pointsTouched - cDup.pointsTouched,
          seriesLength: chartAfter.metrics.seriesLength,
        },
      },
      late: {
        store: {
          rowsScanned: mLate.rowsScanned - mTen.rowsScanned,
          rowsCopied: mLate.rowsCopied - mTen.rowsCopied,
        },
        chart: {
          fullRebuilds: cLate.fullRebuilds - cTen.fullRebuilds,
          deltaApplies: cLate.deltaApplies - cTen.deltaApplies,
          pointsTouched: cLate.pointsTouched - cTen.pointsTouched,
        },
      },
      finalCount: store.selectCount(datasetId),
      revision: store.getRevision(datasetId),
    };

    assert.equal(report[size].duplicate.store.rowsCopied, 0);
    assert.equal(report[size].tenInserts.store.rowsCopied, 10);
    assert.ok(report[size].tenInserts.store.rowsScanned < 100);
    assert.equal(report[size].tenInserts.chart.fullRebuilds, 0);
    assert.equal(report[size].tenInserts.chart.deltaApplies, 1);
    assert.equal(report[size].tenInserts.chart.pointsTouched, 10);
    assert.equal(report[size].tenInserts.grid.visibleCellsFormatted, columns.length * 24);
  }

  console.log(JSON.stringify({ gridChartTraces: report }, null, 2));
});
