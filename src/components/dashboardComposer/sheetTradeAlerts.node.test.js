import assert from "node:assert/strict";
import {
  collectFreshSheetTrades,
  formatSheetTradeAlertLine,
  isSheetTradeAlertSource,
  seedSheetTradeAlertKeys,
  sheetTradeAlertKey,
} from "./sheetTradeAlertsLogic.js";
import { realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime.js";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

test("kalshi live trades sheets are alert sources; price feeds are not", () => {
  const trades = { type: "sheet", integrationId: "kalshiLive", table: "trades" };
  assert.equal(realtimeTargetForBlock(trades)?.endpoint, "trades");
  assert.equal(isSheetTradeAlertSource(trades), true);
  assert.equal(isSheetTradeAlertSource(trades, realtimeTargetForBlock(trades)), true);
  assert.equal(
    isSheetTradeAlertSource({ type: "sheet", integrationId: "kalshiLive", table: "orderbook" }),
    false,
  );
  assert.equal(
    isSheetTradeAlertSource({ type: "sheet", integrationId: "chainlink", table: "prices" }),
    false,
  );
  assert.equal(
    isSheetTradeAlertSource({
      type: "sheet",
      provenance: { lake: "kalshi", table: "trades", integrationId: "kalshiHistorical" },
    }),
    false,
  );
});

test("polymarket getTradesByMarket / last_trade_price sheets are alert sources", () => {
  const polyTrades = { type: "sheet", integrationId: "polymarket", table: "getTradesByMarket" };
  assert.equal(realtimeTargetForBlock(polyTrades)?.endpoint, "last_trade_price");
  assert.equal(isSheetTradeAlertSource(polyTrades), true);
  assert.equal(
    isSheetTradeAlertSource({ type: "sheet", integrationId: "polymarket", table: "last_trade_price" }),
    true,
  );
  assert.equal(
    isSheetTradeAlertSource({ type: "sheet", integrationId: "polymarket", table: "getOrderbooks" }),
    false,
  );
});
test("sheetTradeAlertKey prefers trade_id and falls back to a composite", () => {
  assert.equal(sheetTradeAlertKey({ trade_id: "abc" }), "trade:abc");
  assert.equal(
    sheetTradeAlertKey({ transaction_hash: "0xAb", token_id: "1", side: "BUY" }),
    "tx:0xab|1|BUY",
  );
  assert.match(
    sheetTradeAlertKey({
      ticker: "KXSEA",
      taker_outcome_side: "yes",
      count_fp: 10,
      yes_price_dollars: 0.42,
      created_time: 1,
    }),
    /^row:/,
  );
  assert.equal(sheetTradeAlertKey({}), "");
});

test("first snapshot seeds without reporting fresh; later ids alert once", () => {
  const first = [
    { trade_id: "t1", count_fp: 1, taker_outcome_side: "yes", yes_price_dollars: 0.4, ticker: "A" },
    { trade_id: "t2", count_fp: 2, taker_outcome_side: "no", no_price_dollars: 0.6, ticker: "A" },
  ];
  const seen = seedSheetTradeAlertKeys(first);
  assert.equal(seen.size, 2);
  assert.deepEqual(collectFreshSheetTrades(seen, first), []);

  const next = [
    ...first,
    { trade_id: "t3", count_fp: 5, taker_book_side: "bid", taker_outcome_side: "yes", yes_price_dollars: 0.55, ticker: "A" },
  ];
  const fresh = collectFreshSheetTrades(seen, next);
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].trade_id, "t3");
  assert.deepEqual(collectFreshSheetTrades(seen, next), []);
});

test("formatSheetTradeAlertLine maps Kalshi fields into skim copy", () => {
  const bought = formatSheetTradeAlertLine({
    taker_book_side: "bid",
    taker_outcome_side: "yes",
    count_fp: 12,
    yes_price_dollars: 0.61,
    ticker: "KXSEASF",
  });
  assert.equal(bought.verb, "Bought");
  assert.match(bought.detail, /12/);
  assert.match(bought.detail, /YES/);
  assert.match(bought.detail, /61¢/);
  assert.equal(bought.market, "KXSEASF");

  const sold = formatSheetTradeAlertLine({
    taker_book_side: "ask",
    taker_outcome_side: "no",
    count_fp: 3,
    no_price_dollars: 0.22,
    ticker: "KXSEASF",
  });
  assert.equal(sold.verb, "Sold");
  assert.match(sold.detail, /NO/);
  assert.match(sold.detail, /22¢/);
});
