import test from "node:test";
import assert from "node:assert/strict";
import { extractProductControls } from "./extractProductControls.js";
import { evaluateParityGate } from "./gate.js";
import { extractIntegrationsFromConfig, extractObjectKeys, extractRegisterToolNames } from "./parseSource.js";
import { readRepoFile } from "./repo.js";
import { listRegisteredCapabilities } from "../contract/registry.js";
import { buildCapabilityInventory } from "../inventory/buildInventory.js";
import { renderCapabilityJson, renderCapabilityMarkdown } from "../inventory/renderDocs.js";
import { evaluateCapabilitySuccess, ParityExecutionError } from "./execution.js";
import { inspectBehavioralCoverage } from "./behavioralCoverage.js";

test("extractor reads integrations from integrationsConfig, not a copied list", () => {
  const parsed = extractIntegrationsFromConfig(readRepoFile("src/components/integrationsView/integrationsConfig.js"));
  assert.ok(parsed.some((item) => item.id === "polymarket" && item.live));
  assert.ok(parsed.some((item) => item.id === "coinGecko" && !item.live));
  const controls = extractProductControls();
  assert.equal(controls.filter((item) => item.kind === "integration").length, parsed.length);
});

test("extractor reads MCP tools from createServer registerTool calls", () => {
  const tools = extractRegisterToolNames(readRepoFile("src/lib/mcp/createServer.js"));
  assert.ok(tools.length >= 1);
  assert.ok(tools.includes("prepare_full_pull"));
});

test("holder panel keys are top-level HOLDER_PANELS ids", () => {
  const keys = extractObjectKeys(readRepoFile("src/components/terminals/holder/holderPanels.jsx"), "HOLDER_PANELS");
  assert.ok(keys.includes("market.holders"));
  assert.ok(keys.includes("trader.positions"));
  assert.equal(keys.includes("title"), false);
});

test("current registry binds product controls to wired executors with current fingerprints", () => {
  const controls = extractProductControls();
  const byId = new Map(controls.map((control) => [control.id, control]));
  const seen = new Set();
  for (const record of listRegisteredCapabilities()) {
    assert.equal(record.availability, "jarvis_wired");
    assert.ok(record.executor);
    for (const binding of record.productBindings) {
      const control = byId.get(binding.controlId);
      assert.ok(control, binding.controlId);
      assert.equal(binding.fingerprint, control.fingerprint);
      assert.equal(binding.source, control.source);
      seen.add(binding.controlId);
    }
  }
  assert.equal(seen.size, controls.length);
});

test("parity gate reports missing bindings when the registry is emptied", () => {
  const inventory = buildCapabilityInventory();
  const registry = listRegisteredCapabilities().map((record) => ({ ...record, productBindings: [] }));
  const result = evaluateParityGate({
    inventory,
    registry,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.equal(result.ok, false);
  assert.ok(result.summary.unbound > 0);
  assert.ok(result.failures.some((failure) => failure.code === "missing_binding"));
});

test("parity gate fails when committed docs are stale", () => {
  const inventory = buildCapabilityInventory();
  const result = evaluateParityGate({
    inventory,
    committedJson: "{}\n",
    committedMd: "# stale\n",
  });
  assert.equal(result.ok, false);
  assert.ok(result.summary.staleDocs >= 1);
});

test("parity gate fails when a binding fingerprint is outdated", () => {
  const controls = extractProductControls();
  const inventory = buildCapabilityInventory();
  const registry = listRegisteredCapabilities().map((record, index) =>
    index === 0
      ? {
          ...record,
          productBindings: [
            {
              controlId: controls[0].id,
              source: controls[0].source,
              fingerprint: "deadbeefdeadbeef",
            },
          ],
        }
      : record,
  );
  const result = evaluateParityGate({
    inventory,
    controls,
    registry,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.ok(result.failures.some((failure) => failure.code === "outdated_binding"));
});

test("parity gate fails when permissions or metering metadata are missing", () => {
  const inventory = buildCapabilityInventory();
  const registry = listRegisteredCapabilities().map((record, index) =>
    index === 0 ? { ...record, scopes: [], metering: undefined } : record,
  );
  const result = evaluateParityGate({
    inventory,
    registry,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.ok(result.failures.some((failure) => failure.code === "missing_permissions"));
  assert.ok(result.failures.some((failure) => failure.code === "missing_metering"));
});

test("parity gate fails when a supported capability has no behavioral test", () => {
  const inventory = buildCapabilityInventory();
  const registry = listRegisteredCapabilities().map((record, index) =>
    index === 0
      ? {
          ...record,
          availability: "jarvis_wired",
          executor: "src/lib/jarvis/contract/registry.js",
          tests: [],
        }
      : record,
  );
  const result = evaluateParityGate({
    inventory,
    registry,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.ok(result.failures.some((failure) => failure.code === "missing_execution_test"));
});

test("available controls bound only after wiring do not fail as unbound", () => {
  const inventory = buildCapabilityInventory();
  const result = evaluateParityGate({
    inventory,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.equal(result.summary.unbound, 0);
  const rain = result.failures.filter((failure) => failure.controlId === "warroom.overlay.weather.rain");
  assert.equal(rain.some((failure) => failure.code === "available_without_executor"), false);
});

test("available control bound to a contract-only capability fails as not wired", () => {
  const controls = extractProductControls();
  const available = controls.find((control) => control.productStatus === "product_present");
  const inventory = buildCapabilityInventory();
  const registry = listRegisteredCapabilities().map((record, index) =>
    index === 0
      ? {
          ...record,
          availability: "contract_only",
          executor: null,
          productBindings: [
            { controlId: available.id, source: available.source, fingerprint: available.fingerprint },
          ],
        }
      : {
          ...record,
          productBindings: (record.productBindings || []).filter((binding) => binding.controlId !== available.id),
        },
  );
  const result = evaluateParityGate({
    inventory,
    controls,
    registry,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.ok(result.failures.some((failure) => failure.code === "available_capability_not_wired"));
});

test("a test file that only mentions a capability id is not behavioral coverage", () => {
  const coverage = inspectBehavioralCoverage({
    capability: { id: "charts.update_text", availability: "jarvis_wired", executor: "src/lib/jarvis/contract/registry.js" },
    control: { id: "chart.text.title", family: "charts", kind: "chart_text" },
    testPath: "src/lib/jarvis/parity/fixtures/mention-only.test.js",
  });
  assert.equal(coverage.ok, false);
  assert.equal(coverage.code, "mention_only_test");
});

test("wired capability with a mention-only test fails the gate", () => {
  const controls = extractProductControls();
  const available = controls.find((control) => control.id === "chart.text.title");
  const inventory = buildCapabilityInventory();
  const registry = listRegisteredCapabilities().map((record, index) =>
    index === 0
      ? {
          ...record,
          id: "charts.update_text",
          family: "charts",
          availability: "jarvis_wired",
          executor: "src/lib/jarvis/contract/registry.js",
          tests: ["src/lib/jarvis/parity/fixtures/mention-only.test.js"],
          productBindings: [
            { controlId: available.id, source: available.source, fingerprint: available.fingerprint },
          ],
        }
      : record,
  );
  const result = evaluateParityGate({
    inventory,
    controls,
    registry,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.ok(result.failures.some((failure) => failure.code === "mention_only_test"));
});

test("an execution test without authorization, metering, or readback is not coverage", () => {
  const coverage = inspectBehavioralCoverage({
    capability: { id: "charts.update_text", availability: "jarvis_wired", executor: "src/lib/jarvis/contract/registry.js" },
    control: { id: "chart.text.title", family: "charts", kind: "chart_text" },
    testPath: "src/lib/jarvis/parity/fixtures/incomplete-execution.test.js",
  });
  assert.equal(coverage.ok, false);
  assert.equal(coverage.code, "missing_execution_test");
});

test("a UI success test without client acknowledgment is not coverage", () => {
  const coverage = inspectBehavioralCoverage({
    capability: {
      id: "terminal.open",
      availability: "jarvis_wired",
      executor: "src/lib/jarvis/contract/registry.js",
      sideEffect: "view",
      usageCategory: "ui",
    },
    control: { id: "shell.war-room", family: "terminal", kind: "shell" },
    testPath: "src/lib/jarvis/parity/fixtures/ui-success-without-ack.test.js",
  });
  assert.equal(coverage.ok, false);
  assert.equal(coverage.code, "missing_execution_test");
  assert.equal(coverage.details?.uiRequired, true);
  assert.equal(coverage.details?.uiAck, false);
});

test("unwired capability cannot report success", () => {
  const capability = {
    ...listRegisteredCapabilities()[0],
    availability: "contract_only",
    executor: null,
  };
  assert.throws(
    () =>
      evaluateCapabilitySuccess({
        capability,
        control: { id: "chart.text.title", family: "charts", kind: "chart_text" },
        result: { status: "success", operationId: "op-unwired-1" },
        authorization: { checked: true, allowed: true },
        metering: { checked: true, settled: true },
        readback: { checked: true, matched: true },
      }),
    (error) => error instanceof ParityExecutionError && error.code === "unwired_capability",
  );
});

test("UI command success without active-client acknowledgment fails", () => {
  assert.throws(
    () =>
      evaluateCapabilitySuccess({
        capability: {
          id: "terminal.open",
          availability: "jarvis_wired",
          executor: "src/lib/jarvis/contract/registry.js",
          sideEffect: "view",
          usageCategory: "ui",
        },
        control: { id: "shell.war-room", family: "terminal", kind: "shell" },
        result: { status: "success", operationId: "op-ui-1" },
        authorization: { checked: true, allowed: true },
        metering: { checked: true, settled: true },
        readback: { checked: true, matched: true },
      }),
    (error) => error instanceof ParityExecutionError && error.code === "missing_ui_ack",
  );
});

test("UI command with a failed client acknowledgment cannot succeed", () => {
  assert.throws(
    () =>
      evaluateCapabilitySuccess({
        capability: {
          id: "terminal.open",
          availability: "jarvis_wired",
          executor: "src/lib/jarvis/contract/registry.js",
          sideEffect: "view",
          usageCategory: "ui",
        },
        control: { id: "shell.war-room", family: "terminal", kind: "shell" },
        result: { status: "success", operationId: "op-ui-2" },
        authorization: { checked: true, allowed: true },
        metering: { checked: true, settled: true },
        readback: { checked: true, matched: true },
        uiAck: { type: "ui.ack", applied: false, clientId: "client-1", commandId: "op-ui-2" },
      }),
    (error) => error instanceof ParityExecutionError && error.code === "missing_ui_ack",
  );
});

test("execution success without metering proof fails", () => {
  assert.throws(
    () =>
      evaluateCapabilitySuccess({
        capability: {
          id: "charts.update_text",
          availability: "jarvis_wired",
          executor: "src/lib/jarvis/contract/registry.js",
          sideEffect: "workspace",
          usageCategory: "compose",
        },
        control: { id: "chart.text.title", family: "charts", kind: "chart_text" },
        result: { status: "success", operationId: "op-chart-2" },
        authorization: { checked: true, allowed: true },
        metering: { checked: false },
        readback: { checked: true, matched: true },
      }),
    (error) => error instanceof ParityExecutionError && error.code === "missing_metering_proof",
  );
});

test("execution success without actual state readback fails", () => {
  assert.throws(
    () =>
      evaluateCapabilitySuccess({
        capability: {
          id: "charts.update_text",
          availability: "jarvis_wired",
          executor: "src/lib/jarvis/contract/registry.js",
          sideEffect: "workspace",
          usageCategory: "compose",
        },
        control: { id: "chart.text.title", family: "charts", kind: "chart_text" },
        result: { status: "success", operationId: "op-chart-3" },
        authorization: { checked: true, allowed: true },
        metering: { checked: true, settled: true },
        readback: { checked: true, matched: false },
      }),
    (error) => error instanceof ParityExecutionError && error.code === "missing_state_readback",
  );
});

test("execution success requires authorization, metering, and state readback", () => {
  const capability = {
    id: "charts.update_text",
    availability: "jarvis_wired",
    executor: "src/lib/jarvis/contract/registry.js",
    sideEffect: "workspace",
    usageCategory: "compose",
  };
  assert.throws(
    () =>
      evaluateCapabilitySuccess({
        capability,
        control: { id: "chart.text.title", family: "charts", kind: "chart_text" },
        result: { status: "success", operationId: "op-chart-1" },
        authorization: { checked: false },
        metering: { checked: true, settled: true },
        readback: { checked: true, matched: true },
      }),
    (error) => error instanceof ParityExecutionError && error.code === "missing_authorization",
  );
});
