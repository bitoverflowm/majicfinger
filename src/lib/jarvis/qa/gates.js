import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { familyCapabilityIds } from "../contract/families.js";
import { allRequiredCapabilitiesWired } from "./invoke.js";
import { fail, pass, pending } from "./status.js";
import { weatherCalibrationOracle } from "./oracle.js";
import { runGateStory } from "./stories.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function loadFixture(name) {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8"));
}

/**
 * Section 13 mandatory gates encoded against the published Jarvis contract.
 * Behavioral execution stays pending until the required capabilities are wired.
 */
export const SECTION_13_GATES = Object.freeze([
  {
    id: "gate-1-live-sports",
    gate: 1,
    title: "Live sports fixture, moneyline, live dataset, chart, alert, persist",
    requiredCapabilities: [
      "research.search_events",
      "research.search_markets",
      "datasets.attach_live",
      "charts.create",
      "charts.update_text",
      "alerts.create",
      "workspace.open",
    ],
    fixture: "sports-live.json",
    expected: loadFixture("sports-live.json").expected,
  },
  {
    id: "gate-2-weather-calibration",
    gate: 2,
    title: "Reproducible weather calibration Brier 0.090625 on 4/5 scored events",
    requiredCapabilities: [
      "data.sample",
      "data.aggregate",
      "sheets.create",
      "charts.create",
      "workspace.read",
    ],
    fixture: "weather-calibration.json",
    expected: loadFixture("weather-calibration.json").expected,
  },
  {
    id: "gate-3-full-history-export",
    gate: 3,
    title: "Full history CSV beyond preview/sheet caps, unauthorized export denied",
    requiredCapabilities: [
      "data.estimate_query",
      "data.materialize",
      "data.continue",
      "data.export",
      "exports.create",
      "exports.download",
    ],
    fixture: "history-export.json",
    expected: loadFixture("history-export.json").expected,
  },
  {
    id: "gate-4-chart-exhaustiveness",
    gate: 4,
    title: "Every chart type and persisted style/mapping/text field",
    requiredCapabilities: [
      "charts.create",
      "charts.read",
      "charts.update_config",
      "charts.update_style",
      "charts.update_mapping",
      "charts.update_text",
      "charts.change_type",
      "charts.resize",
    ],
    expected: { noSampleFallback: true, undoOneMutation: true },
  },
  {
    id: "gate-5-sheet-workspace",
    gate: 5,
    title: "Workspace, tabs, sheets, formulas, live, export, revision conflicts",
    requiredCapabilities: [
      "workspace.create",
      "workspace.open",
      "workspace.rename",
      "workspace.duplicate",
      "tabs.create",
      "sheets.create",
      "sheets.formula",
      "sheets.filter",
      "sheets.sort",
      "datasets.attach_live",
      "datasets.stop",
      "data.export",
    ],
    expected: { revisionConflictSafe: true, priorSaveBugsAbsent: true },
  },
  {
    id: "gate-6-every-terminal",
    gate: 6,
    title: "War Room, Holders, Markets, Compare, Social Signals real controls",
    requiredCapabilities: [
      "terminal.open",
      "terminal.read_state",
      "terminal.apply_controls",
      "map.set_view",
      "map.set_projection",
      "map.set_filters",
      "map.toggle_supported_layer",
    ],
    expected: { rainRadarHonestUnavailable: true, noFakeOsint: true },
  },
  {
    id: "gate-7-voice-ux",
    gate: 7,
    title: "Voice and text UX, barge-in, reconnect, confirmation, panel layout",
    requiredCapabilities: ["tool.discover", "workspace.read"],
    expected: { textFallback: true, noDuplicateCharges: true, noPrivateReasoning: true },
    environmentPending:
      "No browser mic fixture runner or Playwright harness is published on this checkpoint. Voice smoke stays pending.",
  },
  {
    id: "gate-8-async-worker-alerts",
    gate: 8,
    title: "Worker claim, lease, replay, exactly-once alerts, restart durability",
    requiredCapabilities: ["watch.create", "watch.pause", "watch.resume", "alerts.create", "alerts.pause"],
    expected: { exactlyOnce: true, noModelCostEveryTick: true },
  },
  {
    id: "gate-9-metering-security",
    gate: 9,
    title: "Metering, forged ids, injection, unauthorized export, signed-out denial",
    requiredCapabilities: [
      "data.export",
      "exports.download",
      "publish.publish",
      "workspace.read",
    ],
    expected: { cannotOverdraw: true, signedOutDenied: true, tenantIsolation: true },
  },
  {
    id: "gate-10-publish-export",
    gate: 10,
    title: "Publish/export preview, deny/expiry, no live public posting",
    requiredCapabilities: [
      "publish.preview",
      "publish.publish",
      "publish.unpublish",
      "exports.preview",
      "exports.create",
    ],
    expected: { noLivePublish: true, xCronRemainsPaused: true },
  },
  {
    id: "gate-11-end-to-end-stories",
    gate: 11,
    title: "Comprehensive user stories and coverage audit of every enabled family",
    requiredCapabilities: familyCapabilityIds(),
    expected: { omittedCapabilitiesClassified: true, noFalseComplete: true },
  },
]);

export async function evaluateGate(gate, context = {}) {
  const wiring = allRequiredCapabilitiesWired(gate.requiredCapabilities);
  if (!wiring.wired) {
    return pending(wiring.reason, {
      id: gate.id,
      gate: gate.gate,
      title: gate.title,
      requiredCapabilities: gate.requiredCapabilities,
      missingCapabilities: wiring.missing.map((item) => item.capabilityId),
    });
  }
  if (gate.id === "gate-2-weather-calibration") {
    const fixture = loadFixture("weather-calibration.json");
    const oracle = weatherCalibrationOracle(fixture);
    if (oracle.meanBrier !== fixture.expected.meanBrier || oracle.scored !== fixture.expected.scored) {
      return fail("Weather fixture oracle drifted from the published expected Brier", {
        id: gate.id,
        oracle,
      });
    }
  }
  try {
    const story = await runGateStory(gate, context);
    return {
      id: gate.id,
      gate: gate.gate,
      title: gate.title,
      requiredCapabilities: gate.requiredCapabilities,
      ...story,
    };
  } catch (error) {
    return fail(error.message || String(error), {
      id: gate.id,
      gate: gate.gate,
      title: gate.title,
      storyEvidence: true,
    });
  }
}

export async function evaluateAllGates() {
  const results = [];
  for (const gate of SECTION_13_GATES) {
    if (gate.gate === 11) continue;
    results.push(await evaluateGate(gate));
  }
  const gate11 = SECTION_13_GATES.find((gate) => gate.gate === 11);
  results.push(await evaluateGate(gate11, { prior: results }));
  return results;
}

export function weatherFixtureIntegrity() {
  const fixture = loadFixture("weather-calibration.json");
  const oracle = weatherCalibrationOracle(fixture);
  const expected = fixture.expected;
  if (oracle.scored !== expected.scored) {
    return fail(`Weather oracle scored ${oracle.scored}, expected ${expected.scored}`);
  }
  if (oracle.excludedMissing !== expected.excludedMissing) {
    return fail(`Weather oracle excluded ${oracle.excludedMissing}, expected ${expected.excludedMissing}`);
  }
  if (Math.abs(oracle.meanBrier - expected.meanBrier) > 1e-12) {
    return fail(`Weather oracle Brier ${oracle.meanBrier}, expected ${expected.meanBrier}`);
  }
  const parents = new Set(fixture.parentEvents.map((event) => event.parentEventId));
  if (parents.size !== 5) {
    return fail("Weather fixture must contain five distinct parent events");
  }
  return pass("Weather fixture oracle is 4/5 scored, mean Brier 0.090625", { oracle });
}
