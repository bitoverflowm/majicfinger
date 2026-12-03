import assert from "node:assert/strict";
import {
  extractVsMatchup,
  formatMatchCandidateDate,
  matchCandidateDisplayParts,
} from "./matchCandidateDisplay.js";

assert.equal(extractVsMatchup("MOUZ vs 100 Thieves BO3"), "MOUZ vs 100 Thieves BO3");
assert.equal(extractVsMatchup("Utah vs. Denver — Utah wins"), "Utah vs. Denver");
assert.equal(extractVsMatchup("Tiger Woods"), "");

{
  const parts = matchCandidateDisplayParts("kalshi", {
    title: "MOUZ wins",
    yesSubtitle: "MOUZ",
    noSubtitle: "100 Thieves",
    eventTitle: "MOUZ vs 100 Thieves BO3",
    openTime: "2026-12-01T00:00:00Z",
    closeTime: "2026-12-03T10:00:00Z",
    marketTicker: "KXCS2GAME-MOUZ",
  });
  assert.match(parts.title, /MOUZ vs 100 Thieves/i);
  assert.match(parts.matchup, /MOUZ vs 100 Thieves/i);
  assert.equal(parts.outcome, "MOUZ");
  assert.ok(parts.openLabel);
  assert.ok(parts.closeLabel);
  assert.equal(parts.ticker, "KXCS2GAME-MOUZ");
}

{
  const parts = matchCandidateDisplayParts("polymarket", {
    title: "Counter-Strike: MOUZ vs 100 Thieves - Map 2 Winner",
    eventTitle: "Counter-Strike: MOUZ vs 100 Thieves (BO3) - PGL Major Singapore Stage 3",
    outcomes: ["MOUZ", "100 Thieves"],
    startDate: "2026-12-02T00:00:00Z",
    endDate: "2026-12-03T10:00:00Z",
  });
  assert.match(parts.title, /MOUZ vs 100 Thieves/i);
  assert.match(parts.matchup, /vs/i);
  assert.ok(parts.closeLabel || formatMatchCandidateDate(parts.closeMs));
}

console.log("matchCandidateDisplay ok");
