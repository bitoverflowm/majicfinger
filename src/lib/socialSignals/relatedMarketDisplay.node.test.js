import assert from "node:assert/strict";
import test from "node:test";

import {
  kalshiNoPrice,
  kalshiYesPrice,
  polymarketOutcomePrices,
  polymarketNoTokenId,
  polymarketYesTokenId,
} from "./relatedMarketDisplay.js";

test("polymarket outcome prices follow the Yes and No labels", () => {
  const prices = polymarketOutcomePrices({
    outcomes: '["Yes","No"]',
    outcomePrices: '["0.0555","0.9445"]',
  });
  assert.equal(prices.yesPrice, 0.0555);
  assert.equal(prices.noPrice, 0.9445);
});

test("polymarket yes token id uses the Yes outcome", () => {
  assert.equal(
    polymarketYesTokenId({
      outcomes: '["No","Yes"]',
      clobTokenIds: '["no-token","yes-token"]',
    }),
    "yes-token",
  );
});

test("polymarket no token id uses the No outcome", () => {
  assert.equal(
    polymarketNoTokenId({
      outcomes: '["No","Yes"]',
      clobTokenIds: '["no-token","yes-token"]',
    }),
    "no-token",
  );
});

test("kalshi yes price prefers the last trade and no is the complement", () => {
  const market = {
    last_price_dollars: "0.9000",
    yes_bid_dollars: "0.7900",
    yes_ask_dollars: "0.9100",
  };
  const yes = kalshiYesPrice(market);
  assert.equal(yes, 0.9);
  assert.equal(kalshiNoPrice(market, yes), 0.1);
});
