import assert from "node:assert/strict";
import { assetsFromFeedItem, classFromAssetSlug, normalizeFeedAsset } from "./assets.js";

const mixed = {
  events: [
    { assetId: 10, asset: { id: 10, name: "Gold", symbol: "XAU", slug: "commodities-xau" } },
    { assetId: 10, asset: { id: 10, name: "Gold", symbol: "XAU", slug: "commodities-xau" } },
    {
      assetId: 11,
      asset: { id: 11, name: "S&P 500", symbol: "SPX", slug: "indices-spx", resolvedAssetClass: "indices" },
    },
  ],
  views: [{ assetId: 12, asset: { id: 12, name: "BNP Paribas", symbol: "BNPQY", slug: "stocks-bnpqy" } }],
};

const assets = assetsFromFeedItem(mixed);
assert.equal(assets.length, 3);
assert.deepEqual(
  assets.map((row) => row.symbol),
  ["XAU", "SPX", "BNPQY"],
);
assert.equal(assets[1].className, "indices");
assert.equal(assets[0].className, "commodities");
assert.equal(classFromAssetSlug("crypto-btc"), "crypto");
assert.equal(classFromAssetSlug("stocks-bnpqy"), "stocks");
assert.equal(classFromAssetSlug("equities-aapl"), "stocks");
assert.equal(classFromAssetSlug("fx-xau"), "commodities");
assert.equal(classFromAssetSlug("fx-eurusd"), "fx");
assert.equal(normalizeFeedAsset({ id: 741, name: "Apple", symbol: "AAPL", slug: "equities-aapl" }).className, "stocks");
assert.equal(normalizeFeedAsset({ id: 1, name: "Bitcoin", symbol: "BTC", slug: "crypto-btc" }).className, "crypto");
assert.equal(normalizeFeedAsset({ id: 2, name: "Gold", symbol: "XAU", slug: "fx-xau" }).className, "commodities");
assert.equal(
  normalizeFeedAsset({
    id: 3,
    name: "Gold",
    symbol: "XAU",
    slug: "fx-xau",
    resolvedAssetClass: "commodities",
  }).className,
  "commodities",
);
assert.equal(
  normalizeFeedAsset({
    id: 4,
    name: "Gold",
    symbol: "XAU",
    slug: "fx-xau",
    resolvedAssetClass: "fx",
  }).className,
  "commodities",
);
assert.equal(normalizeFeedAsset({ id: 5, name: "Euro", symbol: "EURUSD", slug: "fx-eurusd" }).className, "fx");

console.log("socialSignals/assets.node.test.js: ok");
