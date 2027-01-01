import test from "node:test";
import assert from "node:assert/strict";
import { createLiveRegistry } from "./registry.js";
import { inferFamiliesFromObjective, selectPlannerTools } from "./toolRouting.js";
import { harvestDatasetRefs } from "./datasetHarvest.js";
import { missingDashboardOutputs } from "./dashboardCompletion.js";
import { toOpenAiTools } from "./openaiAdapter.js";
import { modelFacingDescription, renderFounderHandbookMarkdown } from "../contract/operations.js";

test("objective routing keeps later families reachable through discover", () => {
  const registry = createLiveRegistry();
  const first = selectPlannerTools({
    registry,
    userText: "Show the current Polymarket markets ranked by 24 hour volume as a populated sheet and chart on this dashboard.",
    context: { projectId: "proj-1", tabId: "tab-1", surface: "dashboard" },
  });
  const ids = first.tools.map((tool) => tool.capabilityId);
  assert.ok(ids.includes("research.rank_markets"));
  assert.ok(ids.includes("sheets.create"));
  assert.ok(ids.includes("charts.create"));
  assert.ok(ids.includes("tool.discover"));
  assert.equal(ids.includes("publish.publish"), false);
  const later = selectPlannerTools({
    registry,
    userText: "Publish this dashboard",
    context: { projectId: "proj-1", surface: "dashboard" },
    expandedFamilies: ["publish"],
    receipts: first.tools.slice(0, 1).map((tool) => ({ capabilityId: tool.capabilityId })),
  });
  assert.ok(later.tools.some((tool) => tool.capabilityId === "publish.publish"));
  assert.ok(later.tools.some((tool) => tool.capabilityId === "research.rank_markets"));
});

test("selecting one family does not drop discover or previously inferred families", () => {
  const families = inferFamiliesFromObjective({
    userText: "Rank Kalshi markets by 24 hour volume",
    receipts: [{ capabilityId: "research.rank_markets" }],
    context: { projectId: "proj-1" },
    datasets: [{ datasetId: "ds_1" }],
  });
  assert.ok(families.includes("research"));
  assert.ok(families.includes("sheets"));
  assert.ok(families.includes("tool"));
});

test("rank_markets nested dataset ids are harvested", () => {
  const refs = harvestDatasetRefs({
    data: {
      exact: [{ venue: "polymarket", datasetId: "ds_poly", rowCount: 10 }],
      qualifiedAlternatives: [{ venue: "kalshi", datasetId: "ds_kalshi" }],
    },
  });
  assert.deepEqual(refs.map((row) => row.datasetId).sort(), ["ds_kalshi", "ds_poly"]);
});

test("empty canvas after a rank is not treated as dashboard completion", () => {
  const missing = missingDashboardOutputs({
    userText: "Show the current Polymarket markets ranked by 24 hour volume as a populated sheet and chart on this dashboard.",
    context: { projectId: "proj-1", tabId: "welcome" },
    receipts: [{ capabilityId: "research.rank_markets", status: "success", data: { exact: [{ datasetId: "ds_poly" }] } }],
    datasets: [{ datasetId: "ds_poly" }],
  });
  assert.equal(missing.datasetId, "ds_poly");
  assert.equal(missing.needSheet, true);
  assert.match(missing.instruction, /sheets.create/);
});

test("chat-only requests do not demand dashboard placement", () => {
  const missing = missingDashboardOutputs({
    userText: "Just tell me the top Polymarket markets by 24 hour volume. Chat only.",
    context: { projectId: "proj-1" },
    receipts: [{ capabilityId: "research.rank_markets", status: "success" }],
    datasets: [{ datasetId: "ds_poly" }],
  });
  assert.equal(missing, null);
});

test("model-facing tools include examples and operation limits", () => {
  const description = modelFacingDescription("research.rank_markets");
  assert.match(description, /Examples:/);
  assert.match(description, /24 hour|volume24hr|unsupported/i);
  const registry = createLiveRegistry();
  const tools = registry.modelTools({ family: "research" });
  const openai = toOpenAiTools(tools);
  const rank = openai.find((tool) => tool.function.name === "research_rank_markets");
  assert.ok(rank);
  assert.match(rank.function.description, /Examples:/);
  assert.match(renderFounderHandbookMarkdown(), /research.rank_markets/);
});
