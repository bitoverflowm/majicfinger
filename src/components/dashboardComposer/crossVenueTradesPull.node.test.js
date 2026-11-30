import assert from "node:assert/strict";
import test from "node:test";
import {
  CROSS_VENUE_TRADE_JOIN_IDS,
  resolveCrossVenueTradeMarkets,
  wantsCrossVenueTrades,
} from "./crossVenueTradesPull.js";

test("wantsCrossVenueTrades detects Kalshi and Polymarket trade join ids", () => {
  assert.equal(wantsCrossVenueTrades(new Set(["trades"])), true);
  assert.equal(wantsCrossVenueTrades(new Set(["getTradesByMarket"])), true);
  assert.equal(wantsCrossVenueTrades(["trades", "orderbook"]), true);
  assert.equal(wantsCrossVenueTrades(new Set(["orderbook", "candlesticks"])), false);
  assert.equal(wantsCrossVenueTrades(null), false);
  assert.ok(CROSS_VENUE_TRADE_JOIN_IDS.has("trades"));
  assert.ok(CROSS_VENUE_TRADE_JOIN_IDS.has("getTradesByMarket"));
});

test("resolveCrossVenueTradeMarkets uses seed + match for both venues", () => {
  const fromKalshi = resolveCrossVenueTradeMarkets({
    sourceVenue: "kalshi",
    seed: { ticker: "KXTEST-1", title: "Seed Kalshi", open_time: "2026-01-01T00:00:00Z" },
    match: {
      venue: "polymarket",
      pick: {
        conditionId: "0xabc",
        slug: "test-market",
        title: "Poly match",
        tokenIds: ["1", "2"],
        outcomes: ["Yes", "No"],
      },
    },
  });
  assert.equal(fromKalshi.kalshiMeta.ticker, "KXTEST-1");
  assert.equal(fromKalshi.polyPick.conditionId, "0xabc");
  assert.deepEqual(fromKalshi.polyPick.tokenIds, ["1", "2"]);

  const fromPoly = resolveCrossVenueTradeMarkets({
    sourceVenue: "polymarket",
    seed: {
      conditionId: "0xseed",
      slug: "seed-market",
      title: "Seed Poly",
      tokenIds: ["9", "8"],
      outcomes: ["Yes", "No"],
    },
    match: { venue: "kalshi", ticker: "KXOTHER-2", title: "Kalshi match" },
  });
  assert.equal(fromPoly.kalshiMeta.ticker, "KXOTHER-2");
  assert.equal(fromPoly.polyPick.conditionId, "0xseed");
});
