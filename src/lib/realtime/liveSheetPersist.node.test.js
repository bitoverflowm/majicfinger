import assert from "node:assert/strict";
import { resolveLiveSheetRecords } from "@/lib/realtime/liveSheetPersist.js";
import { SAVED_SHEET_ROWS } from "@/components/dashboardComposer/sheetRecordCache.js";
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

function trade(id, timeMs, qty = 1) {
  return {
    trade_id: id,
    created_time: timeMs,
    count_fp: qty,
    yes_price_dollars: 0.5,
    ticker: "KXTEST-1",
  };
}

function seed(n) {
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push(trade(`t${i}`, 1_700_000_000_000 + i * 1000, 1 + (i % 5)));
  }
  return rows.reverse();
}

test("live tick keeps existing records (preview stays out of persistence)", () => {
  const existing = seed(150);
  const liveTape = seed(200);
  const resolved = resolveLiveSheetRecords({
    existingRecords: existing,
    incomingRecords: liveTape,
    datasetId: "ds:u:kalshi:trades:KX:limit=80",
    persistHistory: false,
  });
  assert.equal(resolved.keptExisting, true);
  assert.equal(resolved.wroteHistory, false);
  assert.equal(resolved.records, undefined);
});

test("stop/hydrate writes fresh history capped by SAVED_SHEET_ROWS", () => {
  const existing = seed(50); // prior live preview clobber victim
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:persist-stop";
  const full = seed(250);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, full);
  const snapshot = store.getRows(datasetId);
  const resolved = resolveLiveSheetRecords({
    existingRecords: existing,
    incomingRecords: snapshot,
    datasetId,
    persistHistory: true,
    maxHistory: SAVED_SHEET_ROWS,
  });
  assert.equal(resolved.wroteHistory, true);
  assert.ok(resolved.records.length > 120);
  assert.ok(resolved.records.length <= SAVED_SHEET_ROWS);
  assert.equal(resolved.records.length, Math.min(250, SAVED_SHEET_ROWS));
  // Reloaded IDs/qty match the store snapshot (before any backfill).
  assert.deepEqual(
    selectTradeIds(resolved.records).slice(0, 20),
    selectTradeIds(snapshot).slice(0, 20),
  );
  assert.equal(selectTradeQuantityTotal(resolved.records), selectTradeQuantityTotal(snapshot.slice(0, resolved.records.length)));
});

test("reload-while-live: ordinary save must not shrink >120 history to 50", () => {
  const history = seed(180);
  // Simulate several live ticks that previously wrote 50-row previews.
  let blockRecords = history;
  for (let i = 0; i < 5; i += 1) {
    const live = seed(180 + i * 10);
    const resolved = resolveLiveSheetRecords({
      existingRecords: blockRecords,
      incomingRecords: live,
      datasetId: "ds:reload-live",
      persistHistory: false,
    });
    if (resolved.records !== undefined) blockRecords = resolved.records;
  }
  assert.equal(blockRecords.length, 180);
  // Then Stop → save with fresh snapshot.
  const afterStop = resolveLiveSheetRecords({
    existingRecords: blockRecords,
    incomingRecords: seed(220),
    datasetId: "ds:reload-live",
    persistHistory: true,
  });
  assert.equal(afterStop.records.length, 220);
  assert.ok(afterStop.records.length > 120);
});

console.log(
  JSON.stringify({
    savedSheetRowsCap: SAVED_SHEET_ROWS,
    proof: "live ticks keep existing; stop writes fresh capped history",
  }),
);
