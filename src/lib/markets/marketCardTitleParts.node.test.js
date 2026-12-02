import assert from "node:assert/strict";
import {
  marketCardTitleParts,
  dualVenueFromKalshiFeatured,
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
  assert.match(parts.heading, /Utah vs Denver/i);
  assert.match(parts.heading, /NBA/i);
  assert.equal(parts.outcome, "Utah wins");
}

{
  const parts = marketCardTitleParts({
    question: "Utah vs Denver — Utah wins",
    eventTitle: "Utah vs Denver",
    outcomes: ["Utah wins"],
    tags: ["nba"],
  });
  assert.match(parts.heading, /Utah vs Denver/i);
  assert.equal(parts.outcome, "Utah wins");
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
  assert.match(parts.heading, /Utah Jazz vs Denver/i);
  assert.equal(parts.outcome, "Utah wins");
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
  assert.match(parts.heading, /Minnesota vs Indiana/i);
  assert.match(parts.heading, /NBA/i);
  assert.equal(parts.outcome, "Minnesota wins");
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
  assert.match(parts.heading, /Minnesota vs Indiana/i);
  assert.match(parts.heading, /NBA/i);
  assert.equal(parts.outcome, "Minnesota wins");
}

console.log("marketCardTitleParts ok");
