import assert from "node:assert/strict";
import {
  asPlaceSheetBlock,
  buildRealtimePlaceFeeds,
  realtimeCapablePlaceSheets,
  realtimePlaceFeedLabel,
} from "./realtimePlaceFeeds.js";

const trades = {
  id: "run-live-trades-KX",
  type: "sheet",
  title: "Trades · Giants win",
  integrationId: "kalshiLive",
  table: "trades",
  pull: { table: "trades", ticker: "KXNFLGAME" },
};

/** Stamp/stage sheets often omit `type` until layoutRunSheets — dialog must still see them. */
const tradesNoType = {
  id: "run-live-trades-no-type",
  title: "Trades · Untyped",
  integrationId: "kalshiLive",
  table: "trades",
  pull: { table: "trades", ticker: "KXUNTTYPED" },
};

const polyTradesNoType = {
  id: "run-live-getTradesByMarket-poly",
  title: "Trades · Poly",
  integrationId: "polymarket",
  table: "getTradesByMarket",
  pull: { table: "getTradesByMarket", tokens: ["tok"] },
};

const summary = {
  id: "run-summary",
  type: "sheet",
  title: "Kalshi · Giants",
  integrationId: "kalshiLive",
  table: "market-summary",
  presentation: "market-card",
};

assert.equal(asPlaceSheetBlock(tradesNoType)?.type, "sheet");
assert.equal(asPlaceSheetBlock({ id: "c", type: "chart" }), null);

assert.deepEqual(
  realtimeCapablePlaceSheets([trades, summary, { id: "chart-1", type: "chart" }]).map((s) => s.id),
  ["run-live-trades-KX"],
);
assert.deepEqual(
  realtimeCapablePlaceSheets([tradesNoType, polyTradesNoType, summary]).map((s) => s.id),
  ["run-live-trades-no-type", "run-live-getTradesByMarket-poly"],
);
assert.equal(realtimePlaceFeedLabel(trades), "Trades · Giants win");
assert.equal(realtimePlaceFeedLabel(tradesNoType), "Trades · Untyped");

const feeds = buildRealtimePlaceFeeds([trades, summary, tradesNoType]);
assert.equal(feeds.length, 2);
assert.equal(feeds[0].id, "run-live-trades-KX");
assert.equal(feeds[0].wantLive, true);
assert.equal(feeds[1].id, "run-live-trades-no-type");
assert.equal(feeds[1].wantLive, true);

console.log("realtimePlaceFeeds.node.test.js: ok");
