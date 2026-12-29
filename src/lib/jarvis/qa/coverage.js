import { familyCapabilityIds, listCheckpointCapabilities, assertRegistryIntegrity } from "../contract/index.js";
import { buildCapabilityInventory } from "../inventory/buildInventory.js";
import { JARVIS_QA_BASELINE } from "./baseline.js";
import { evaluateAllGates, weatherFixtureIntegrity } from "./gates.js";
import { evaluateSecurityCases } from "./security.js";
import { evaluateProductRegressions } from "./product-regressions.js";
import { capabilityExecutionState } from "./invoke.js";
import { fail, pass, summarizeStatuses } from "./status.js";

function honestyChecks() {
  const rows = [];
  const inventory = buildCapabilityInventory();
  const implemented = inventory.items.filter(
    (item) => item.jarvisStatus === "implemented" || item.jarvisStatus === "done",
  );
  rows.push({
    id: "honesty.inventory",
    ...(implemented.length === 0
      ? pass("No inventory row is marked implemented")
      : fail("Inventory marked unimplemented capabilities as implemented")),
  });

  const records = listCheckpointCapabilities();
  try {
    assertRegistryIntegrity(records);
    const wired = records.filter((record) => record.availability === "jarvis_wired");
    rows.push({
      id: "honesty.registry",
      ...(wired.length === 0
        ? pass("Checkpoint registry remains contract-only")
        : fail("Checkpoint registry unexpectedly contains jarvis_wired records")),
    });
  } catch (error) {
    rows.push({ id: "honesty.registry", ...fail(error.message) });
  }

  const families = familyCapabilityIds().map((id) => {
    const state = capabilityExecutionState(id);
    return {
      id: `capability.${id}`,
      capabilityId: id,
      status: state.wired ? "fail" : "pending",
      reason: state.wired
        ? "Capability is wired; coverage requires executor evidence before pass"
        : state.reason,
    };
  });

  return { rows, families };
}

function forbidFalsePass(rows) {
  const falsePasses = [];
  for (const row of rows) {
    if (row.status === "pass" && row.unimplementedPass) falsePasses.push(row.id);
  }
  return falsePasses;
}

export async function runQaCoverage() {
  const honesty = honestyChecks();
  const fixture = weatherFixtureIntegrity();
  const gates = evaluateAllGates();
  const security = await evaluateSecurityCases();
  const product = evaluateProductRegressions();

  const fixtureRow = { id: "fixture.weather-calibration-oracle", ...fixture };
  const gateFalsePass = gates.filter((gate) => gate.status === "pass");
  const honestyGate = gateFalsePass.length
    ? fail("A section 13 gate was marked pass without executor evidence", {
        id: "honesty.gates-not-false-pass",
        gates: gateFalsePass.map((gate) => gate.id),
      })
    : pass("No section 13 gate is marked pass while capabilities remain unwired", {
        id: "honesty.gates-not-false-pass",
      });

  const securityRuntimeFalsePass = security.runtime.filter((row) => row.status === "pass");
  const honestySecurity = securityRuntimeFalsePass.length
    ? fail("A runtime security case passed without a wired executor", {
        id: "honesty.security-runtime-not-false-pass",
      })
    : pass("Runtime security cases stay pending until executors exist", {
        id: "honesty.security-runtime-not-false-pass",
      });

  const allRows = [
    ...honesty.rows,
    honestyGate,
    honestySecurity,
    fixtureRow,
    ...gates,
    ...security.contract,
    ...security.runtime,
    ...product,
    ...honesty.families,
  ];

  const falsePasses = forbidFalsePass(allRows);
  const summary = summarizeStatuses(allRows.filter((row) => ["pass", "fail", "pending"].includes(row.status)));

  return {
    schemaVersion: "1.0.0",
    checkpoint: "architecture-1",
    branchBase: "cursor/jarvis-full-platform",
    honesty:
      "Unimplemented Jarvis capabilities are pending. Fixture oracles and contract checks may pass. Gates do not pass without wired executors.",
    baseline: JARVIS_QA_BASELINE,
    summary,
    falsePasses,
    gates,
    security,
    product,
    families: honesty.families,
    honestyChecks: [...honesty.rows, honestyGate, honestySecurity, fixtureRow],
    rows: allRows,
  };
}
