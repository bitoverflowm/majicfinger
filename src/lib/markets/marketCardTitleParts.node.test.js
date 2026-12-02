import assert from "node:assert/strict";
import { marketCardTitleParts, dualVenueFromKalshiFeatured } from "./dualVenueExplore.js";

{
  const parts = marketCardTitleParts({
    question: "Utah wins",
    eventTitle: "Utah vs Denver",
    outcomes: ["Utah wins", "Denver wins"],
    tags: ["Sports", "NBA"],
  });
  assert.equal(parts.heading, "Utah vs Denver · NBA");
  assert.equal(parts.outcome, "Utah wins");
}

{
  const parts = marketCardTitleParts({
    question: "Utah vs Denver — Utah wins",
    eventTitle: "Utah vs Denver",
    outcomes: ["Utah wins"],
    tags: ["nba"],
  });
  assert.equal(parts.heading, "Utah vs Denver · NBA");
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

console.log("marketCardTitleParts ok");
