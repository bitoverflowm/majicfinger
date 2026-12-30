/**
 * Reload crash: saved datasetId must register into the fresh store before subscribe.
 */
import assert from "node:assert/strict";
import {
  createLiveTradeDatasetStore,
  hydrateLiveTradeDatasetFromSaved,
} from "@/lib/realtime/liveTradeDatasetStore.js";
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

const SAVED = Array.from({ length: 20 }, (_, i) => ({
  trade_id: `saved-${i}`,
  created_time: 1_700_000_000_000 + i * 1000,
  count_fp: 1,
  yes_price_dollars: 0.5,
  no_price_dollars: 0.5,
  ticker: "KXRELOAD",
}));

test("bind without prior ensureDataset hydrates from sheet meta (no throw)", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload:sheet";
  assert.equal(store.getDataset(datasetId), null);
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "all",
    sheetMeta: {
      type: "sheet",
      datasetId,
      title: "Trades · KXRELOAD",
      integrationId: "kalshiLive",
      table: "trades",
      records: SAVED,
    },
    store,
  });
  assert.equal(binding.ready, true);
  assert.ok(binding.getEngine());
  assert.equal(store.selectCount(datasetId), SAVED.length);
  assert.equal(binding.getEngine().getSeriesLength(), SAVED.length);
  binding.unbind();
});

test("chart-only meta hydrates and binds", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload:chart-only";
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "minute",
    sheetMeta: {
      type: "chart",
      datasetId,
      title: "Trades · KXRELOAD",
      integrationId: "kalshiLive",
      table: "trades",
      records: SAVED,
    },
    store,
  });
  assert.equal(binding.ready, true);
  assert.ok(store.getDataset(datasetId));
  assert.equal(store.selectCount(datasetId), SAVED.length);
  binding.unbind();
});

test("hydrateLiveTradeDatasetFromSaved uses singleton store only", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload:hydrate";
  const a = hydrateLiveTradeDatasetFromSaved(store, datasetId, {
    type: "sheet",
    integrationId: "kalshiLive",
    table: "trades",
    title: "Trades · KXRELOAD",
    records: SAVED.slice(0, 5),
  });
  const b = hydrateLiveTradeDatasetFromSaved(store, datasetId, {
    type: "sheet",
    records: SAVED,
  });
  assert.ok(a);
  assert.equal(a, store.getDataset(datasetId));
  assert.equal(b, store.getDataset(datasetId));
  // Larger cache reconciles missing ids into the same dataset.
  assert.equal(store.selectCount(datasetId), SAVED.length);
});

test("reconcile larger cache does not overwrite newer live rows", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload:reconcile";
  const live = {
    trade_id: "shared-1",
    created_time: 1_700_000_099_000,
    count_fp: 9,
    yes_price_dollars: 0.62,
    ticker: "KXRELOAD",
  };
  const staleCache = {
    trade_id: "shared-1",
    created_time: 1_700_000_001_000,
    count_fp: 1,
    yes_price_dollars: 0.4,
    ticker: "KXRELOAD",
  };
  const olderOnly = {
    trade_id: "old-only",
    created_time: 1_700_000_000_500,
    count_fp: 2,
    yes_price_dollars: 0.41,
    ticker: "KXRELOAD",
  };
  store.ensureDataset(
    datasetId,
    { venue: "kalshi", ticker: "KXRELOAD", feedKind: "trades" },
    [live],
  );
  const result = store.reconcileMissingByTradeId(datasetId, [staleCache, olderOnly, live]);
  assert.equal(result.added, 1);
  assert.equal(result.skippedExisting, 2);
  assert.equal(store.selectCount(datasetId), 2);
  const kept = store.getRows(datasetId).find((r) => r.trade_id === "shared-1");
  assert.equal(Number(kept.count_fp), 9);
  assert.equal(Number(kept.yes_price_dollars), 0.62);
  assert.ok(store.hasTradeId(datasetId, "old-only"));
});

test("fresh runtime: subscribe without hydrate would throw; bind path does not", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload:crash";
  assert.throws(() => store.subscribe(datasetId, () => {}), /Unknown live trade dataset/);
  const binding = bindLiveTradeChartEngine({
    datasetId,
    sheetMeta: {
      type: "sheet",
      integrationId: "kalshiLive",
      table: "trades",
      title: "Trades · KXRELOAD",
      records: SAVED,
    },
    store,
  });
  assert.equal(binding.ready, true);
  binding.unbind();
});

test("saved rows without trade_id still plot after reload", () => {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:reload:missing-id";
  const records = [
    { created_time: 1798615471519, yes_price_dollars: 0.71, no_price_dollars: 0.29, count_fp: 303.69, taker_outcome_side: "yes", ticker: "KXPRESPARTY-2028-D" },
    { created_time: 1798615472519, yes_price_dollars: 0.72, no_price_dollars: 0.28, count_fp: 10, taker_outcome_side: "no", ticker: "KXPRESPARTY-2028-D" },
  ];
  const sheetMeta = {
    type: "sheet",
    datasetId,
    title: "Trades · KXPRESPARTY-2028-D",
    integrationId: "kalshiLive",
    table: "trades",
    records,
  };
  // Empty Place-time seed: dataset exists, but the hidden trade_id column dropped every row.
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXPRESPARTY-2028-D", feedKind: "trades" }, []);
  assert.equal(store.selectCount(datasetId), 0);
  const binding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "all",
    sheetMeta,
    store,
  });
  assert.equal(binding.ready, true);
  assert.equal(store.selectCount(datasetId), records.length);
  assert.equal(store.selectAuthoritativeCount(datasetId), 0);
  assert.equal(store.selectQuantityTotal(datasetId), 0);
  assert.equal(binding.getEngine().getSeriesLength(), records.length);
  binding.unbind();
});

console.log("PASS liveTradeChartBinding.reload");
