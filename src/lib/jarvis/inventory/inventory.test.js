import test from "node:test";
import assert from "node:assert/strict";
import { CHART_TYPES } from "../../chartDesign.js";
import { DATASETS } from "../../mcp/data/flowsCatalog.js";
import { buildCapabilityInventory, MCP_TOOL_IDS } from "./buildInventory.js";

test("inventory covers every chart type and catalog dataset", () => {
  const inventory = buildCapabilityInventory();
  const ids = new Set(inventory.items.map((item) => item.id));
  for (const chart of CHART_TYPES) {
    assert.ok(ids.has(`chart.type.${chart.id}`), `missing chart ${chart.id}`);
  }
  for (const dataset of DATASETS) {
    assert.ok(ids.has(`dataset.${dataset.id}`), `missing dataset ${dataset.id}`);
  }
  assert.equal(MCP_TOOL_IDS.length, 53);
  assert.ok(ids.has("mcp.pull_historical_data"));
  assert.ok(ids.has("chart.text.label_format"));
});

test("inventory never marks Jarvis capabilities implemented", () => {
  const inventory = buildCapabilityInventory();
  for (const item of inventory.items) {
    assert.notEqual(item.jarvisStatus, "implemented");
    assert.notEqual(item.jarvisStatus, "done");
  }
  const rain = inventory.items.find((item) => item.id === "warroom.overlay.weather.rain");
  assert.equal(rain.productStatus, "unavailable");
  const domain = inventory.items.find((item) => item.id === "capability.publish.configure_domain");
  assert.equal(domain.productStatus, "unavailable");
  assert.match(String(domain.unavailableReason), /no DNS, TLS, or domain-hosting path/);
  const freeText = inventory.items.find((item) => item.id === "chart_dashboard.free_text");
  assert.equal(freeText.productStatus, "product_present");
  assert.match(String(freeText.unavailableReason), /ChartDashboard layout documents/);
});
