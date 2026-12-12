import assert from "node:assert/strict";
import { relatedStatsSeedFromPick, relatedStatsSeedKey } from "./relatedMarketStatsSeed.js";
import { resolveSummaryForVenue } from "./resolveCrossVenueSummary.js";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

test("kalshi seed key ignores Connect status/rows churn", () => {
  const loading = {
    id: "market:KXTEST-YES",
    kind: "market",
    ticker: "KXTEST-YES",
    title: "Test",
    status: "loading",
    rows: [],
    error: "",
  };
  const ready = {
    ...loading,
    status: "ready",
    rows: [{ ticker: "KXTEST-YES", last_price_dollars: 0.55, yes_bid_dollars: 0.54 }],
  };
  assert.equal(relatedStatsSeedKey("kalshi", loading), relatedStatsSeedKey("kalshi", ready));
  assert.equal(relatedStatsSeedKey("kalshi", loading), "kalshi:KXTEST-YES");
});

test("kalshi seed merges ready row quotes without Connect bookkeeping", () => {
  const pick = {
    id: "market:KXTEST-YES",
    kind: "market",
    ticker: "KXTEST-YES",
    title: "Will it happen?",
    status: "ready",
    error: "nope",
    rows: [
      {
        ticker: "KXTEST-YES",
        last_price_dollars: 0.55,
        yes_bid_dollars: 0.54,
        yes_ask_dollars: 0.56,
        yes_sub_title: "Yes",
        status: "active",
      },
    ],
  };
  const seed = relatedStatsSeedFromPick("kalshi", pick);
  assert.equal(seed.ticker, "KXTEST-YES");
  assert.equal(seed.title, "Will it happen?");
  assert.equal(seed.last_price_dollars, 0.55);
  assert.equal(seed.yes_bid_dollars, 0.54);
  assert.equal(seed.status, "active");
  assert.equal(seed.rows, undefined);
  assert.equal(seed.error, undefined);
});

test("empty pick yields null seed and empty key", () => {
  assert.equal(relatedStatsSeedFromPick("kalshi", null), null);
  assert.equal(relatedStatsSeedKey("kalshi", null), "");
});

test("resolveSummary uses hydrated Kalshi quotes without refetch", async () => {
  const seed = relatedStatsSeedFromPick("kalshi", {
    id: "market:KXTEST-YES",
    ticker: "KXTEST-YES",
    title: "Will it happen?",
    status: "ready",
    rows: [
      {
        ticker: "KXTEST-YES",
        last_price_dollars: 0.55,
        yes_bid_dollars: 0.54,
        yes_ask_dollars: 0.56,
        status: "active",
      },
    ],
  });
  const next = await resolveSummaryForVenue("kalshi", seed);
  assert.equal(next.live, true);
  assert.ok(next.market);
  assert.equal(next.market.lastPrice, 0.55);
  assert.equal(next.market.bestBid, 0.54);
  assert.equal(next.market.bestAsk, 0.56);
});
