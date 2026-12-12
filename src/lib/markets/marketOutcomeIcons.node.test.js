import assert from "node:assert/strict";
import {
  LYCHEE_DEFAULT_KALSHI_ICON,
  LYCHEE_DEFAULT_POLYMARKET_ICON,
  LYCHEE_NO_OUTCOME_BADGE,
  LYCHEE_YES_OUTCOME_BADGE,
  matchPolymarketTeamForOutcome,
  outcomeAvatarInitial,
  resolveKalshiMarketIconUrl,
  resolveOutcomeIconUrls,
  resolvePolymarketMarketIconUrl,
} from "./marketOutcomeIcons.js";

assert.equal(outcomeAvatarInitial("THE ONE"), "T");
assert.equal(outcomeAvatarInitial("FURIA"), "F");
assert.equal(outcomeAvatarInitial("yes"), "Y");

assert.equal(
  resolvePolymarketMarketIconUrl(
    { icon: "", image: "" },
    { icon: "https://cdn.example/event.png", image: "" },
  ),
  "https://cdn.example/event.png",
);
assert.equal(resolvePolymarketMarketIconUrl({}, {}), LYCHEE_DEFAULT_POLYMARKET_ICON);

assert.equal(
  resolveKalshiMarketIconUrl(
    {
      featured_image_url: "https://cdn.example/featured.webp",
      image_url: "https://cdn.example/series.webp",
      market_details: [
        { market_ticker: "KX-A-MIN", image_url: "https://cdn.example/min.webp" },
        { market_ticker: "KX-A-NE", image_url: "https://cdn.example/ne.webp" },
      ],
    },
    "KX-A-MIN",
  ),
  "https://cdn.example/min.webp",
);
assert.equal(
  resolveKalshiMarketIconUrl({ featured_image_url: "https://cdn.example/featured.webp" }, "MISSING"),
  "https://cdn.example/featured.webp",
);
assert.equal(resolveKalshiMarketIconUrl({}, "KX"), LYCHEE_DEFAULT_KALSHI_ICON);

const teams = [
  { id: 1, name: "Minnesota Vikings", alias: "Vikings", abbreviation: "min", logo: "https://cdn.example/min.png" },
  { id: 2, name: "New England Patriots", alias: "Patriots", abbreviation: "ne", logo: "https://cdn.example/ne.png" },
];
assert.equal(matchPolymarketTeamForOutcome("Vikings", teams)?.id, 1);
assert.equal(matchPolymarketTeamForOutcome("Patriots", teams)?.id, 2);
assert.equal(matchPolymarketTeamForOutcome("THE ONE", teams), null);
assert.equal(matchPolymarketTeamForOutcome("Anything", teams, { teamId: 2 })?.id, 2);
// Never by array position — first team is not assumed for first outcome without a name match.
assert.equal(matchPolymarketTeamForOutcome("Home", teams), null);

const icons = resolveOutcomeIconUrls({
  outcomes: [{ outcome: "Yes" }, { outcome: "No" }, { outcome: "Vikings" }, { outcome: "FURIA" }],
  teams,
});
assert.equal(icons.Yes, LYCHEE_YES_OUTCOME_BADGE);
assert.equal(icons.No, LYCHEE_NO_OUTCOME_BADGE);
assert.equal(icons.Vikings, "https://cdn.example/min.png");
assert.equal(icons.FURIA, undefined);

console.log("marketOutcomeIcons.node.test.js: ok");
