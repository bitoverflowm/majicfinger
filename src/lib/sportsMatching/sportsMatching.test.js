import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  expandCrossVenueSportsQueries,
  expandSportsSearchQueries,
  canonicalSportsMarketLabel,
  resolveParticipant,
  resolveSportsSearchQuery,
  verifyCrossVenueSportsCandidate,
  getSportsDictionaryIndex,
  resetSportsDictionaryCache,
} from "@/lib/sportsMatching";

resetSportsDictionaryCache();
const index = getSportsDictionaryIndex();

describe("sports name matching acceptance", () => {
  it("resolves Kalshi New York G to Giants (and not Jets)", () => {
    const result = resolveParticipant({
      competitionId: "nfl",
      venue: "kalshi",
      text: "New York G",
      index,
    });
    assert.equal(result.status, "resolved");
    assert.equal(result.participant?.id, "nfl:nyg");
    assert.equal(result.participant?.displayName, "New York Giants");
    assert.equal(result.participant?.venues?.polymarket?.alias, "Giants");
  });

  it("resolves Polymarket Giants back to Kalshi New York G names", () => {
    const result = resolveParticipant({
      competitionId: "nfl",
      venue: "polymarket",
      venueId: 100034,
      index,
    });
    assert.equal(result.status, "resolved");
    assert.equal(result.participant?.id, "nfl:nyg");
    assert.equal(result.participant?.venues?.kalshi?.name, "New York G");

    const queries = expandCrossVenueSportsQueries(
      {
        seriesTicker: "KXNFLGAME",
        title: "New York Giants vs Dallas Cowboys",
        yesSubtitle: "Giants",
      },
      { sourceVenue: "polymarket", destVenue: "kalshi", index },
    );
    assert.ok(queries.queries.some((q) => /new york g|nyg|giants/i.test(q)));
  });

  it("never silently resolves ambiguous New York to Giants or Jets", () => {
    const result = resolveParticipant({
      competitionId: "nfl",
      text: "New York",
      index,
    });
    assert.equal(result.status, "ambiguous");
    assert.equal(result.participant, null);
    const ids = new Set((result.candidates || []).map((row) => row.id));
    assert.ok(ids.has("nfl:nyg"));
    assert.ok(ids.has("nfl:nyj"));

    const search = resolveSportsSearchQuery("New York", { competitionId: "nfl", index });
    assert.equal(search.status, "ambiguous");
    assert.equal(search.participant, null);

    const verified = verifyCrossVenueSportsCandidate({
      sourceMarket: {
        seriesTicker: "KXNFLGAME",
        title: "New York wins",
        yesSubtitle: "New York",
      },
      sourceVenue: "kalshi",
      candidateMarket: {
        title: "Giants vs Cowboys",
        sport: "nfl",
      },
      candidateVenue: "polymarket",
      index,
    });
    assert.equal(verified.ok, false);
    assert.equal(verified.ambiguous, true);
  });

  it("resolves a soccer club (Arsenal) across venues", () => {
    const result = resolveParticipant({
      competitionId: "epl",
      text: "Gunners",
      index,
    });
    assert.equal(result.status, "resolved");
    assert.equal(result.participant?.id, "epl:ars");
    assert.equal(result.participant?.displayName, "Arsenal FC");
    assert.ok(result.participant?.venues?.polymarket?.teamId);
    assert.ok(result.participant?.venues?.kalshi?.structuredTargetId);

    const expanded = expandSportsSearchQueries("Gunners", { index });
    assert.equal(expanded.displayName, "Arsenal FC");
    assert.ok(expanded.queries.some((q) => /arsenal/i.test(q)));
  });

  it("resolves an individual competitor (Djokovic)", () => {
    const result = resolveParticipant({
      competitionId: "atp",
      text: "Djokovic",
      index,
    });
    assert.equal(result.status, "resolved");
    assert.equal(result.participant?.id, "atp:djokovi");
    assert.equal(result.participant?.kind, "individual");
    assert.equal(result.participant?.displayName, "Novak Djokovic");
  });

  it("canonical War Room / Explore labels prefer dictionary names", () => {
    const label = canonicalSportsMarketLabel(
      {
        seriesTicker: "KXNFLGAME",
        title: "NYG vs DAL",
        yesSubtitle: "New York G",
        noSubtitle: "Dallas",
      },
      { venue: "kalshi", index },
    );
    assert.equal(label.canonical, true);
    assert.match(label.label, /New York Giants/i);
  });
});
