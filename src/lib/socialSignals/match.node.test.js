import assert from "node:assert/strict";
import { verifyRelatedMarketMatch } from "./match.js";
import { kalshiTagsForAsset, venueScopeForClass } from "./venueScope.js";

const gold = { symbol: "XAU", name: "Gold", slug: "commodities-xau", className: "commodities" };
const spx = { symbol: "SPX", name: "S&P 500", slug: "indices-spx", className: "indices" };
const bnp = { symbol: "BNPQY", name: "BNP Paribas", slug: "stocks-bnpqy", className: "stocks" };
const short = { symbol: "F", name: "Ford", slug: "stocks-f", className: "stocks" };

assert.equal(verifyRelatedMarketMatch(gold, { question: "Will Gold (XAUUSD) hit (HIGH) $4,200 in December?" }).ok, true);
assert.equal(verifyRelatedMarketMatch(spx, { question: "S&P 500 end of year price" }).ok, true);
assert.equal(
  verifyRelatedMarketMatch(bnp, { question: "2026 Women’s BNP Paribas Open Winner", eventTitle: "BNP Paribas Open" }).ok,
  false,
);
assert.equal(verifyRelatedMarketMatch(short, { question: "Will the Fed cut rates in March?" }).ok, false);
assert.equal(verifyRelatedMarketMatch(short, { question: "Doug Ford out as PC Party Leader by December 31?" }).ok, false);
assert.equal(verifyRelatedMarketMatch(short, { question: "Will Ford Motor stock close above $12?" }).ok, true);
assert.equal(
  verifyRelatedMarketMatch(short, {
    question: "Washington title transfers for Ford in November 2026 · Above 7,250",
    seriesTitle: "Ford title transfers in Washington",
    category: "Financials",
    tags: ["Auto", "Earnings & KPIs", "KPIs"],
  }).ok,
  false,
);
assert.equal(
  verifyRelatedMarketMatch(
    { symbol: "F", name: "Ford Motor", slug: "stocks-f", className: "stocks" },
    { question: "Will Ford Motor stock close above $12?" },
  ).ok,
  true,
);
assert.equal(verifyRelatedMarketMatch(gold, { question: "Bitcoin vs. Gold vs. S&P 500 in 2026" }).ok, true);
assert.equal(verifyRelatedMarketMatch(gold, { question: "Will Bitcoin close above 100k?" }).ok, false);

assert.equal(venueScopeForClass("commodities")?.kalshiCategory, "Commodities");
assert.equal(venueScopeForClass("commodities")?.polymarketSlugs[0], "commodities");
assert.equal(venueScopeForClass("fx")?.polymarketSlugs[0], "forex");
assert.deepEqual(kalshiTagsForAsset(gold, ["Gold", "Silver", "Oil & Gas"]), ["Gold"]);

console.log("socialSignals/match.node.test.js: ok");
