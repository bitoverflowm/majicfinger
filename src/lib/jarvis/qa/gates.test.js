import test from "node:test";
import assert from "node:assert/strict";
import { SECTION_13_GATES, evaluateAllGates, weatherFixtureIntegrity } from "./gates.js";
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

test("local section 13 stories pass or stay pending with a recorded reason", async () => {
  const results = await evaluateAllGates();
  const byGate = Object.fromEntries(results.map((row) => [row.gate, row]));
  for (const gateNumber of [2, 3, 4, 5, 6, 9, 10]) {
    assert.equal(byGate[gateNumber].status, "pass", byGate[gateNumber].reason || byGate[gateNumber].detail);
    assert.equal(byGate[gateNumber].storyEvidence, true);
  }
  for (const gateNumber of [1, 7, 8, 11]) {
    assert.equal(byGate[gateNumber].status, "pending", byGate[gateNumber].reason || byGate[gateNumber].detail);
    assert.ok(byGate[gateNumber].reason);
    assert.ok(byGate[gateNumber].command, `gate ${gateNumber} must record the remaining command`);
  }
});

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
