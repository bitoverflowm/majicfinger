import test from "node:test";
import assert from "node:assert/strict";
import { runQaCoverage } from "./coverage.js";
import { SECTION_13_GATES, weatherFixtureIntegrity } from "./gates.js";
import { JARVIS_QA_BASELINE } from "./baseline.js";
import { familyCapabilityIds } from "../contract/families.js";

test("weather fixture oracle encodes 4/5 scored and mean Brier 0.090625", () => {
  const result = weatherFixtureIntegrity();
  assert.equal(result.status, "pass");
  assert.equal(result.oracle.scored, 4);
  assert.equal(result.oracle.meanBrier, 0.090625);
});

test("coverage harness reports eleven section 13 gates and never marks them pass without story evidence", async () => {
  const report = await runQaCoverage();
  assert.equal(SECTION_13_GATES.length, 11);
  assert.equal(report.gates.length, 11);
  for (const gate of report.gates) {
    if (gate.status === "pass") assert.equal(gate.storyEvidence, true, `${gate.id} passed without story evidence`);
    else assert.equal(gate.status, "pending", gate.reason || gate.detail);
  }
  assert.equal(report.falsePasses.length, 0);
  assert.equal(report.summary.fail, 0);
});

test("every published family capability stays pending until story evidence exists", async () => {
  const report = await runQaCoverage();
  assert.equal(report.families.length, familyCapabilityIds().length);
  for (const family of report.families) {
    assert.equal(family.status, "pending");
  }
});

test("baseline failures stay recorded separately from QA gate results", async () => {
  const report = await runQaCoverage();
  assert.equal(report.baseline.failures.length, JARVIS_QA_BASELINE.failures.length);
  const baselineIds = new Set(report.baseline.failures.map((row) => row.id));
  for (const gate of report.gates) {
    assert.equal(baselineIds.has(gate.id), false);
  }
  assert.ok(baselineIds.has("baseline.test-workspace"));
  assert.ok(baselineIds.has("baseline.jarvis-eval"));
});
