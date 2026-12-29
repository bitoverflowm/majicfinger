import test from "node:test";
import assert from "node:assert/strict";
import { SECTION_13_GATES, evaluateGate, weatherFixtureIntegrity } from "./gates.js";
import { historyExportRowIds } from "./oracle.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

test("section 13 gate catalog covers gates 1 through 11", () => {
  assert.deepEqual(
    SECTION_13_GATES.map((gate) => gate.gate),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  );
});

for (const gate of SECTION_13_GATES) {
  test(`gate ${gate.gate} ${gate.id} stays pending until the section 13 story is executed`, () => {
    const result = evaluateGate(gate);
    assert.equal(result.status, "pending", result.reason || result.detail);
    assert.ok(result.reason);
  });
}

test("gate 2 fixture rejects post-cutoff prints and missing settlement rows", () => {
  const fixture = JSON.parse(readFileSync(join(fixtureDir, "weather-calibration.json"), "utf8"));
  const later = fixture.parentEvents.filter((event) => event.laterPrint);
  assert.ok(later.length >= 1);
  for (const event of later) {
    assert.ok(event.laterPrint.sourceTime > event.cutoffAt);
    assert.equal(event.laterPrint.probability, 0.95);
  }
  const integrity = weatherFixtureIntegrity();
  assert.equal(integrity.status, "pass");
});

test("gate 3 history fixture exceeds the 5k sheet cap", () => {
  const fixture = JSON.parse(readFileSync(join(fixtureDir, "history-export.json"), "utf8"));
  const ids = historyExportRowIds(fixture);
  assert.equal(ids.length, 5001);
  assert.ok(ids.length > fixture.sheetVisibleCap);
  assert.ok(ids.length > fixture.previewCap);
  assert.equal(new Set(ids).size, ids.length);
});
