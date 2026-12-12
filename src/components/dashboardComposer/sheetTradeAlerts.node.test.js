import assert from "node:assert/strict";
import {
  TRADE_ALERTS_ROLE,
  collectFreshSheetTrades,
  createTradeAlertsSheetFields,
  findTradeAlertsSheet,
  formatSheetTradeAlertLine,
  isSheetTradeAlertSource,
  isTradeAlertsSheet,
  mergeTradeAlertRecords,
  seedSheetTradeAlertKeys,
  sheetTradeAlertKey,
  sheetTradeAlertVenue,
  tradeToAlertRecord,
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
      created_time: 1_700_000_000_000,
    }),
    /^soft:/,
  );
  // Polymarket WS last_trade_price (no hash) keys by asset + ms like live tape dedupe.
  assert.equal(
    sheetTradeAlertKey({
      asset_id: "tok1",
      side: "BUY",
      price: 0.63,
      size: 12,
      timestamp: "1700000000",
    }),
    "soft:1700000000000|0.63|12|tok1|BUY",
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

test("sheetTradeAlertVenue maps integration ids to VenueTag venues", () => {
  assert.equal(sheetTradeAlertVenue("polymarket"), "polymarket");
  assert.equal(sheetTradeAlertVenue("kalshiLive"), "kalshi");
  assert.equal(sheetTradeAlertVenue("kalshi-live"), "kalshi");
  assert.equal(sheetTradeAlertVenue(""), "");
});

test("formatSheetTradeAlertLine is venue tag + BUY/SELL + YES/NO + cents + count", () => {
  const bought = formatSheetTradeAlertLine(
    {
      taker_book_side: "bid",
      taker_outcome_side: "yes",
      count_fp: 12,
      yes_price_dollars: 0.61,
      ticker: "KXSEASF",
    },
    "kalshiLive",
  );
  assert.equal(bought.venue, "kalshi");
  assert.equal(bought.side, "BUY");
  assert.equal(bought.outcome, "YES");
  assert.equal(bought.price, "61¢");
  assert.equal(bought.count, "12");
  assert.equal(bought.line, "BUY YES 61¢ 12");
  assert.equal(bought.market, "KXSEASF");

  const sold = formatSheetTradeAlertLine(
    {
      taker_book_side: "ask",
      taker_outcome_side: "no",
      count_fp: 3,
      no_price_dollars: 0.22,
      ticker: "KXSEASF",
    },
    "kalshiLive",
  );
  assert.equal(sold.side, "SELL");
  assert.equal(sold.line, "SELL NO 22¢ 3");

  const poly = formatSheetTradeAlertLine(
    {
      side: "BUY",
      outcome: "Yes",
      size: 12,
      price: 0.63,
    },
    "polymarket",
  );
  assert.equal(poly.venue, "polymarket");
  assert.equal(poly.line, "BUY YES 63¢ 12");
});

test("trade alerts sheet scaffold is a wide rich-table panel", () => {
  const fields = createTradeAlertsSheetFields();
  assert.equal(fields.type, "sheet");
  assert.equal(fields.role, TRADE_ALERTS_ROLE);
  assert.equal(isTradeAlertsSheet(fields), true);
  assert.equal(isTradeAlertsSheet({ type: "sheet", role: "calculation" }), false);
  assert.ok(fields.columns.some((column) => column.id === "side"));
  assert.deepEqual(fields.records, []);
  assert.equal(fields.alertsNewCount, 0);
  assert.equal(
    findTradeAlertsSheet([
      { id: "a", type: "sheet", title: "Trades" },
      { id: "b", ...fields },
    ])?.id,
    "b",
  );
});

test("polymarket WS fill with synthetic hash maps to alert record", () => {
  const trade = {
    asset_id: "tok-yes",
    token_id: "tok-yes",
    side: "BUY",
    outcome: "Yes",
    price: 0.55,
    size: 8,
    timestamp: "1700000000",
    observed_at: "2023-11-14T22:13:20.000Z",
    transaction_hash: "ws:tok-yes:1700000000000:0.55:8:BUY",
  };
  assert.equal(sheetTradeAlertKey(trade), "tx:ws:tok-yes:1700000000000:0.55:8:buy|tok-yes|BUY");
  const row = tradeToAlertRecord(trade, {
    venueHint: "polymarket",
    sourceTitle: "Polymarket · Trades",
    sourceSheetId: "poly-1",
  });
  assert.ok(row);
  assert.equal(row.venue, "Polymarket");
  assert.equal(row.side, "BUY");
  assert.equal(row.outcome, "YES");
  assert.equal(row.price, "55¢");
  assert.equal(row.count, "8");
});

test("tradeToAlertRecord + mergeTradeAlertRecords prepend and bump new count", () => {
  const trade = {
    trade_id: "t9",
    taker_book_side: "bid",
    taker_outcome_side: "yes",
    count_fp: 4,
    yes_price_dollars: 0.5,
    ticker: "KXTEST",
    created_time: Date.parse("2026-12-12T10:00:00Z"),
  };
  const row = tradeToAlertRecord(trade, {
    venueHint: "kalshiLive",
    sourceTitle: "Kalshi · Trades",
    sourceSheetId: "sheet-1",
    at: Date.parse("2026-12-12T10:00:01Z"),
  });
  assert.ok(row);
  assert.equal(row.id, "trade:t9");
  assert.equal(row.side, "BUY");
  assert.equal(row.outcome, "YES");
  assert.equal(row.price, "50¢");
  assert.equal(row.count, "4");
  assert.equal(row.venue, "Kalshi");
  assert.equal(row.market, "KXTEST");
  assert.equal(row.source, "Kalshi · Trades");

  const first = mergeTradeAlertRecords([], [row], 0);
  assert.equal(first.added, 1);
  assert.equal(first.alertsNewCount, 1);
  assert.equal(first.records[0].id, "trade:t9");

  const secondTrade = tradeToAlertRecord(
    { ...trade, trade_id: "t10", count_fp: 2 },
    { venueHint: "kalshiLive", sourceTitle: "Kalshi · Trades" },
  );
  const second = mergeTradeAlertRecords(first.records, [secondTrade], first.alertsNewCount);
  assert.equal(second.added, 1);
  assert.equal(second.alertsNewCount, 2);
  assert.equal(second.records[0].id, "trade:t10");
  assert.equal(second.records[1].id, "trade:t9");

  const dup = mergeTradeAlertRecords(second.records, [row], second.alertsNewCount);
  assert.equal(dup.added, 0);
  assert.equal(dup.alertsNewCount, 2);
  assert.equal(dup.records.length, 2);
});
