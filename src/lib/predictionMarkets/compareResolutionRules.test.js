import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  compareResolutionRulesHeuristic,
  crossVenueJoinSheetTitle,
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
