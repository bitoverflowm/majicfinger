import assert from "node:assert/strict";
import {
  clipMatchCandidateText,
  extractVsMatchup,
  formatMatchCandidateDate,
  formatMatchCandidateDateTime,
  matchCandidateDisplayParts,
  matchCandidateSeriesLabel,
} from "./matchCandidateDisplay.js";

assert.equal(extractVsMatchup("MOUZ vs 100 Thieves BO3"), "MOUZ vs 100 Thieves BO3");
assert.equal(extractVsMatchup("Utah vs. Denver — Utah wins"), "Utah vs. Denver");
assert.equal(extractVsMatchup("Tiger Woods"), "");
assert.match(clipMatchCandidateText("a ".repeat(80), 40), /…$/);

{
  const parts = matchCandidateDisplayParts("kalshi", {
    title: "MOUZ wins",
    yesSubtitle: "MOUZ",
    noSubtitle: "100 Thieves",
    eventTitle: "MOUZ vs 100 Thieves BO3",
    openTime: "2026-12-01T00:00:00Z",
    closeTime: "2026-12-03T10:00:00Z",
    marketTicker: "KXCS2GAME-MOUZ",
    seriesTicker: "KXCS2GAME",
    seriesTitle: "Counter-Strike",
    rules_primary: "Resolves to the winner of the BO3 map series.",
    gameStartTime: "2026-12-03T18:30:00Z",
  });
  assert.match(parts.title, /MOUZ vs 100 Thieves/i);
  assert.match(parts.matchup, /MOUZ vs 100 Thieves/i);
  assert.equal(parts.outcome, "MOUZ");
  assert.ok(parts.openLabel);
  assert.ok(parts.closeLabel);
  assert.equal(parts.ticker, "KXCS2GAME-MOUZ");
  assert.equal(parts.seriesLabel, "Counter-Strike");
  assert.ok(parts.gameTimeLabel);
  assert.match(parts.criteria, /Resolves to the winner/i);
}

{
  const parts = matchCandidateDisplayParts("polymarket", {
    title: "Counter-Strike: MOUZ vs 100 Thieves - Map 2 Winner",
    eventTitle: "Counter-Strike: MOUZ vs 100 Thieves (BO3) - PGL Major Singapore Stage 3",
    outcomes: ["MOUZ", "100 Thieves"],
    startDate: "2026-12-02T00:00:00Z",
    endDate: "2026-12-03T10:00:00Z",
    slug: "cs2-mouz-vs-100t-map-2",
    eventSlug: "cs2-mouz-vs-100t-pgl-singapore",
    description: "This market resolves based on the winner of Map 2.",
  });
  assert.match(parts.title, /MOUZ vs 100 Thieves/i);
  assert.match(parts.matchup, /vs/i);
  assert.ok(parts.closeLabel || formatMatchCandidateDate(parts.closeMs));
  assert.equal(parts.ticker, "cs2-mouz-vs-100t-map-2");
  assert.ok(parts.seriesLabel);
  assert.match(parts.criteria, /Map 2/i);
}

{
  // Near-duplicate crypto windows: series + clocked open distinguish them.
  const a = matchCandidateDisplayParts("polymarket", {
    title: "Bitcoin Up or Down - 15 minutes",
    eventTitle: "Bitcoin Up or Down - December 5, 3:00PM-3:15PM ET",
    slug: "btc-updown-15m-1764950400",
    eventSlug: "btc-up-or-down-15m",
    openTime: "2026-12-05T20:00:00Z",
    endDate: "2026-12-05T20:15:00Z",
  });
  const b = matchCandidateDisplayParts("polymarket", {
    title: "Bitcoin Up or Down - 15 minutes",
    eventTitle: "Bitcoin Up or Down - December 5, 3:15PM-3:30PM ET",
    slug: "btc-updown-15m-1764951300",
    eventSlug: "btc-up-or-down-15m",
    openTime: "2026-12-05T20:15:00Z",
    endDate: "2026-12-05T20:30:00Z",
  });
  assert.equal(a.seriesLabel, b.seriesLabel);
  assert.equal(a.seriesLabel, "btc-up-or-down-15m");
  assert.notEqual(a.ticker, b.ticker);
  assert.ok(a.gameTimeLabel);
  assert.ok(b.gameTimeLabel);
  assert.notEqual(a.gameTimeLabel, b.gameTimeLabel);
}

assert.equal(
  matchCandidateSeriesLabel("kalshi", { seriesTicker: "KXBTC15M", category: "Crypto" }),
  "KXBTC15M",
);
assert.ok(formatMatchCandidateDateTime("2026-12-05T20:15:00Z").match(/\d/));

console.log("matchCandidateDisplay ok");
