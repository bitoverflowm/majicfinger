import assert from "node:assert/strict";
import { downsampleTimeline } from "@/lib/realtime/downsampleTimeline.js";
import {
  createIncrementalTradeLineSeries,
  PLOTTED_TRADE_CAP,
} from "@/lib/realtime/incrementalTradeLineSeries.js";
import {
  createLiveTradeDatasetStore,
  selectTradeIds,
  selectTradeQuantityTotal,
} from "@/lib/realtime/liveTradeDatasetStore.js";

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
    ticker: "KX",
  };
}

function seedRows(n, startTime = 1_700_000_000_000) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push(trade(`t${i}`, startTime + i * 1000, 1 + (i % 5), 0.4 + (i % 10) * 0.01));
  }
  return rows.reverse(); // newest-first
}

test("downsample keeps newest and oldest across full timeline", () => {
  const rows = seedRows(10_000);
  const sampled = downsampleTimeline(rows, 2500);
  assert.ok(sampled.length <= 2500);
  assert.equal(sampled[0].trade_id, rows[0].trade_id); // newest
  assert.equal(sampled[sampled.length - 1].trade_id, rows[rows.length - 1].trade_id); // oldest
  assert.ok(sampled.length >= 2000);
});

test(">10k fixture: older periods appear; charting never changes source IDs/count/qty", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:downsample:12k";
  const rows = seedRows(12_000);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, rows);
  const beforeIds = new Set(store.selectTradeIds(datasetId));
  const beforeCount = store.selectCount(datasetId);
  const beforeQty = store.selectQuantityTotal(datasetId);

  const chart = createIncrementalTradeLineSeries({ title: "Trades", integrationId: "kalshiLive" });
  chart.rebuildFromRows(store.getRows(datasetId));
  const plotted = chart.getSeries()[0]?.trades || [];
  assert.ok(plotted.length <= PLOTTED_TRADE_CAP);
  assert.equal(plotted[0].trade_id, rows[0].trade_id);
  assert.equal(plotted[plotted.length - 1].trade_id, rows[rows.length - 1].trade_id);
  // Oldest third of the tape still contributes at least one plotted point.
  const oldestThirdCutoff = rows[Math.floor(rows.length * 0.66)].created_time;
  const hasOlder = plotted.some((row) => Number(row.created_time) <= oldestThirdCutoff);
  assert.equal(hasOlder, true);

  // Chart ops must not mutate store source of truth.
  chart.applyDelta({
    revision: store.getRevision(datasetId) + 1,
    changed: true,
    reordered: false,
    deltaRows: [trade("new-head", rows[0].created_time + 50_000, 3, 0.6)],
  });
  assert.equal(store.selectCount(datasetId), beforeCount);
  assert.equal(store.selectQuantityTotal(datasetId), beforeQty);
  assert.equal(store.selectTradeIds(datasetId).length, beforeIds.size);
  for (const id of store.selectTradeIds(datasetId)) assert.ok(beforeIds.has(id));
});

test("minute bucket uses full tape before render cap", () => {
  const rows = seedRows(11_000);
  const chart = createIncrementalTradeLineSeries({ title: "Trades", integrationId: "kalshiLive" });
  const bucketMs = 60 * 1000;
  chart.rebuildBucketed(rows, (side) => {
    const buckets = new Map();
    for (const row of side) {
      const t = Number(row.created_time);
      const key = Math.floor(t / bucketMs) * bucketMs;
      buckets.set(key, { ...row, created_time: key });
    }
    return [...buckets.values()].sort((a, b) => a.created_time - b.created_time);
  });
  const plotted = chart.getSeries()[0]?.trades || [];
  assert.ok(plotted.length <= PLOTTED_TRADE_CAP);
  assert.ok(plotted.length > 1);
  const times = plotted.map((row) => Number(row.created_time));
  const rawMin = Math.min(...rows.map((r) => r.created_time));
  const rawMax = Math.max(...rows.map((r) => r.created_time));
  const bucketMin = Math.floor(rawMin / bucketMs) * bucketMs;
  const bucketMax = Math.floor(rawMax / bucketMs) * bucketMs;
  assert.equal(Math.min(...times), bucketMin);
  assert.equal(Math.max(...times), bucketMax);
});

console.log(JSON.stringify({ plottedCap: PLOTTED_TRADE_CAP, fixture: 12000 }));
