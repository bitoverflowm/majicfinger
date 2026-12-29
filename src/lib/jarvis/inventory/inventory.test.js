import test from "node:test";
import assert from "node:assert/strict";
import { CHART_TYPES, chartOptions } from "../../chartDesign.js";
import { DATASETS } from "../../mcp/data/flowsCatalog.js";
import { buildCapabilityInventory } from "./buildInventory.js";
import { extractRegisterToolNames } from "../parity/parseSource.js";
import { readRepoFile } from "../parity/repo.js";

test("inventory covers every chart type, mapping field, and option key", () => {
  const inventory = buildCapabilityInventory();
  const ids = new Set(inventory.items.map((item) => item.id));
  for (const chart of CHART_TYPES) {
    assert.ok(ids.has(`chart.type.${chart.id}`), `missing chart ${chart.id}`);
    for (const field of chart.fields || []) {
      assert.ok(ids.has(`chart.field.${chart.id}.${field.key}`), `missing field ${chart.id}.${field.key}`);
    }
    for (const option of chartOptions(chart.id)) {
      assert.ok(ids.has(`chart.option.${chart.id}.${option.key}`), `missing option ${chart.id}.${option.key}`);
    }
  }
  for (const dataset of DATASETS) {
    assert.ok(ids.has(`dataset.${dataset.id}`), `missing dataset ${dataset.id}`);
  }
  const mcpTools = extractRegisterToolNames(readRepoFile("src/lib/mcp/createServer.js"));
  assert.ok(mcpTools.includes("pull_historical_data"));
  for (const tool of mcpTools) {
    assert.ok(ids.has(`mcp.${tool}`), `missing mcp tool ${tool}`);
  }
  assert.ok(ids.has("chart.text.title"));
  assert.ok(ids.has("chart.text.format.title.fontSize"));
});

test("inventory never marks unimplemented Jarvis capabilities done", () => {
  const inventory = buildCapabilityInventory();
  for (const item of inventory.items) {
    assert.notEqual(item.jarvisStatus, "done");
    if (item.jarvisStatus === "implemented") {
      if (item.kind === "registered_capability") {
        assert.equal(item.availability, "jarvis_wired");
        assert.ok(item.executor);
      } else {
        assert.equal(item.binding?.availability, "jarvis_wired");
      }
    }
  }
  const rain = inventory.items.find((item) => item.id === "warroom.overlay.weather.rain");
  assert.equal(rain.productStatus, "unavailable");
  assert.ok(rain.unavailableReason);
  assert.equal(inventory.counts.unboundProductControls, 0);
  assert.ok(inventory.counts.implemented > 0);
});

test("inventory is generated from product sources, not a hardcoded MCP tool list", () => {
  const inventory = buildCapabilityInventory();
  assert.ok(inventory.sources.includes("src/lib/chartDesign.js"));
  assert.ok(inventory.sources.includes("src/lib/jarvis/contract/registry.js"));
  assert.ok(inventory.sources.includes("src/components/integrationsView/integrationsConfig.js"));
  assert.equal(inventory.generatedFrom, "src/lib/jarvis/inventory/buildInventory.js");
});
