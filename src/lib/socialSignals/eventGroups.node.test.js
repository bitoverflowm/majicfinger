import assert from "node:assert/strict";
import {
  eventMatchesContextDate,
  extractPostContext,
  kalshiContractLabel,
  orderEventChildren,
  fillEventTitlePlaceholder,
  marketCloseCountdown,
  polymarketContractLabel,
  popupContractValue,
  popupStrikeDirection,
  popupTitleContractValue,
  popupTitleStrike,
  popupTitleStrikeAmount,
  preferContextDates,
  eventSubjectFitsPost,
  eventWindowFitsPost,
  scoreEventChild,
  scoreEventGroup,
  shouldRetryRelatedLookup,
} from "./eventGroups.js";

const btc = { symbol: "BTC", name: "Bitcoin", slug: "crypto-btc", className: "crypto" };

const context = extractPostContext(
  "BTC update: two scenarios into December 31, 2026. Looking for a move toward 1,000,000.",
);
assert.deepEqual(context.dates, ["2026-12-31"]);
assert.equal(context.subjects.includes("December") || context.subjects.includes("BTC") || context.subjects.includes("1000000"), true);

assert.equal(kalshiContractLabel({ yes_sub_title: "$100,000 or above" }), "$100,000 or above");
assert.equal(kalshiContractLabel({ strike_type: "greater", floor_strike: 100000 }), "Above 100000");
assert.equal(kalshiContractLabel({ strike_type: "between", floor_strike: 90000, cap_strike: 95000 }), "90000 to 95000");
assert.equal(kalshiContractLabel({ strike_type: "greater", question: "Bitcoin price on Dec 31?" }), "Bitcoin price on Dec 31?");
assert.equal(
  polymarketContractLabel({ groupItemTitle: "↑ 1,000,000", question: "Will Bitcoin reach $1,000,000?" }),
  "↑ reach $1,000,000",
);
assert.equal(
  polymarketContractLabel({ groupItemTitle: "↑ 95,000", question: "Will Bitcoin reach $95,000 by December 31, 2026?" }),
  "↑ reach $95,000",
);
assert.equal(
  polymarketContractLabel({ groupItemTitle: "↓ 5,000", question: "Will Bitcoin dip to $5,000 by December 31, 2026?" }),
  "↓ dip to $5,000",
);
assert.equal(
  polymarketContractLabel({ groupItemTitle: "↑ 95,000", question: "Will Bitcoin reach 95,000 by December 31, 2026?" }),
  "↑ 95,000",
);
assert.equal(
  polymarketContractLabel({ groupItemTitle: "December 31, 2026", question: "Bitcoin all time high by December 31, 2026?" }),
  "December 31, 2026",
);
assert.equal(polymarketContractLabel({ question: "Will the Fed cut rates?" }), "Will the Fed cut rates?");

assert.equal(popupContractValue({ groupItemTitle: "↑$3.0T", question: "Will Anthropic's valuation hit (HIGH) $3.0T by December 31?" }), "↑$3.0T");
assert.equal(popupTitleContractValue({ groupItemTitle: "↑$3.0T" }), "3.0T");
assert.equal(popupTitleContractValue({ groupItemTitle: "↑ 95,000" }), "95,000");
assert.equal(popupTitleContractValue({ groupItemTitle: "↑ 3,000" }), "3,000");
assert.equal(popupTitleContractValue({ groupItemTitle: "↓ 700" }), "700");
assert.equal(popupTitleContractValue({ question: "Will Anthropic's valuation hit (HIGH) $3.0T by December 31?" }), "");
assert.equal(popupContractValue({ question: "Will Anthropic's valuation hit (HIGH) $3.0T by December 31?" }), "");
assert.equal(popupStrikeDirection({ groupItemTitle: "↑ 3,000" }), "up");
assert.equal(popupStrikeDirection({ groupItemTitle: "↓ 700" }), "down");
assert.equal(popupStrikeDirection({ groupItemTitle: "↑$3.0T", question: "Will Anthropic's valuation hit (HIGH) $3.0T by December 31?" }), "up");
assert.equal(popupStrikeDirection({ yesSubTitle: "$100,000 or above" }), "up");
assert.equal(popupStrikeDirection({ yesSubTitle: "$90,000 or below" }), "down");
assert.equal(popupStrikeDirection({ strikeType: "greater_or_equal", floorStrike: 100000 }), "up");
assert.equal(popupStrikeDirection({ strikeType: "less_or_equal", capStrike: 700 }), "down");
assert.equal(popupStrikeDirection({ strikeType: "between", floorStrike: 90000, capStrike: 95000 }), null);
assert.deepEqual(popupTitleStrike({ groupItemTitle: "↑ 3,000" }), { direction: "up", amount: "3,000" });
assert.deepEqual(popupTitleStrike({ groupItemTitle: "↓ 700" }), { direction: "down", amount: "700" });
assert.equal(popupTitleStrikeAmount("$100,000 or above", "up"), "100,000");
assert.equal(popupTitleStrikeAmount("$90,000 or below", "down"), "90,000");
assert.equal(
  fillEventTitlePlaceholder("Will Anthropic’s valuation hit __ by December 31?", "3.0T"),
  "Will Anthropic’s valuation hit 3.0T by December 31?",
);
assert.equal(
  fillEventTitlePlaceholder("Will Anthropic’s valuation hit __ by December 31?", ""),
  "Will Anthropic’s valuation hit __ by December 31?",
);
assert.equal(fillEventTitlePlaceholder("What price will Bitcoin hit in 2026?", "↑ 95,000"), "What price will Bitcoin hit in 2026?");
assert.equal(marketCloseCountdown("2026-12-21T12:00:00Z", Date.parse("2026-12-21T10:30:00Z")), "Closes in 1h 30m");
assert.equal(marketCloseCountdown("2026-12-21T10:00:00Z", Date.parse("2026-12-21T10:30:00Z")), "Closed");
assert.equal(marketCloseCountdown("", Date.parse("2026-12-21T10:30:00Z")), "");

const ladder = [
  { ticker: "KXBTC-26DEC31-T90000", contractLabel: "$90,000 or above", floor_strike: 90000, question: "Bitcoin above 90000", volume: 10 },
  { ticker: "KXBTC-26DEC31-T100000", contractLabel: "$100,000 or above", floor_strike: 100000, question: "Bitcoin above 100000", volume: 40 },
  { ticker: "KXBTC-26DEC31-T110000", contractLabel: "$110,000 or above", floor_strike: 110000, question: "Bitcoin above 110000", volume: 8 },
  { ticker: "KXBTC-26DEC31-T90000", contractLabel: "duplicate text", floor_strike: 1, question: "other" },
];
const bestChild = [...ladder].sort((a, b) => scoreEventChild(b, context) - scoreEventChild(a, context))[0];
const ordered = orderEventChildren("kalshi", ladder, bestChild.ticker);
assert.equal(ordered.length, 3);
assert.equal(ordered[0].ticker, bestChild.ticker);
assert.deepEqual(
  ordered.slice(1).map((row) => row.floor_strike),
  ordered
    .slice(1)
    .map((row) => row.floor_strike)
    .sort((a, b) => a - b),
);
assert.ok(ordered.length > 2);

const dec31 = {
  title: "Bitcoin price on Dec 31, 2026?",
  window: "On Dec 31, 2026",
  seriesTitle: "Bitcoin price",
  tags: ["BTC"],
};
const dec30 = {
  title: "Bitcoin price on Dec 30, 2026?",
  window: "On Dec 30, 2026",
  seriesTitle: "Bitcoin price",
  tags: ["BTC"],
};
assert.equal(eventMatchesContextDate(dec31, context), true);
assert.equal(eventMatchesContextDate(dec30, context), false);
const dated = preferContextDates([dec30, dec31], context);
assert.equal(dated.length, 1);
assert.equal(dated[0].title, dec31.title);

const generic = scoreEventGroup(
  btc,
  { title: "Price range", window: "On Dec 31, 2026", seriesTitle: "BTC", tags: ["BTC"] },
  [{ question: "Bitcoin above 100000", contractLabel: "$100,000 or above", volume: 20 }],
  context,
);
assert.equal(generic.ok, true);

const tony = extractPostContext(
  "$BTC - Update\n\nMy two scenarios i am looking for, both downside, but whether we get that leg up first as manipulation is a possibility.\n\nI am in no position for now.",
);
assert.equal(tony.dates.length, 0);
const priceEvent = { title: "What price will Bitcoin hit in 2026?", window: "2027-01-01T05:00:00Z", seriesTitle: "" };
const upDown = {
  title: "Bitcoin Up or Down - August 5, 10:55AM-11:00AM ET",
  window: "2026-08-05T15:00:00Z",
  seriesTitle: "",
};
const dominance = { title: "Will Bitcoin Dominance hit 70% before 2027?", window: "2027-01-01T05:00:00Z", seriesTitle: "" };
const daily = { title: "BTC price on Dec 21, 2026 at 5pm EST?", window: "On Dec 21, 2026 at 5pm EST", seriesTitle: "BTC" };
const yearHigh = {
  title: "How high will Bitcoin get in 2026?",
  window: "Before Dec 31, 2026 at 11:59 PM ET",
  seriesTitle: "BTC",
};
assert.equal(eventSubjectFitsPost(btc, priceEvent, [{ question: "Will Bitcoin reach $95,000 by December 31, 2026?" }], tony), true);
assert.equal(eventWindowFitsPost(priceEvent, [], tony), true);
assert.equal(eventSubjectFitsPost(btc, upDown, [{ question: upDown.title }], tony), false);
assert.equal(eventWindowFitsPost(upDown, [], tony), false);
assert.equal(eventSubjectFitsPost(btc, dominance, [{ question: dominance.title }], tony), false);
assert.equal(
  eventSubjectFitsPost(btc, { title: "Which companies announce bankruptcy before 2027?" }, [{ question: "Will a Bitcoin miner go bankrupt?" }], tony),
  false,
);
assert.equal(eventSubjectFitsPost(btc, { title: "Bitcoin best month in 2026?" }, [{ question: "Bitcoin best month in 2026?" }], tony), false);
assert.equal(eventWindowFitsPost(daily, [], tony), false);
assert.equal(eventWindowFitsPost(yearHigh, [], tony), true);
assert.equal(
  scoreEventGroup(btc, upDown, [{ question: upDown.title, volume: 10 }], tony).ok,
  false,
);
assert.equal(
  scoreEventGroup(btc, dominance, [{ question: dominance.title, volume: 10 }], tony).ok,
  false,
);
assert.equal(
  scoreEventGroup(
    btc,
    dominance,
    [{ question: dominance.title, volume: 10 }],
    extractPostContext("Bitcoin dominance is the subject of this note."),
  ).ok,
  true,
);
assert.equal(
  scoreEventGroup(btc, priceEvent, [{ question: "Will Bitcoin reach $95,000 by December 31, 2026?", volume: 10 }], tony).ok,
  true,
);
assert.equal(
  scoreEventGroup(
    btc,
    { title: "Will Bitcoin kimchi premium hit 8% in 2026?", window: "2027-01-01T05:00:00Z" },
    [{ question: "Will Bitcoin kimchi premium hit 8% in 2026?", volume: 10 }],
    tony,
  ).ok,
  false,
);
assert.equal(
  scoreEventGroup(
    btc,
    { title: "What will the Bitcoin Volatility Index hit in 2026?", window: "2027-01-01T05:00:00Z" },
    [{ question: "What will the Bitcoin Volatility Index hit in 2026?", volume: 10 }],
    tony,
  ).ok,
  false,
);

const polyEvent = {
  venue: "polymarket",
  eventId: "89502",
  title: "What price will Bitcoin hit in 2026?",
  markets: [
    { conditionId: "0xaaa", question: "Will Bitcoin reach $1,000,000 by December 31, 2026?", groupItemTitle: "↑ 1,000,000" },
    { conditionId: "0xbbb", question: "Will Bitcoin dip to $60,000 by December 31, 2026?", groupItemTitle: "↓ 60,000" },
    { conditionId: "0xaaa", question: "duplicate", groupItemTitle: "other" },
  ],
};
assert.equal(
  [...polyEvent.markets].sort((a, b) => scoreEventChild(b, context) - scoreEventChild(a, context))[0].conditionId,
  "0xaaa",
);
const polyOrdered = orderEventChildren("polymarket", polyEvent.markets, "0xaaa");
assert.equal(polyOrdered.length, 2);
assert.equal(polyOrdered[0].conditionId, "0xaaa");

const standalone = orderEventChildren(
  "polymarket",
  [{ conditionId: "0xccc", question: "US national Bitcoin reserve before 2027?" }],
  "0xccc",
);
assert.equal(standalone.length, 1);

assert.equal(
  shouldRetryRelatedLookup([
    { polymarket: { status: "ok" }, kalshi: { status: "ok" } },
  ]),
  false,
);
assert.equal(
  shouldRetryRelatedLookup([
    { polymarket: { status: "ok" }, kalshi: { status: "unavailable" } },
  ]),
  true,
);

console.log("eventGroups.node.test.js ok");
