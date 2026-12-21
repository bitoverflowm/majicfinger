import assert from "node:assert/strict";
import { resolveLiveSheetRecords } from "@/lib/realtime/liveSheetPersist.js";
import { SAVED_SHEET_ROWS, savedBlocksByPage } from "@/components/dashboardComposer/sheetRecordCache.js";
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

test("stop snapshot is not pre-sliced — full history kept for browser cache", () => {
  const existing = seed(50);
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:persist-stop";
  const full = seed(12_500);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KX", feedKind: "trades" }, full);
  const snapshot = store.getRows(datasetId);
  assert.equal(snapshot.length, 12_500);
  const resolved = resolveLiveSheetRecords({
    existingRecords: existing,
    incomingRecords: snapshot,
    datasetId,
    persistHistory: true,
  });
  assert.equal(resolved.wroteHistory, true);
  assert.equal(resolved.records.length, 12_500);
  // Server save path still caps via savedBlocksByPage / SAVED_SHEET_ROWS.
  const saved = savedBlocksByPage({
    tab: [{ id: "s1", type: "sheet", records: resolved.records, columns: [{ id: "trade_id" }] }],
  });
  const serverRows = saved.blocksByPage.tab[0].records.length;
  assert.ok(serverRows <= SAVED_SHEET_ROWS);
  assert.ok(serverRows < 12_500);
  // Trimmed list still points at the full block for IndexedDB rememberSheetRecords.
  assert.equal(saved.trimmed[0].block.records.length, 12_500);
});

test("reload-while-live: ordinary save must not shrink >120 history", () => {
  const history = seed(180);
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
  const afterStop = resolveLiveSheetRecords({
    existingRecords: blockRecords,
    incomingRecords: seed(220),
    datasetId: "ds:reload-live",
    persistHistory: true,
  });
  assert.equal(afterStop.records.length, 220);
});

console.log(
  JSON.stringify({
    savedSheetRowsCap: SAVED_SHEET_ROWS,
    proof: "stop keeps full snapshot for browser cache; server caps unchanged",
  }),
);
