import assert from "node:assert/strict";
import {
  assetsLinkedToMarket,
  resolveThesisAsset,
  signalThesisAssets,
  thesisResponseIsCurrent,
} from "./thesisAsset.js";

const eth = { id: 10, symbol: "ETH", name: "Ethereum" };
const btc = { id: 1, symbol: "BTC", name: "Bitcoin" };

const single = {
  events: [{ assetId: 10, asset: eth }],
  views: [],
};
assert.deepEqual(
  signalThesisAssets(single).map((row) => row.id),
  [10],
);

const lookup = [
  {
    asset: eth,
    polymarket: {
      events: [{ markets: [{ venue: "polymarket", conditionId: "0xeth", slug: "eth-up" }] }],
      markets: [],
    },
    kalshi: { events: [], markets: [] },
  },
  {
    asset: btc,
    polymarket: {
      events: [{ markets: [{ venue: "polymarket", conditionId: "0xbtc", slug: "btc-up" }] }],
      markets: [],
    },
    kalshi: { events: [], markets: [] },
  },
];

assert.deepEqual(
  assetsLinkedToMarket({ venue: "polymarket", conditionId: "0xeth" }, lookup).map((row) => row.id),
  [10],
);
assert.deepEqual(assetsLinkedToMarket({ venue: "polymarket", conditionId: "0xother" }, lookup), []);

const multi = {
  events: [
    { assetId: 10, asset: eth },
    { assetId: 1, asset: btc },
  ],
};

const linked = resolveThesisAsset({
  item: multi,
  market: { venue: "polymarket", conditionId: "0xbtc" },
  lookup,
});
assert.equal(linked.status, "resolved");
assert.equal(linked.asset.id, 1);
assert.equal(linked.needsSelector, false);

const ambiguous = resolveThesisAsset({
  item: multi,
  market: { venue: "polymarket", conditionId: "0xunknown" },
  lookup,
});
assert.equal(ambiguous.status, "choose");
assert.equal(ambiguous.asset, null);
assert.equal(ambiguous.needsSelector, true);
assert.deepEqual(
  ambiguous.candidates.map((row) => row.id),
  [10, 1],
);

const chosen = resolveThesisAsset({
  item: multi,
  market: { venue: "polymarket", conditionId: "0xunknown" },
  lookup,
  selectedAssetId: 1,
});
assert.equal(chosen.status, "resolved");
assert.equal(chosen.asset.symbol, "BTC");

const noMarket = resolveThesisAsset({ item: multi, market: null, lookup });
assert.equal(noMarket.status, "choose");

const oneAsset = resolveThesisAsset({ item: single, market: null, lookup: [] });
assert.equal(oneAsset.status, "resolved");
assert.equal(oneAsset.asset.id, 10);

assert.equal(thesisResponseIsCurrent(10, 10, 2, 2), true);
assert.equal(thesisResponseIsCurrent(10, 1, 2, 2), false);
assert.equal(thesisResponseIsCurrent(10, 10, 1, 2), false);

console.log("socialSignals/thesisAsset.node.test.js: ok");
