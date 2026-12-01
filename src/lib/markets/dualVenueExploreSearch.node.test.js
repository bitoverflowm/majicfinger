import assert from "node:assert/strict";
import {
  dualVenueFromKalshiEmbeddingSuggestion,
  dualVenueFromPolymarketSearchSuggestion,
  dualVenueMarketsFromNlSearch,
} from "./dualVenueExplore.js";

const polyMarket = dualVenueFromPolymarketSearchSuggestion({
  entity: "market",
  id: "123",
  slug: "will-trump-win",
  title: "Will Trump win?",
  conditionId: "0xabc",
  volume24hr: 12000,
  raw: { conditionId: "0xabc", question: "Will Trump win?", outcomes: ["Yes", "No"] },
});
assert.equal(polyMarket.length, 1);
assert.equal(polyMarket[0].venue, "polymarket");
assert.equal(polyMarket[0].conditionId, "0xabc");

const polyEvent = dualVenueFromPolymarketSearchSuggestion({
  entity: "event",
  id: "evt1",
  slug: "election",
  title: "2026 Election",
  raw: {
    markets: [
      { conditionId: "0x1", question: "Yes candidate A?", slug: "a" },
      { conditionId: "0x2", question: "Yes candidate B?", slug: "b" },
    ],
  },
});
assert.equal(polyEvent.length, 2);
assert.ok(polyEvent.every((row) => row.venue === "polymarket"));

assert.deepEqual(
  dualVenueFromPolymarketSearchSuggestion({ entity: "profile", title: "alice" }),
  [],
);

const kalshiNested = dualVenueFromKalshiEmbeddingSuggestion({
  entity: "embedding_series",
  ticker: "KXPRES",
  title: "President",
  eventTicker: "KXPRES-26",
  category: "Politics",
  markets: [
    { ticker: "KXPRES-26-DJT", yes_subtitle: "Trump", last_price_dollars: 0.55, volume: 1000 },
    { ticker: "KXPRES-26-KH", yes_subtitle: "Harris", last_price_dollars: 0.4, volume: 800 },
  ],
  raw: { event_title: "2026 President" },
});
assert.equal(kalshiNested.length, 2);
assert.ok(kalshiNested.every((row) => row.venue === "kalshi"));
assert.equal(kalshiNested[0].ticker, "KXPRES-26-DJT");

const kalshiSeriesOnly = dualVenueFromKalshiEmbeddingSuggestion({
  ticker: "KXTEST",
  title: "Test series",
  markets: [],
  raw: {},
});
assert.equal(kalshiSeriesOnly.length, 1);
assert.equal(kalshiSeriesOnly[0].ticker, "KXTEST");

const merged = dualVenueMarketsFromNlSearch({
  polySuggestions: [
    {
      entity: "market",
      conditionId: "0xabc",
      title: "Poly market",
      slug: "poly",
      raw: { conditionId: "0xabc" },
    },
  ],
  kalshiSuggestions: [
    {
      ticker: "KXABC",
      title: "Kalshi series",
      markets: [{ ticker: "KXABC-1", yes_subtitle: "Yes" }],
      raw: {},
    },
  ],
  limit: 10,
});
assert.ok(merged.some((row) => row.venue === "polymarket"));
assert.ok(merged.some((row) => row.venue === "kalshi"));
assert.equal(merged[0].venue, "polymarket");
assert.equal(merged[1].venue, "kalshi");

console.log("dualVenueExploreSearch.node.test.js: ok");
