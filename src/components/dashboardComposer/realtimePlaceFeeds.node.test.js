import assert from "node:assert/strict";
import {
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

const summary = {
  id: "run-summary",
  type: "sheet",
  title: "Kalshi · Giants",
  integrationId: "kalshiLive",
  table: "market-summary",
  presentation: "market-card",
};

assert.deepEqual(
  realtimeCapablePlaceSheets([trades, summary, { id: "chart-1", type: "chart" }]).map((s) => s.id),
  ["run-live-trades-KX"],
);
assert.equal(realtimePlaceFeedLabel(trades), "Trades · Giants win");

const feeds = buildRealtimePlaceFeeds([trades, summary]);
assert.equal(feeds.length, 1);
assert.equal(feeds[0].id, "run-live-trades-KX");
assert.equal(feeds[0].wantLive, true);

console.log("realtimePlaceFeeds.node.test.js: ok");
