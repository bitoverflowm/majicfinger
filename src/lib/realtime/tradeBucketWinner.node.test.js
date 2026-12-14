/**
 * Bucket winner: latest by original timestamp (+ stable trade_id tie-break).
 * Example: same minute has 55¢ then 62¢ — chart must show 62¢ for
 * multi-trade poll, separate polls, and fresh mount.
 */
import assert from "node:assert/strict";
import { createLiveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore.js";
import { bindLiveTradeChartEngine } from "@/lib/realtime/liveTradeChartBinding.js";
import {
  bucketTradesLatestOriginal,
  compareBucketWinners,
  originalTradeTimeMs,
  toBucketPlotPoint,
} from "@/lib/realtime/tradeBucketWinner.js";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

const MINUTE_MS = 60_000;
/** Same UTC minute bucket (aligned to minute floor). */
const BUCKET_START = 1_700_000_040_000;

function trade(id, offsetMs, price) {
  return {
    trade_id: id,
    created_time: BUCKET_START + offsetMs,
    count_fp: 1,
    yes_price_dollars: price,
    no_price_dollars: 1 - price,
    ticker: "KX62",
  };
}

/** User example: 55¢ earlier in the minute, 62¢ later — 62¢ must win. */
const EARLY_55 = trade("t-early-55", 10_000, 0.55);
const LATE_62 = trade("t-late-62", 40_000, 0.62);

function yesPriceCentsFromSeries(engine) {
  const series = engine.getSeries() || [];
  const yes = series.find((s) => s.key === "yes") || series[0];
  const point = (yes?.trades || []).find(
    (row) => Number(row.bucket_time ?? row.created_time) === BUCKET_START,
  );
  assert.ok(point, "expected a plotted point for the example minute");
  const dollars = Number(point.yes_price_dollars);
  assert.ok(Number.isFinite(dollars), "yes_price_dollars");
  return Math.round(dollars * 100);
}

function assertOriginalSeparateFromBucket(point) {
  assert.equal(Number(point.created_time), BUCKET_START);
  assert.equal(Number(point.bucket_time), BUCKET_START);
  assert.notEqual(Number(point.original_created_time), BUCKET_START);
  assert.ok(Number(point.original_created_time) > BUCKET_START);
}

test("unit: latest original ts wins; original ts kept off bucket ts", () => {
  // Newest-first order that previously last-wrote the older 55¢ into the bucket.
  const bucketed = bucketTradesLatestOriginal([LATE_62, EARLY_55], MINUTE_MS);
  assert.equal(bucketed.length, 1);
  assert.equal(Math.round(Number(bucketed[0].yes_price_dollars) * 100), 62);
  assertOriginalSeparateFromBucket(bucketed[0]);
  assert.equal(originalTradeTimeMs(bucketed[0]), LATE_62.created_time);

  const flipped = bucketTradesLatestOriginal([EARLY_55, LATE_62], MINUTE_MS);
  assert.equal(Math.round(Number(flipped[0].yes_price_dollars) * 100), 62);
});

test("unit: stable trade_id tie-breaker when original ts equal", () => {
  const a = trade("aaa", 20_000, 0.4);
  const b = trade("zzz", 20_000, 0.62);
  assert.ok(compareBucketWinners(b, a) > 0);
  const point = toBucketPlotPoint(b, MINUTE_MS);
  const other = toBucketPlotPoint(a, MINUTE_MS);
  const winner = compareBucketWinners(point, other) > 0 ? point : other;
  assert.equal(Math.round(Number(winner.yes_price_dollars) * 100), 62);
});

test("example 62¢: multi-trade poll (newest-first batch)", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:bucket:62:multi";
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX62", feedKind: "trades" }, []);
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "minute",
    sheetMeta: { title: "Trades · KX62", integrationId: "kalshiLive" },
    store,
  });
  // One poll delivers both — store prepends newest-first.
  store.applyBatch(datasetId, [LATE_62, EARLY_55]);
  const cents = yesPriceCentsFromSeries(binding.getEngine());
  assert.equal(cents, 62);
  const point = binding.getEngine().getSeries()[0].trades.find(
    (r) => Number(r.bucket_time ?? r.created_time) === BUCKET_START,
  );
  assertOriginalSeparateFromBucket(point);
  binding.unbind();
});

test("example 62¢: separate polls (55 then 62, and 62 then late 55)", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:bucket:62:sep";
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX62", feedKind: "trades" }, []);
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "minute",
    sheetMeta: { title: "Trades · KX62", integrationId: "kalshiLive" },
    store,
  });
  store.applyBatch(datasetId, [EARLY_55]);
  assert.equal(yesPriceCentsFromSeries(binding.getEngine()), 55);
  store.applyBatch(datasetId, [LATE_62]);
  assert.equal(yesPriceCentsFromSeries(binding.getEngine()), 62);

  // Correction: older print arrives after newer — must not displace 62¢.
  store.applyBatch(datasetId, [{ ...EARLY_55, trade_id: "t-late-arrive-55", count_fp: 9 }]);
  assert.equal(yesPriceCentsFromSeries(binding.getEngine()), 62);
  binding.unbind();
});

test("example 62¢: fresh mount rebuild matches live", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:bucket:62:mount";
  // Seed as tape would look after both trades (newest-first).
  store.ensureDataset(
    datasetId,
    { venue: "kalshi", ticker: "KX62", feedKind: "trades" },
    [LATE_62, EARLY_55],
  );
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "minute",
    sheetMeta: { title: "Trades · KX62", integrationId: "kalshiLive" },
    store,
  });
  assert.equal(yesPriceCentsFromSeries(binding.getEngine()), 62);
  const point = binding.getEngine().getSeries()[0].trades.find(
    (r) => Number(r.bucket_time ?? r.created_time) === BUCKET_START,
  );
  assertOriginalSeparateFromBucket(point);
  binding.unbind();
});

console.log("PASS tradeBucketWinner 62¢ example");
