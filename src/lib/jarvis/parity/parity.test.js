import test from "node:test";
import assert from "node:assert/strict";
import { extractProductControls } from "./extractProductControls.js";
import { evaluateParityGate } from "./gate.js";
import { extractIntegrationsFromConfig, extractObjectKeys, extractRegisterToolNames } from "./parseSource.js";
import { readRepoFile } from "./repo.js";
import { listRegisteredCapabilities } from "../contract/registry.js";
import { buildCapabilityInventory } from "../inventory/buildInventory.js";
import { renderCapabilityJson, renderCapabilityMarkdown } from "../inventory/renderDocs.js";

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

test("current registry has no invented product bindings", () => {
  for (const record of listRegisteredCapabilities()) {
    assert.deepEqual(record.productBindings, []);
    assert.notEqual(record.availability, "jarvis_wired");
  }
});

test("parity gate fails honestly while product controls lack Jarvis bindings", () => {
  const inventory = buildCapabilityInventory();
  const result = evaluateParityGate({
    inventory,
    committedJson: renderCapabilityJson(inventory),
    committedMd: renderCapabilityMarkdown(inventory),
  });
  assert.equal(result.ok, false);
  assert.ok(result.summary.unbound > 0);
  assert.equal(result.summary.staleDocs, 0);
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
  assert.ok(result.failures.some((failure) => failure.code === "missing_behavioral_test"));
});
