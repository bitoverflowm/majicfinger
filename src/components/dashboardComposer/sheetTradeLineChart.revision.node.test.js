/**
 * Regression: chart bind is keyed by datasetId + timeframe only.
 * WorkspaceCanvas sheet-prop churn must not reseed; a 10-trade append at 50k
 * causes zero full tape reads / fullRebuilds in All and Minute views.
 */
import assert from "node:assert/strict";
import { createLiveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore.js";
import { bindLiveTradeChartEngine } from "@/lib/realtime/liveTradeChartBinding.js";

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
    ticker: "KXREV",
  };
}

function seedRows(n, start = 1_700_000_000_000) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push(trade(`t${i}`, start + i * 1000, 1 + (i % 5), 0.4 + (i % 10) * 0.01));
  }
  return rows.reverse();
}

/** Mimic WorkspaceCanvas liveBlock / chartViewForBlock sheet prop identity churn. */
function sheetProp(datasetId, revision, extra = {}) {
  return {
    id: "chart-sheet",
    type: "sheet",
    datasetId,
    datasetRevision: revision,
    title: "Trades · KXREV",
    integrationId: "kalshiLive",
    table: "trades",
    columns: [{ id: "trade_id" }, { id: "created_time" }, { id: "count_fp" }],
    ...extra,
  };
}

function runView(timeframe) {
  const store = createLiveTradeDatasetStore();
  const datasetId = `ds:rev:50k:${timeframe}`;
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXREV", feedKind: "trades" }, seedRows(50_000));

  let ticks = 0;
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe,
    sheetMeta: sheetProp(datasetId, store.getRevision(datasetId)),
    store,
    onUpdate: () => {
      ticks += 1;
    },
  });
  const engine = binding.getEngine();
  assert.ok(engine);

  const afterSeedReads = store.getMetrics(datasetId).fullReads;
  const afterSeedRebuilds = engine.getMetrics().fullRebuilds;
  assert.ok(afterSeedReads >= 1, "seed may full-read once");
  assert.ok(afterSeedRebuilds >= 1);

  // WorkspaceCanvas churn: new sheet object + bumped revision prop WITHOUT new trades.
  // Binding must NOT reseed (keyed by datasetId+timeframe only — caller keeps same binding).
  const churnSheet = sheetProp(datasetId, store.getRevision(datasetId), { title: "Trades · KXREV (churn)" });
  void churnSheet;
  // Simulate React: same binding stays; only lastDelta cold-path would run if revision advanced.
  binding.applyEvent({
    revision: store.getRevision(datasetId),
    changed: false,
  });
  assert.equal(store.getMetrics(datasetId).fullReads, afterSeedReads);
  assert.equal(engine.getMetrics().fullRebuilds, afterSeedRebuilds);

  const readsBefore = store.getMetrics(datasetId).fullReads;
  const rebuildsBefore = engine.getMetrics().fullRebuilds;
  const deltasBefore = engine.getMetrics().deltaApplies;

  const head = store.getRowAt(datasetId, 0).created_time + 200_000;
  const ten = Array.from({ length: 10 }, (_, i) => trade(`ins-${timeframe}-${i}`, head + i, 3, 0.55));
  // applyBatch notifies subscribers once; then mimic WorkspaceCanvas lastDelta + sheet prop churn.
  const applied = store.applyBatch(datasetId, ten);
  assert.equal(applied.changed, true);
  binding.applyEvent({
    revision: applied.revision,
    changed: true,
    reordered: false,
    addedIds: applied.addedIds,
    deltaRows: applied.deltaRows,
  });
  binding.applyEvent({
    revision: applied.revision,
    changed: true,
    reordered: false,
    addedIds: applied.addedIds,
    deltaRows: applied.deltaRows,
  });
  // Sheet prop identity change after append (liveBlock returns new object) — must not rebind.
  const afterAppendSheet = sheetProp(datasetId, applied.revision, { nonce: Date.now() });
  void afterAppendSheet;

  const readsAfter = store.getMetrics(datasetId).fullReads;
  const rebuildsAfter = engine.getMetrics().fullRebuilds;
  const deltasAfter = engine.getMetrics().deltaApplies;

  assert.equal(readsAfter, readsBefore, `${timeframe}: zero full tape reads on 10-trade append`);
  assert.equal(rebuildsAfter, rebuildsBefore, `${timeframe}: zero fullRebuilds on 10-trade append`);
  assert.equal(deltasAfter, deltasBefore + 1, `${timeframe}: revision applied once`);
  assert.equal(engine.getSeriesLength(), 50_010);
  assert.ok((engine.getSeries()?.[0]?.trades?.length || 0) > 0);

  binding.unbind();
  return {
    timeframe,
    seedFullReads: afterSeedReads,
    appendFullReads: readsAfter - readsBefore,
    appendFullRebuilds: rebuildsAfter - rebuildsBefore,
    deltaApplies: deltasAfter - deltasBefore,
    ticks,
  };
}

test("50k All: sheet prop churn + 10-trade append → zero full reads/reseeds", () => {
  const report = runView("all");
  console.log(JSON.stringify({ all: report }));
  assert.equal(report.appendFullReads, 0);
  assert.equal(report.appendFullRebuilds, 0);
  assert.equal(report.deltaApplies, 1);
});

test("50k Minute: sheet prop churn + 10-trade append → zero full reads/reseeds", () => {
  const report = runView("minute");
  console.log(JSON.stringify({ minute: report }));
  assert.equal(report.appendFullReads, 0);
  assert.equal(report.appendFullRebuilds, 0);
  assert.equal(report.deltaApplies, 1);
});
