import assert from "node:assert/strict";
import { dedupeEventTickers, dedupeRelatedMarkets } from "./dedupe.js";
import { kalshiRelatedLabel, polymarketRelatedLabel } from "./labels.js";
import {
  collectKalshiOccurrenceEventTickers,
  pickKalshiOccurrenceMilestone,
  resolveKalshiBroaderSeriesTicker,
  normalizeKalshiRelatedMarket,
} from "./kalshiRelated.js";
import {
  isCredibleGammaSlug,
  isGammaEventId,
  isPolymarketTimeoutError,
  mergePolymarketOccurrenceEvents,
  normalizePolymarketRelatedMarket,
  polymarketEventsLookSameOccurrence,
  unwrapSkipFlatten,
} from "./polymarketRelated.js";
import { collapseSeedsByIdentity, relatedMarketSeedKey } from "./seedIdentity.js";

assert.equal(kalshiRelatedLabel({ seriesTicker: "KXNFLGAME", competitionScope: "Game" }), "KXNFLGAME · Game");
assert.equal(polymarketRelatedLabel({ sportsMarketType: "spreads", line: -3.5 }), "spreads · -3.5");
assert.equal(polymarketRelatedLabel({ sportsMarketType: "moneyline" }), "moneyline");

const milestone = {
  type: "football_game",
  primary_event_tickers: ["KXNFLGAME-26DEC10MINNE", "KXNFLSPREAD-26DEC10MINNE"],
  related_event_tickers: ["KXNFLTOTAL-26DEC10MINNE", "KXNFLGAME-26DEC10MINNE"],
};
assert.equal(pickKalshiOccurrenceMilestone([milestone], "KXNFLSPREAD-26DEC10MINNE")?.type, "football_game");
assert.deepEqual(collectKalshiOccurrenceEventTickers(milestone, "KXNFLSPREAD-26DEC10MINNE"), [
  "KXNFLSPREAD-26DEC10MINNE",
  "KXNFLGAME-26DEC10MINNE",
  "KXNFLTOTAL-26DEC10MINNE",
]);
assert.equal(resolveKalshiBroaderSeriesTicker(milestone, "KXNFLSPREAD"), "KXNFLGAME");
{
  const many = {
    type: "football_game",
    primary_event_tickers: ["KXNFLGAME-1"],
    related_event_tickers: Array.from({ length: 90 }, (_, i) => `KXNFLPROP-${i}`),
  };
  assert.equal(collectKalshiOccurrenceEventTickers(many, "KXNFLGAME-1").length, 91);
}
assert.deepEqual(dedupeEventTickers(["a", "A", "", "b"]), ["A", "B"]);

const kalshiRow = normalizeKalshiRelatedMarket(
  { ticker: "KXNFLGAME-26DEC10MINNE-MIN", yes_sub_title: "Minnesota wins", status: "finalized" },
  {
    event_ticker: "KXNFLGAME-26DEC10MINNE",
    series_ticker: "KXNFLGAME",
    product_metadata: { competition_scope: "Game" },
  },
);
assert.equal(kalshiRow.label, "KXNFLGAME · Game");
assert.equal(kalshiRow.venue, "kalshi");

const polyRow = normalizePolymarketRelatedMarket(
  { id: "7364484", slug: "nfl-min-ne-2026-12-11", sportsMarketType: "moneyline", question: "Vikings vs. Patriots" },
  { id: "1462125", slug: "nfl-min-ne-2026-12-11" },
);
assert.equal(polyRow.label, "moneyline");
assert.equal(polyRow.id, "7364484");

const deduped = dedupeRelatedMarkets(
  [kalshiRow, { ...kalshiRow }, polyRow, { ...polyRow, title: "dup" }],
  { excludeKalshiTicker: kalshiRow.ticker, excludePolymarketId: "" },
);
assert.equal(deduped.length, 1);
assert.equal(deduped[0].venue, "polymarket");

assert.equal(
  polymarketEventsLookSameOccurrence({ gameId: 19648 }, { gameId: 19648, title: "Vikings vs. Patriots" }),
  true,
);
assert.equal(
  polymarketEventsLookSameOccurrence({ gameId: 19648 }, { gameId: 999, title: "Other" }),
  false,
);

assert.equal(
  relatedMarketSeedKey({ venue: "kalshi", kalshiTicker: "KXNFLGAME-26DEC10MINNE-MIN" }),
  "kalshi:KXNFLGAME-26DEC10MINNE-MIN",
);
assert.equal(
  relatedMarketSeedKey({ venue: "polymarket", slug: "heat-vs-pacers", conditionId: "0xabc" }),
  "polymarket:0xabc",
);

const collapsed = collapseSeedsByIdentity([
  {
    rank: 1,
    seed: { venue: "kalshi", kalshiTicker: "KX-A", title: "Trades sheet", blockId: "trades" },
  },
  {
    rank: 6,
    seed: { venue: "kalshi", kalshiTicker: "KX-A", title: "Summary card", blockId: "summary" },
  },
  {
    rank: 4,
    seed: { venue: "polymarket", slug: "heat-pacers", title: "Poly card", blockId: "poly" },
  },
]);
assert.equal(collapsed.length, 2);
assert.equal(collapsed[0].title, "Summary card");
assert.equal(collapsed[1].venue, "polymarket");

assert.equal(isCredibleGammaSlug("nfl-min-ne-2026-12-11"), true);
assert.equal(isCredibleGammaSlug("run-xvenue-summary-polymarket-heat"), false);
assert.equal(isCredibleGammaSlug("sheet-trade-line-abc"), false);
assert.equal(isCredibleGammaSlug(""), false);
assert.equal(isGammaEventId("1472340"), true);
assert.equal(isGammaEventId("run-xvenue"), false);

assert.equal(unwrapSkipFlatten([{ id: "1462125", gameId: 19648, markets: [{ id: "1" }] }])?.id, "1462125");
assert.equal(unwrapSkipFlatten({ id: "1472340", markets: [] })?.id, "1472340");
assert.equal(unwrapSkipFlatten([]), null);

{
  const parent = { id: "1462125", gameId: 19648, markets: [{ id: "a" }] };
  const firstTd = {
    id: "1525947",
    gameId: 19648,
    title: "Vikings vs. Patriots - First Touchdown Scorer",
    markets: [{ id: "b" }],
  };
  const merged = mergePolymarketOccurrenceEvents(parent, [firstTd]);
  assert.deepEqual(
    merged.map((e) => e.id),
    ["1462125", "1525947"],
  );
  // Sibling failure path: empty siblings still keeps parent.
  assert.equal(mergePolymarketOccurrenceEvents(parent, []).length, 1);
  assert.equal(mergePolymarketOccurrenceEvents(parent, [])[0].id, "1462125");
}

assert.equal(isPolymarketTimeoutError(Object.assign(new Error("Aborted"), { name: "TimeoutError" })), true);
assert.equal(isPolymarketTimeoutError(new Error("Request timed out")), true);
assert.equal(isPolymarketTimeoutError(new Error("boom")), false);

console.log("relatedMarkets.node.test.js: ok");
