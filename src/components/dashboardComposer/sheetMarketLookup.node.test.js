import assert from "node:assert/strict";

import {
  isGenericMarketsSheetTitle,
  liveMarketsSheetTitle,
  liveMarketsTitleFromRows,
  marketMetaComplete,
  marketMetaPatch,
  sheetMarketSubject,
} from "./sheetMarketLookup.js";
import { sheetMarketCaption } from "../../lib/markets/marketLife.js";

const orderbook = {
  id: "run-live-getOrderbooks-will-wti-reach-150-in-october-2026",
  integrationId: "polymarket",
  table: "getOrderbooks",
  title: "Orderbook(s) · Will WTI Crude Oil (WTI) hit (HIGH) $150 in October?",
  columns: [{ id: "market_title" }, { id: "outcome" }],
  cells: { "0,0": "Will WTI Crude Oil (WTI) hit (HIGH) $150 in October?", "1,0": "Yes", "1,1": "No" },
};

const holders = sheetMarketSubject(orderbook);
assert.equal(holders.family, "polymarket");
assert.equal(holders.kind, "market");
assert.equal(holders.slug, "will-wti-reach-150-in-october-2026");

const historical = sheetMarketSubject({
  table: "trades",
  title: "Trades · will-polymarket-us-go-live-in-2025",
  pull: { ticker: "0x77b4a1d4cd398a86c18b6bb9b5218917dc9f04b01a3cd4bae1c71ea345f15fa8" },
});
assert.equal(historical.family, "polymarket");
assert.equal(historical.kind, "market");
assert.equal(historical.slug, "will-polymarket-us-go-live-in-2025");
assert.equal(historical.conditionId.startsWith("0x77b4"), true);

const kalshiTrade = sheetMarketSubject({
  integrationId: "kalshiLive",
  table: "orderbook",
  title: "Order book · KXCS2GAME-26OCT041200ASTNEMI-AST",
  pull: null,
});
assert.equal(kalshiTrade.kind, "market");
assert.equal(kalshiTrade.ticker, "KXCS2GAME-26OCT041200ASTNEMI-AST");

const series = sheetMarketSubject({
  id: "run-fanout-markets-KXG7LEADEROUT",
  integrationId: "kalshiLive",
  table: "markets",
  title: "Markets · KXG7LEADEROUT",
  columns: [{ id: "ticker" }, { id: "yes_sub_title" }],
  cells: { "0,0": "KXG7LEADEROUT-26JUL20-DJT", "0,1": "KXG7LEADEROUT-26JUL20-STAK", "1,0": "Trump", "1,1": "Starmer" },
});
assert.equal(series.kind, "series");
assert.equal(series.seriesTicker, "KXG7LEADEROUT");
const seriesCaption = sheetMarketCaption({
  title: "Markets · KXG7LEADEROUT",
  columns: series.columns,
  cells: series.cells,
});
assert.equal(seriesCaption.includes("Trump"), false);
assert.equal(seriesCaption.includes("KXG7LEADEROUT"), true);

const catalog = sheetMarketSubject({
  integrationId: "kalshiLive",
  table: "markets",
  title: "Markets",
  columns: [{ id: "ticker" }],
  cells: { "0,0": "KXAAA-1", "0,1": "KXBBB-2" },
});
assert.equal(catalog.kind, "");

assert.equal(marketMetaComplete({ pull: { marketTitle: "G7", seriesTicker: "KXG7LEADEROUT" } }), true);
assert.equal(marketMetaComplete({ pull: { ticker: "KXAAA-1" } }), false);

assert.equal(isGenericMarketsSheetTitle("Find markets"), true);
assert.equal(isGenericMarketsSheetTitle("Markets"), true);
assert.equal(isGenericMarketsSheetTitle("Polymarket Live Will the Fed cut?"), false);

assert.equal(
  liveMarketsSheetTitle({
    integrationName: "Polymarket Live",
    marketTitle: "Will the Fed cut rates in December?",
  }),
  "Polymarket Live Will the Fed cut rates in December?",
);
assert.equal(
  liveMarketsSheetTitle({
    integrationName: "Kalshi Live",
    marketTitle: "JAX vs TEN",
    outcome: "Jacksonville wins",
  }),
  "Kalshi Live JAX vs TEN · Jacksonville wins",
);
assert.equal(
  liveMarketsSheetTitle({
    integrationName: "Kalshi Live",
    marketTitle: "Jacksonville wins",
    outcome: "Jacksonville wins",
  }),
  "Kalshi Live Jacksonville wins",
  "identical Kalshi outcome is not duplicated",
);

assert.deepEqual(
  liveMarketsTitleFromRows("polymarket", [
    { question: "Will the Fed cut?", outcomes: '["Yes","No"]', conditionId: "0xabc" },
  ]),
  { marketTitle: "Will the Fed cut?", outcome: "" },
  "Polymarket keeps the question; both outcomes stay under one market",
);
assert.equal(
  liveMarketsTitleFromRows("polymarket", [
    { question: "Will the Fed cut?" },
    { question: "Will Xi leave?" },
  ]),
  null,
  "multi-market Find markets keeps the generic title",
);
assert.deepEqual(
  liveMarketsTitleFromRows("kalshi", [
    { ticker: "KXJAX-26", yes_sub_title: "Jacksonville wins", event_title: "JAX vs TEN" },
  ]),
  { marketTitle: "JAX vs TEN", outcome: "Jacksonville wins" },
);
assert.deepEqual(
  liveMarketsTitleFromRows("kalshi", [{ ticker: "KXJAX-26", yes_sub_title: "Jacksonville wins" }]),
  { marketTitle: "Jacksonville wins", outcome: "" },
  "Kalshi uses yes_sub_title as the market title when no event title is present",
);

const renamed = marketMetaPatch(
  { title: "Find markets", integrationId: "polymarket", table: "getMarkets", pull: {} },
  { marketTitle: "Will the Fed cut rates?", side: "", closed: false },
);
assert.equal(renamed.title, "Polymarket Live Will the Fed cut rates?");
assert.equal(renamed.pull.marketTitle, "Will the Fed cut rates?");

const kalshiRenamed = marketMetaPatch(
  { title: "Markets", integrationId: "kalshiLive", table: "markets", pull: { ticker: "KXJAX-26" } },
  { marketTitle: "JAX vs TEN", side: "Jacksonville wins", closed: false, ticker: "KXJAX-26" },
);
assert.equal(kalshiRenamed.title, "Kalshi Live JAX vs TEN · Jacksonville wins");
assert.equal(kalshiRenamed.pull.side, "Jacksonville wins");

const keepCustom = marketMetaPatch(
  { title: "My saved sheet", integrationId: "polymarket", table: "getMarkets", pull: {} },
  { marketTitle: "Will the Fed cut rates?", side: "", closed: false },
);
assert.equal(keepCustom.title, undefined, "user-edited titles stay put");

console.log("sheet market subject ok");
