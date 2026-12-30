import assert from "node:assert/strict";
import {
  appendLiveCells,
  appendLiveRecords,
  cellsFromRecords,
  liveRecordsFromRows,
  mergeTradeRecordsById,
  prependLiveTradeRecords,
  patchPriceCells,
  patchPriceRecords,
  priceSymbolsForSheet,
  realtimeAssets,
  realtimeSheetForBlock,
  realtimeTargetForBlock,
  sheetMarketTicker,
  tailCells,
} from "@/lib/realtime/sheetRealtime.js";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

test("chainlink and kalshi live sheets qualify, historical trades do not", () => {
  assert.equal(realtimeTargetForBlock({ type: "sheet", integrationId: "chainlink", table: "prices" })?.endpoint, "prices");
  assert.equal(realtimeTargetForBlock({ type: "sheet", integrationId: "chainlink", table: "twap_60" })?.topic, "crypto_prices_twap_sixty");
  assert.deepEqual(
    priceSymbolsForSheet(
      { columns: [{ id: "symbol" }], records: [{ symbol: "DOGE/USD" }, { symbol: "BTC/USD" }] },
      realtimeTargetForBlock({ type: "sheet", integrationId: "chainlink", table: "twap_60" }),
    ),
    ["doge/usd", "btc/usd"],
  );
  assert.equal(realtimeTargetForBlock({ type: "sheet", integrationId: "kalshiLive", table: "trades" })?.livePath, "api_poll");
  assert.equal(
    realtimeTargetForBlock({ type: "sheet", provenance: { lake: "kalshi", table: "trades", integrationId: "kalshiHistorical" } }),
    null,
  );
  assert.equal(realtimeTargetForBlock({ type: "sheet", integrationId: "kalshiLive", table: "markets" }), null);
});

test("a chart qualifies through its source sheet", () => {
  const sheet = { id: "sheet-1", type: "sheet", integrationId: "binance", table: "prices", title: "Prices" };
  const chart = { id: "chart-1", type: "chart", sourceSheetId: "sheet-1" };
  const match = realtimeSheetForBlock(chart, [sheet, chart]);
  assert.equal(match?.sheet.id, "sheet-1");
  assert.equal(match?.def.integration, "binance");
});

test("the realtime list includes a running sheet and its chart", () => {
  const blocks = [
    { id: "sheet-1", type: "sheet", integrationId: "chainlink", table: "prices", title: "Chainlink" },
    { id: "chart-1", type: "chart", sourceSheetId: "sheet-1", title: "Chainlink chart" },
    { id: "sheet-2", type: "sheet", integrationId: "chainlink", table: "prices", title: "Idle" },
  ];
  const assets = realtimeAssets(blocks, { ":sheet-1": { running: true } });
  assert.deepEqual(
    assets.map((asset) => asset.id),
    ["sheet-1", "chart-1"],
  );
});

test("ticker comes from the pull, then the title", () => {
  assert.equal(sheetMarketTicker({ pull: { ticker: "KX-1" }, title: "Trades · OTHER" }), "KX-1");
  assert.equal(sheetMarketTicker({ title: "Trades · KXBTC-25" }), "KXBTC-25");
});

test("price ticks update the matching symbol and charts can follow the tail", () => {
  const columns = [
    { id: "symbol", title: "Symbol" },
    { id: "price", title: "Price" },
  ];
  const block = {
    columns,
    cells: { "0,0": "BTC/USD", "1,0": "1" },
  };
  assert.deepEqual(priceSymbolsForSheet(block, { symbols: ["btc/usd", "eth/usd"] }), ["btc/usd"]);
  const next = patchPriceCells(columns, block.cells, { symbol: "btc/usd", price: 64000, at: Date.now() });
  assert.equal(next["1,0"], "64,000");
  const tailed = tailCells({ "0,0": "a", "0,1": "b", "0,2": "c" }, 2);
  assert.deepEqual(tailed, { "0,0": "b", "0,1": "c" });
});

test("live ticks append without dropping the rows already on the sheet", () => {
  const existing = { "0,0": "old", "0,1": "older" };
  const next = appendLiveCells(existing, { "0,0": "tick" }, 1, 1);
  assert.equal(next["0,0"], "old");
  assert.equal(next["0,1"], "older");
  assert.equal(next["0,2"], "tick");
  const capped = appendLiveCells(next, { "0,0": "newer" }, 1, 1);
  assert.equal(capped["0,0"], "old");
  assert.equal(capped["0,1"], "older");
  assert.equal(capped["0,2"], undefined);
  assert.equal(capped["0,3"], "newer");
});

test("polled rows land on columns by id", () => {
  const cells = cellsFromRecords(
    [
      { id: "ticker", title: "Ticker" },
      { id: "yes_price_dollars", title: "Yes price dollars", type: "number" },
    ],
    [{ ticker: "KX-1", yes_price_dollars: 0.56 }],
  );
  assert.equal(cells["0,0"], "KX-1");
  assert.equal(cells["1,0"], "0.56");
  const records = liveRecordsFromRows(
    [
      { id: "ticker", title: "Ticker" },
      { id: "yes_price_dollars", title: "Yes price dollars", type: "number" },
    ],
    [{ ticker: "KX-1", yes_price_dollars: 0.56 }],
  );
  assert.equal(records[0].yes_price_dollars, 0.56);
  const keptId = liveRecordsFromRows(
    [{ id: "yes_price_dollars", title: "Yes price dollars", type: "number" }],
    [{ yes_price_dollars: 0.56, trade_id: "trade-9" }],
  );
  assert.equal(keptId[0].trade_id, "trade-9");
  const priced = patchPriceRecords(
    [{ id: "symbol" }, { id: "price", type: "number" }],
    [{ symbol: "btc/usd", price: 1 }],
    { symbol: "btc/usd", price: 64000, at: 10 },
  );
  assert.equal(priced[0].price, 64000);
  const tailed = appendLiveRecords([{ id: "kept" }], [{ id: "new" }], 1, 0);
  assert.equal(tailed[0].id, "kept");
  assert.equal(tailed[1].id, "new");
});

test("trade polls merge by trade_id instead of replacing history", () => {
  const existing = [
    { trade_id: "a", created_time: 1_000, yes_price_dollars: 0.4 },
    { trade_id: "b", created_time: 2_000, yes_price_dollars: 0.41 },
    { trade_id: "c", created_time: 3_000, yes_price_dollars: 0.42 },
  ];
  const polled = [
    { trade_id: "c", created_time: 3_000, yes_price_dollars: 0.42 },
    { trade_id: "d", created_time: 4_000, yes_price_dollars: 0.43 },
  ];
  const merged = mergeTradeRecordsById(existing, polled);
  // Newest first so live rows land at the top (highlight + Place tape).
  assert.deepEqual(
    merged.map((row) => row.trade_id),
    ["d", "c", "b", "a"],
  );
  assert.equal(merged[0].yes_price_dollars, 0.43);
  // A fresh poll window alone must not drop the older sheet history.
  assert.equal(mergeTradeRecordsById(existing, polled).length, 4);
});

test("polymarket WS trades prepend without truncating lifetime history", () => {
  const history = Array.from({ length: 200 }, (_, i) => ({
    trade_id: `h${i}`,
    created_time: 1_000_000 - i,
    price: 0.4,
  }));
  const live = [{ trade_id: "live-1", created_time: 1_000_100, price: 0.41 }];
  const next = prependLiveTradeRecords(history, live);
  assert.equal(next[0].trade_id, "live-1");
  assert.equal(next.length, 201);
  assert.equal(next[1].trade_id, "h0");
  assert.equal(next[200].trade_id, "h199");
  // Duplicate live id is ignored.
  assert.equal(prependLiveTradeRecords(next, live).length, 201);
});
