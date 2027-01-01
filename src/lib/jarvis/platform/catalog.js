import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { familyCapabilityIds } from "../contract/families.js";
import { CHART_DASHBOARD_TEXT_CAPABILITY_IDS } from "../workspace/chartDashboardText.js";
import { buildProductBindings } from "./bindings.js";
import { capabilityContract } from "../core/capabilitySchemas.js";

export const PLATFORM_EXECUTOR = "src/lib/jarvis/platform/execute.js";
export const PLATFORM_TEST = "src/lib/jarvis/platform/bindings.test.js";

const READ_IDS = new Set([
  "tool.discover",
  "catalog.list",
  "catalog.describe",
  "research.resolve_entity",
  "research.search_events",
  "research.search_markets",
  "research.list_markets",
  "research.rank_markets",
  "research.search_wallets",
  "data.estimate_query",
  "data.query",
  "data.integration_query",
  "data.read_preview",
  "data.read_schema",
  "data.sample",
  "workspace.list",
  "workspace.open",
  "workspace.read",
  "sheets.read",
  "charts.read",
  "terminal.read_state",
  "publish.preview",
  "exports.preview",
  "exports.download",
  "alerts.list",
  "watch.list",
  "pulse.read_preferences",
]);

const CONFIRM_IDS = new Set([
  "tabs.remove",
  "blocks.delete",
  "publish.publish",
  "publish.unpublish",
  "alerts.delete",
  "watch.delete",
]);

function familyOf(id) {
  return String(id).split(".")[0];
}

function usageFor(id) {
  const family = familyOf(id);
  if (id === "tool.discover" || id.startsWith("catalog.") || id.startsWith("research.")) return "orient";
  if (id === "data.materialize" || id === "data.continue" || id === "data.estimate_query") return "materialize";
  if (family === "data" || family === "datasets") return "sample";
  if (family === "publish") return "publish";
  if (family === "exports" || id === "data.export") return "export";
  if (family === "terminal" || family === "map" || family === "alerts" || family === "watch" || family === "pulse") return "ui";
  return "compose";
}

function sideEffectFor(id) {
  if (READ_IDS.has(id)) return "read";
  const family = familyOf(id);
  if (family === "terminal" || family === "map") return "view";
  if (CONFIRM_IDS.has(id) || id.endsWith(".delete") || id.endsWith(".remove")) return "destructive";
  if (family === "publish") return "public";
  if (family === "alerts" || family === "watch") return "view";
  return "workspace";
}

function scopesFor(id) {
  if (id === "tool.discover" || id.startsWith("catalog.")) return ["jarvis.discover"];
  if (id.startsWith("research.") || id.startsWith("data.") || id.startsWith("datasets.")) return ["data.read"];
  if (READ_IDS.has(id)) return ["workspace.read"];
  return ["workspace.write"];
}

function extraCapabilityIds() {
  return ["workspace.undo", "layout.set_margins", ...CHART_DASHBOARD_TEXT_CAPABILITY_IDS];
}

export function platformCapabilityIds() {
  return [...new Set([...familyCapabilityIds(), ...extraCapabilityIds()])];
}

export function listPlatformCapabilityRecords({ controls } = {}) {
  const { byCapability } = buildProductBindings(controls);
  return platformCapabilityIds().map((id) => {
    const usageCategory = usageFor(id);
    const sideEffect = sideEffectFor(id);
    const contract = capabilityContract(id);
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      id,
      family: familyOf(id),
      description: contract.description,
      examples: contract.examples,
      inputSchema: contract.inputSchema,
      outputSchema: { type: "object", additionalProperties: true },
      scopes: scopesFor(id),
      availability: "jarvis_wired",
      usageCategory,
      sideEffect,
      idempotent: READ_IDS.has(id),
      retrySafe: READ_IDS.has(id),
      requiresConfirmation: CONFIRM_IDS.has(id),
      executor: PLATFORM_EXECUTOR,
      sourceFiles: [PLATFORM_EXECUTOR, "src/lib/jarvis/platform/catalog.js"],
      tests: [PLATFORM_TEST],
      productBindings: byCapability.get(id) || [],
      metering: {
        usageCategory,
        billable: usageCategory !== "ui" && id !== "tool.discover" && id !== "catalog.list",
        quote: id === "tool.discover" || id === "catalog.list" ? "zero_discovery" : "dev_schedule",
      },
    };
  });
}
