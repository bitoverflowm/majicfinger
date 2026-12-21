import assert from "node:assert/strict";
import {
  alignPolymarketSummaryToPrimary,
  applyPersistedPolymarketPrimary,
  complementSideFromMatchup,
  flipSummaryMarketSides,
  kalshiOutcomePair,
  outcomeIndexForPrimaryLabel,
  outcomeLabelsMatch,
  persistedPolymarketPrimaryLabel,
  pickConcreteOutcomeLabel,
  primaryOutcomeLabelForAlign,
} from "./crossVenueOutcomeAlign.js";
import {
  crossVenueSummaryMarketFromParts,
  marketFromSummarySheet,
  summaryRowFromMarket,
} from "./crossVenueMarketSummaryData.js";

assert.equal(pickConcreteOutcomeLabel("Yes", "MOUZ"), "MOUZ");
assert.equal(pickConcreteOutcomeLabel("Yes", "No"), "Yes");
assert.equal(complementSideFromMatchup("MOUZ", "MOUZ vs 100 Thieves (BO3)"), "100 Thieves");
assert.equal(complementSideFromMatchup("100 Thieves", "MOUZ vs 100 Thieves"), "MOUZ");
assert.ok(outcomeLabelsMatch("MOUZ", "MOUZ"));
assert.ok(outcomeLabelsMatch("Tiger Woods wins", "Tiger Woods"));

{
  const [yes, no] = kalshiOutcomePair({
    yes_sub_title: "Yes",
    no_sub_title: "No",
    outcomes: ["MOUZ", "100 Thieves"],
    eventTitle: "MOUZ vs 100 Thieves BO3",
  });
  assert.equal(yes, "MOUZ");
  assert.equal(no, "100 Thieves");
}

{
  const [yes, no] = kalshiOutcomePair({
    yesSubtitle: "MOUZ",
    eventTitle: "Counter-Strike: MOUZ vs 100 Thieves (BO3)",
  });
  assert.equal(yes, "MOUZ");
  assert.equal(no, "100 Thieves");
}

{
  const [yes, no] = kalshiOutcomePair({
    yes_sub_title: "Tiger Woods",
  });
  assert.equal(yes, "Tiger Woods");
  assert.equal(no, "Not Tiger Woods");
}

// Kalshi NFL moneylines stamp yes_sub_title === no_sub_title ("Miami"/"Miami").
{
  const [yes, no] = kalshiOutcomePair({
    ticker: "KXNFLGAME-26DEC06MIADEN-MIA",
    title: "Miami wins",
    yes_sub_title: "Miami",
    no_sub_title: "Miami",
    eventTitle: "Miami vs Denver MIA vs DEN (Dec 6)",
  });
  assert.equal(yes, "Miami");
  assert.equal(no, "Denver");
  assert.notEqual(yes, no);
}

{
  const [yes, no] = kalshiOutcomePair({
    ticker: "KXNFLGAME-26DEC06MIADEN-DEN",
    title: "Denver wins",
    yes_sub_title: "Denver",
    no_sub_title: "Denver",
    eventTitle: "Miami vs Denver MIA vs DEN (Dec 6)",
  });
  assert.equal(yes, "Denver");
  assert.equal(no, "Miami");
}

{
  const market = crossVenueSummaryMarketFromParts({
    venue: "kalshi",
    kalshiMeta: {
      ticker: "KXNFLGAME-26DEC06MIADEN-MIA",
      title: "Miami wins",
      yes_sub_title: "Miami",
      no_sub_title: "Miami",
      eventTitle: "Miami vs Denver MIA vs DEN (Dec 6)",
      last_price_dollars: 0.09,
      yes_bid_dollars: 0.08,
      yes_ask_dollars: 0.1,
      status: "active",
    },
  });
  assert.deepEqual(market.outcomes, ["Miami", "Denver"]);
}

{
  const market = crossVenueSummaryMarketFromParts({
    venue: "kalshi",
    kalshiMeta: {
      ticker: "KXCS2-MOUZ",
      title: "MOUZ vs 100 Thieves",
      yes_sub_title: "Yes",
      no_sub_title: "No",
      outcomes: ["MOUZ", "100 Thieves"],
      eventTitle: "MOUZ vs 100 Thieves BO3",
      last_price_dollars: 0.7,
      yes_bid_dollars: 0.69,
      yes_ask_dollars: 0.71,
      status: "active",
    },
  });
  assert.deepEqual(market.outcomes, ["MOUZ", "100 Thieves"]);
}

{
  const poly = crossVenueSummaryMarketFromParts({
    venue: "polymarket",
    polyPick: {
      title: "MOUZ vs 100 Thieves",
      conditionId: "0xabc",
      outcomes: ["100 Thieves", "MOUZ"],
      prices: [0.3, 0.7],
      bestBid: 0.29,
      bestAsk: 0.31,
      status: "open",
    },
  });
  const { market, status } = alignPolymarketSummaryToPrimary(poly, "MOUZ");
  assert.equal(status, "aligned");
  assert.equal(market.firstOutcome, "MOUZ");
  assert.equal(market.secondOutcome, "100 Thieves");
  assert.equal(market.prices[0], 0.7);
  assert.equal(market.prices[1], 0.3);
  // Bid/ask invert around the flipped primary.
  assert.ok(Math.abs(market.bestBid - (1 - 0.31)) < 1e-9);
  assert.ok(Math.abs(market.bestAsk - (1 - 0.29)) < 1e-9);
}

{
  const poly = crossVenueSummaryMarketFromParts({
    venue: "polymarket",
    polyPick: {
      title: "Will X happen?",
      conditionId: "0xdef",
      outcomes: ["Yes", "No"],
      prices: [0.4, 0.6],
      status: "open",
    },
  });
  const { status } = alignPolymarketSummaryToPrimary(poly, "MOUZ");
  assert.equal(status, "ambiguous");
}

{
  const flipped = flipSummaryMarketSides({
    venue: "polymarket",
    firstOutcome: "Yes",
    secondOutcome: "No",
    outcomes: ["Yes", "No"],
    prices: [0.4, 0.6],
    bestBid: 0.39,
    bestAsk: 0.41,
  });
  assert.deepEqual(flipped.outcomes, ["No", "Yes"]);
  assert.equal(flipped.prices[0], 0.6);
}

assert.equal(
  primaryOutcomeLabelForAlign({
    sourceVenue: "kalshi",
    seed: { yesSubtitle: "MOUZ", yes_sub_title: "Yes" },
  }),
  "MOUZ",
);

// Kalshi city / "… wins" must map onto Polymarket nicknames via event teams
// (nfl-chi-mia: Gamma ["Bears","Dolphins"], Kalshi YES "Miami" / "Miami wins").
{
  const teams = [
    { name: "Chicago Bears", alias: "Bears" },
    { name: "Miami Dolphins", alias: "Dolphins" },
  ];
  assert.equal(outcomeIndexForPrimaryLabel(["Bears", "Dolphins"], "Miami wins", teams), 1);
  assert.equal(outcomeIndexForPrimaryLabel(["Bears", "Dolphins"], "Miami", teams), 1);
  assert.equal(outcomeIndexForPrimaryLabel(["Bears", "Dolphins"], "Dolphins", teams), 1);
  assert.equal(outcomeIndexForPrimaryLabel(["Bears", "Dolphins"], "Bears", teams), 0);
  assert.equal(outcomeIndexForPrimaryLabel(["Bears", "Dolphins"], "Miami wins", []), -1);

  const poly = crossVenueSummaryMarketFromParts({
    venue: "polymarket",
    polyPick: {
      title: "Bears vs. Dolphins",
      conditionId: "0xchi-mia",
      outcomes: ["Bears", "Dolphins"],
      prices: [0.55, 0.45],
      teams,
      status: "open",
    },
  });
  const { market, status } = alignPolymarketSummaryToPrimary(poly, "Miami wins");
  assert.equal(status, "aligned");
  assert.equal(market.firstOutcome, "Dolphins");
  assert.equal(market.secondOutcome, "Bears");
  assert.equal(market.prices[0], 0.45);
}

assert.equal(
  primaryOutcomeLabelForAlign({
    sourceVenue: "kalshi",
    seed: { yesSubtitle: "Miami", title: "Miami wins" },
    polyOutcome: { outcome: "Dolphins", tokenId: "t-dolphins" },
  }),
  "Dolphins",
);

// Furia vs Natus: Gamma may reorder outcomes on reload — prefer persisted primary.
{
  assert.equal(
    persistedPolymarketPrimaryLabel({
      firstOutcome: "FURIA",
      outcomes: ["Natus Vincere", "FURIA"],
    }),
    "FURIA",
  );
  assert.equal(
    persistedPolymarketPrimaryLabel({
      polyOutcome: "FURIA",
      outcomes: ["Natus Vincere", "FURIA"],
    }),
    "FURIA",
  );
  assert.equal(
    persistedPolymarketPrimaryLabel({
      outcomes: ["FURIA", "Natus Vincere"],
    }),
    "FURIA",
  );

  // Hydrate as if Gamma returned Natus first after the user had FURIA primary.
  const fromGamma = crossVenueSummaryMarketFromParts({
    venue: "polymarket",
    polyPick: {
      title: "Counter-Strike: FURIA vs Natus Vincere (BO3)",
      conditionId: "0xfuria-natus",
      outcomes: ["Natus Vincere", "FURIA"],
      prices: [0.42, 0.58],
      bestBid: 0.41,
      bestAsk: 0.43,
      firstOutcome: "FURIA",
      status: "open",
    },
  });
  assert.equal(fromGamma.firstOutcome, "FURIA");
  assert.equal(fromGamma.secondOutcome, "Natus Vincere");
  assert.equal(fromGamma.prices[0], 0.58);
  assert.equal(fromGamma.prices[1], 0.42);

  const aligned = applyPersistedPolymarketPrimary(
    crossVenueSummaryMarketFromParts({
      venue: "polymarket",
      polyPick: {
        title: "Counter-Strike: FURIA vs Natus Vincere (BO3)",
        conditionId: "0xfuria-natus",
        outcomes: ["Natus Vincere", "FURIA"],
        prices: [0.42, 0.58],
        status: "open",
      },
    }),
    { polyOutcome: "FURIA", outcomes: ["FURIA", "Natus Vincere"] },
  );
  assert.equal(aligned.firstOutcome, "FURIA");
  assert.equal(aligned.secondOutcome, "Natus Vincere");

  // Canvas reload: stamped first_outcome + pull.outcome must win over a flipped row.
  const stamped = summaryRowFromMarket(fromGamma);
  assert.equal(stamped.first_outcome, "FURIA");
  const reloaded = marketFromSummarySheet({
    title: "Polymarket · FURIA vs Natus",
    records: [
      {
        ...stamped,
        // Simulate a bad rewrite that put Natus first in the row labels.
        first_outcome: "Natus Vincere",
        second_outcome: "FURIA",
        price: 0.42,
        last_price: 0.42,
      },
    ],
    pull: {
      venue: "polymarket",
      chartView: "market-summary",
      conditionId: "0xfuria-natus",
      outcome: "FURIA",
      quoteOutcome: "FURIA",
    },
    enrichment: {
      operation: "relatedMarketSummary",
      detail: { polyOutcome: "FURIA" },
    },
  });
  assert.equal(reloaded.firstOutcome, "FURIA");
  assert.equal(reloaded.secondOutcome, "Natus Vincere");
}

console.log("crossVenueOutcomeAlign.node.test.js: ok");
