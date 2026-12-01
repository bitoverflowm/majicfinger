import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  compareResolutionRulesHeuristic,
  crossVenueJoinSheetTitle,
  isPolymarketGammaMarketNumericId,
  normalizePolymarketRulesRef,
  polymarketRulesErrorMessage,
} from "./compareResolutionRules.js";

describe("compareResolutionRulesHeuristic", () => {
  it("flags missing rules", () => {
    const result = compareResolutionRulesHeuristic({ title: "A", rules: "" }, { title: "B", rules: "" });
    assert.equal(result.source, "heuristic");
    assert.ok(result.differences.length);
  });

  it("finds shared terms", () => {
    const result = compareResolutionRulesHeuristic(
      { title: "Fed", rules: "This market resolves yes if the Federal Reserve cuts rates before December according to official sources." },
      { title: "Fed", rules: "Resolves to yes if the Federal Reserve announces a rate cut before December per official sources." },
    );
    assert.ok(result.similarities.length);
    assert.equal(result.source, "heuristic");
  });
});

describe("crossVenueJoinSheetTitle", () => {
  it("prefixes venue and truncates long labels", () => {
    const title = crossVenueJoinSheetTitle(
      "polymarket",
      "Trades",
      "Will the Federal Reserve cut interest rates at the next meeting according to the official statement",
    );
    assert.match(title, /^Polymarket · Trades ·/);
    assert.ok(title.length < 90);
  });
});

describe("normalizePolymarketRulesRef", () => {
  it("rejects War Room / condition ids as Gamma market id", () => {
    assert.equal(isPolymarketGammaMarketNumericId("polymarket:0xabc"), false);
    assert.equal(isPolymarketGammaMarketNumericId("0xabc"), false);
    assert.equal(isPolymarketGammaMarketNumericId("12345"), true);
    const fromExplore = normalizePolymarketRulesRef({
      id: "polymarket:0xdeadbeef",
      conditionId: "0xdeadbeef",
      slug: "will-someone-win",
      entityId: "polymarket:0xdeadbeef",
    });
    assert.equal(fromExplore.entityId, "");
    assert.equal(fromExplore.conditionId, "0xdeadbeef");
    assert.equal(fromExplore.slug, "will-someone-win");
  });

  it("promotes mis-tagged condition hex from entityId", () => {
    const ref = normalizePolymarketRulesRef({
      entityId: "0xcafe",
      slug: "",
    });
    assert.equal(ref.entityId, "");
    assert.equal(ref.conditionId, "0xcafe");
  });
});

describe("polymarketRulesErrorMessage", () => {
  it("unwraps stringified Gamma validation errors", () => {
    const msg = polymarketRulesErrorMessage({
      message: '{"type":"validation error","error":"id is invalid"}',
    });
    assert.match(msg, /condition id or slug/i);
    assert.doesNotMatch(msg, /\{"type"/);
  });
});
