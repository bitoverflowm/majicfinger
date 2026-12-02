import assert from "node:assert/strict";
import {
  normalizeCrossVenueMatch,
  normalizePolymarketManualSuggestion,
} from "./crossVenueMatchNormalize.js";

// Market suggestion with tokens → concrete match.
{
  const match = normalizePolymarketManualSuggestion({
    entity: "market",
    id: "42",
    slug: "texans-vs-steelers-spread",
    conditionId: "0xabc",
    title: "Texans vs. Steelers: Spread",
    raw: {
      clobTokenIds: '["yes-token","no-token"]',
      outcomes: '["Yes","No"]',
      conditionId: "0xabc",
    },
  });
  assert.ok(match);
  assert.equal(match.venue, "polymarket");
  assert.equal(match.conditionId, "0xabc");
  assert.equal(match.slug, "texans-vs-steelers-spread");
}

// Event suggestion expands nested markets (Texans vs Steelers case).
{
  const match = normalizePolymarketManualSuggestion({
    entity: "event",
    id: "9001",
    slug: "nfl-texans-steelers",
    title: "Texans vs. Steelers",
    raw: {
      markets: [
        {
          id: "55",
          slug: "texans-vs-steelers-moneyline",
          conditionId: "0xdef",
          question: "Texans vs. Steelers",
          closed: false,
          clobTokenIds: '["t1","t2"]',
          outcomes: '["Texans","Steelers"]',
        },
      ],
    },
  });
  assert.ok(match, "event suggestion should select nested market");
  assert.equal(match.venue, "polymarket");
  assert.equal(match.conditionId, "0xdef");
  assert.match(String(match.title || ""), /Texans|Steelers/i);
}

// Pick-only market without tokens still normalizes via slug/entityId.
{
  const match = normalizePolymarketManualSuggestion({
    entity: "market",
    id: "77",
    slug: "some-market",
    title: "Some market",
    raw: {},
  });
  assert.ok(match);
  assert.equal(match.slug, "some-market");
}

// Enrich-style normalize with pick remains compatible.
{
  const pickMatch = normalizeCrossVenueMatch("polymarket", {
    pick: {
      id: "market:0xabc",
      kind: "market",
      entityId: "42",
      slug: "texans-vs-steelers-spread",
      title: "Texans vs. Steelers: Spread",
      label: "Texans vs. Steelers: Spread",
      conditionId: "0xabc",
      tokenIds: ["yes-token", "no-token"],
      outcomes: ["Yes", "No"],
    },
  });
  assert.ok(pickMatch);
  assert.equal(pickMatch.conditionId, "0xabc");
}

console.log("kalshiVsPolymarketManualMatch.node.test.js: ok");
