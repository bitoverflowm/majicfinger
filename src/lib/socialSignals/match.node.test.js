import assert from "node:assert/strict";
import { keepPolymarketConditionId } from "./conditionId.js";
import { verifyRelatedMarketMatch } from "./match.js";
import { kalshiTagsForAsset, venueScopeForClass } from "./venueScope.js";

const gold = { symbol: "XAU", name: "Gold", slug: "fx-xau", className: "commodities" };
const spx = { symbol: "SPX", name: "S&P 500", slug: "indices-spx", className: "indices" };
const bnp = { symbol: "BNPQY", name: "BNP Paribas", slug: "stocks-bnpqy", className: "stocks" };
const short = { symbol: "F", name: "Ford", slug: "stocks-f", className: "stocks" };
const snow = { symbol: "SNOW", name: "Snowflake", slug: "stocks-snow", className: "stocks" };
const star = { symbol: "STAR", name: "Starpower", slug: "crypto-star", className: "crypto" };
const dia = { symbol: "DIA", name: "SPDR Dow Jones Industrial Average ETF", slug: "indices-dia", className: "indices" };
const tsm = { symbol: "TSM", name: "TSMC", slug: "stocks-tsm", className: "stocks" };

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

assert.equal(
  verifyRelatedMarketMatch(snow, {
    question: "Will Philadelphia get more snow than average this winter?",
    eventTitle: "Which cities will get more snow than average this winter?",
    tags: [{ label: "SNOW", slug: "snow" }, { label: "weather", slug: "weather" }],
  }).ok,
  false,
);
assert.equal(
  verifyRelatedMarketMatch(snow, { question: "What will Snowflake say during their next earnings call?" }).ok,
  true,
);
assert.equal(
  verifyRelatedMarketMatch(star, { question: "Will Star Wars: The Mandalorian and Grogu be the top grossing movie of 2026?" }).ok,
  false,
);
assert.equal(verifyRelatedMarketMatch(star, { question: "Game 3: Both Teams Beat Roshan?" }).ok, false);
assert.equal(
  verifyRelatedMarketMatch(dia, {
    question: "Will Hasta Jesus Tuvo Un Mal Dia - CATRIEL & Paco Amoroso feat. Sting win Best Latin Song at the 69th Annual GRAMMY Awards?",
  }).ok,
  false,
);
assert.equal(
  verifyRelatedMarketMatch(dia, { question: "Will Dia score the most goals in the 2026-27 UEFA Europa League?" }).ok,
  false,
);
assert.equal(verifyRelatedMarketMatch(tsm, { question: "Will TSMC guide 2027 capex above $73B?" }).ok, true);
assert.equal(
  verifyRelatedMarketMatch(
    { symbol: "TSM", name: "Taiwan Semiconductor Manufacturing Company Limited", slug: "stocks-tsm", className: "stocks" },
    { question: "What will Taiwan Semiconductor Manufacturing Company Limited say during their next earnings call?" },
  ).ok,
  true,
);

const padded = "0x0179d4448bd51c8f83fbac5e10bbc8e033000000000000000000000000000000";
assert.equal(keepPolymarketConditionId(padded), padded);
assert.equal(keepPolymarketConditionId("0x0179d4448bd51c8f83fbac5e10bbc8e033"), "");
assert.equal(keepPolymarketConditionId(`${padded}00`), "");

assert.equal(venueScopeForClass("commodities")?.kalshiCategory, "Commodities");
assert.equal(venueScopeForClass("commodities")?.polymarketSlugs[0], "commodities");
assert.equal(venueScopeForClass("fx")?.polymarketSlugs[0], "forex");
assert.deepEqual(kalshiTagsForAsset(gold, ["Gold", "Silver", "Oil & Gas"]), ["Gold"]);

console.log("socialSignals/match.node.test.js: ok");
