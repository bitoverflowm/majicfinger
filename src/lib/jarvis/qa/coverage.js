import { familyCapabilityIds, listCheckpointCapabilities, listRegisteredCapabilities, assertRegistryIntegrity } from "../contract/index.js";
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
  const falseImplemented = implemented.filter((item) => {
    if (item.jarvisStatus === "done") return true;
    if (item.kind === "registered_capability") return item.availability !== "jarvis_wired" || !item.executor;
    return item.binding?.availability !== "jarvis_wired" || !item.binding?.executor;
  });
  rows.push({
    id: "honesty.inventory",
    ...(falseImplemented.length === 0
      ? pass("Implemented inventory rows have wired executors")
      : fail("Inventory marked unimplemented capabilities as implemented")),
  });

  const checkpoint = listCheckpointCapabilities();
  try {
    assertRegistryIntegrity(checkpoint);
    const wiredCheckpoint = checkpoint.filter((record) => record.availability === "jarvis_wired");
    rows.push({
      id: "honesty.registry",
      ...(wiredCheckpoint.length === 0
        ? pass("Checkpoint registry remains contract-only")
        : fail("Checkpoint registry unexpectedly contains jarvis_wired records")),
    });
  } catch (error) {
    rows.push({ id: "honesty.registry", ...fail(error.message) });
  }

  try {
    const live = listRegisteredCapabilities();
    assertRegistryIntegrity(live);
    rows.push({
      id: "honesty.live-registry",
      ...pass(`Live registry lists ${live.length} capabilities`),
    });
  } catch (error) {
    rows.push({ id: "honesty.live-registry", ...fail(error.message) });
  }

  const families = familyCapabilityIds().map((id) => {
    const state = capabilityExecutionState(id);
    return {
      id: `capability.${id}`,
      capabilityId: id,
      status: "pending",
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
  const gates = await evaluateAllGates();
  const security = await evaluateSecurityCases();
  const product = evaluateProductRegressions();

  const fixtureRow = { id: "fixture.weather-calibration-oracle", ...fixture };
  const gateFalsePass = gates.filter((gate) => gate.status === "pass" && gate.storyEvidence !== true);
  const honestyGate = gateFalsePass.length
    ? fail("A section 13 gate was marked pass without executor evidence", {
        id: "honesty.gates-not-false-pass",
        gates: gateFalsePass.map((gate) => gate.id),
      })
    : pass("No section 13 gate is marked pass without executor evidence", {
        id: "honesty.gates-not-false-pass",
      });

  const securityRuntimeFalsePass = security.runtime.filter(
    (row) => row.status === "pass" && row.resultStatus === "success",
  );
  const honestySecurity = securityRuntimeFalsePass.length
    ? fail("A runtime security case reported success for a denial scenario", {
        id: "honesty.security-runtime-not-false-pass",
      })
    : pass("Runtime security cases do not report false success", {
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
      "A section 13 gate passes only after its local story ran on real executors. Gates that still need a live key, microphone, paid pull, or an unavailable product feature stay pending.",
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
