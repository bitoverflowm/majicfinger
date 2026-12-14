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
  assert.equal(store.selectCount(datasetId), 5);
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

console.log("PASS liveTradeChartBinding.reload");
