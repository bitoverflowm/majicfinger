import assert from "node:assert/strict";
import {
  marketCardTitleParts,
  marketCardDepthMetric,
  dualVenueFromKalshiFeatured,
  dualVenueFromPolymarketFeatured,
  isGenericKalshiSeriesTitle,
  matchupFromKalshiWinLabels,
} from "./dualVenueExplore.js";

assert.equal(isGenericKalshiSeriesTitle("NBA Game"), true);
assert.equal(isGenericKalshiSeriesTitle("NBA"), true);
assert.equal(isGenericKalshiSeriesTitle("Utah Jazz vs Denver Nuggets"), false);
assert.equal(matchupFromKalshiWinLabels("Minnesota wins", "Indiana wins"), "Minnesota vs Indiana");

{
  const parts = marketCardTitleParts({
    question: "Utah wins",
    eventTitle: "Utah vs Denver",
    outcomes: ["Utah wins", "Denver wins"],
    tags: ["Sports", "NBA"],
  });
  // Sports dictionary canonicalizes city labels to team names when resolved.
  assert.match(parts.heading, /Jazz vs Nuggets/i);
  assert.match(parts.heading, /NBA/i);
  assert.match(parts.outcome, /Jazz wins/i);
}

{
  const parts = marketCardTitleParts({
    question: "Utah vs Denver — Utah wins",
    eventTitle: "Utah vs Denver",
    outcomes: ["Utah wins"],
    tags: ["nba"],
  });
  assert.match(parts.heading, /Jazz vs Nuggets/i);
  assert.match(parts.outcome, /Jazz wins/i);
}

{
  const market = dualVenueFromKalshiFeatured({
    ticker: "KXNBAGAME-UTA",
    title: "Utah wins",
    yesSubtitle: "Utah wins",
    eventTitle: "Utah Jazz vs Denver Nuggets",
    seriesTitle: "NBA",
    category: "Sports",
    tags: ["Sports"],
  });
  assert.ok(market);
  assert.match(market.question, /Utah Jazz vs Denver/i);
  assert.equal(market.outcomes[0], "Utah wins");
  const parts = marketCardTitleParts(market);
  assert.match(parts.heading, /Jazz vs Nuggets|Utah Jazz vs Denver/i);
  assert.match(parts.outcome, /Jazz wins|Utah wins/i);
}

{
  // Tradable path: only series "NBA Game" + win labels — no eventTitle yet.
  const market = dualVenueFromKalshiFeatured({
    ticker: "KXNBAGAME-MIN",
    title: "Minnesota wins",
    subtitle: "Minnesota wins",
    yes_sub_title: "Minnesota wins",
    no_sub_title: "Indiana wins",
    seriesTitle: "NBA Game",
    seriesTicker: "KXNBAGAME",
    category: "Sports",
    tags: ["Sports", "KXNBAGAME"],
    imageUrl: "https://kalshi-example/min-ind.png",
  });
  assert.ok(market);
  assert.match(market.question, /Minnesota vs Indiana/i);
  assert.doesNotMatch(market.question, /^NBA Game$/i);
  assert.equal(market.icon, "https://kalshi-example/min-ind.png");
  const parts = marketCardTitleParts(market);
  assert.match(parts.heading, /Timberwolves vs Pacers|Minnesota vs Indiana/i);
  assert.match(parts.heading, /NBA/i);
  assert.match(parts.outcome, /Timberwolves wins|Minnesota wins/i);
}

{
  const parts = marketCardTitleParts({
    question: "NBA Game",
    eventTitle: "",
    seriesTitle: "NBA Game",
    seriesTicker: "KXNBAGAME",
    outcomes: ["Minnesota wins", "Indiana wins"],
    tags: ["Sports"],
  });
  assert.match(parts.heading, /Timberwolves vs Pacers|Minnesota vs Indiana/i);
  assert.match(parts.heading, /NBA/i);
  assert.match(parts.outcome, /Timberwolves wins|Minnesota wins/i);
}

{
  const depthLiq = marketCardDepthMetric({ liquidity: 12500 });
  assert.equal(depthLiq.kind, "liquidity");
  assert.equal(depthLiq.label, "Liquidity");
  const depthOi = marketCardDepthMetric({ liquidity: null, openInterest: 4200 });
  assert.equal(depthOi.kind, "openInterest");
  assert.equal(depthOi.label, "Open interest");
  const depthSpread = marketCardDepthMetric({ bestBid: 0.42, bestAsk: 0.45 });
  assert.equal(depthSpread.kind, "spread");
  assert.equal(depthSpread.label, "Spread");
  assert.ok(Math.abs(depthSpread.value - 0.03) < 1e-9);
}

{
  const kalshi = dualVenueFromKalshiFeatured({
    ticker: "KXTEST-1",
    title: "Yes",
    subtitle: "Yes",
    openInterest: 1500,
    yes_bid_dollars: 0.4,
    yes_ask_dollars: 0.42,
  });
  assert.ok(kalshi);
  assert.equal(kalshi.openInterest, 1500);
  assert.equal(kalshi.bestBid, 0.4);
  assert.equal(kalshi.bestAsk, 0.42);
  assert.equal(marketCardDepthMetric(kalshi).kind, "openInterest");
}

{
  const poly = dualVenueFromPolymarketFeatured({
    conditionId: "0xabc",
    title: "Will it rain?",
    tokenIds: ["t1", "t2"],
    outcomes: [
      { tokenId: "t1", outcome: "Yes", lastPrice: 0.55 },
      { tokenId: "t2", outcome: "No", lastPrice: 0.45 },
    ],
    liquidityNum: 8800,
    bestBid: 0.54,
    bestAsk: 0.56,
  });
  assert.ok(poly);
  assert.equal(poly.liquidity, 8800);
  assert.equal(marketCardDepthMetric(poly).kind, "liquidity");
}

console.log("marketCardTitleParts ok");
