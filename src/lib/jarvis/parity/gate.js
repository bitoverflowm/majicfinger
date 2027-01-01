import { readFileSync } from "node:fs";
import { capabilityRecordSchema, listRegisteredCapabilities } from "../contract/registry.js";
import { JARVIS_USAGE_CATEGORIES } from "../contract/statuses.js";
import { buildCapabilityInventory } from "../inventory/buildInventory.js";
import { renderCapabilityJson, renderCapabilityMarkdown } from "../inventory/renderDocs.js";
import { extractProductControls } from "./extractProductControls.js";
import { repoFileExists, repoPath } from "./repo.js";
import {
  capabilityIsWorking,
  isAvailableProductControl,
  isPermissionGatedProductControl,
  unavailableExemption,
} from "./availability.js";
import { inspectBehavioralCoverage } from "./behavioralCoverage.js";
import { buildPresentationHandbook, renderPresentationHandbookMarkdown } from "../../visualizations/presentationHandbook.js";

const DONE_STATUSES = new Set(["implemented", "done", "complete", "completed"]);

function issue(code, message, extra = {}) {
  return { code, message, ...extra };
}

function readCommitted(relativePath) {
  if (!repoFileExists(relativePath)) return null;
  return readFileSync(repoPath(relativePath), "utf8");
}

function executorPath(record) {
  return String(record?.executor || "").split("#")[0];
}

function executorExists(record) {
  const path = executorPath(record);
  return Boolean(path) && repoFileExists(path);
}

export function evaluateParityGate({
  inventory = buildCapabilityInventory(),
  controls = extractProductControls(),
  registry = listRegisteredCapabilities(),
  committedJson = readCommitted("docs/JARVIS_CAPABILITIES.json"),
  committedMd = readCommitted("docs/JARVIS_CAPABILITIES.md"),
} = {}) {
  const failures = [];
  const generatedJson = renderCapabilityJson(inventory);
  const generatedMd = renderCapabilityMarkdown(inventory);

  if (committedJson == null) {
    failures.push(issue("stale_docs", "docs/JARVIS_CAPABILITIES.json is missing"));
  } else if (committedJson !== generatedJson) {
    failures.push(issue("stale_docs", "docs/JARVIS_CAPABILITIES.json is stale; run npm run jarvis:inventory"));
  }
  if (committedMd == null) {
    failures.push(issue("stale_docs", "docs/JARVIS_CAPABILITIES.md is missing"));
  } else if (committedMd !== generatedMd) {
    failures.push(issue("stale_docs", "docs/JARVIS_CAPABILITIES.md is stale; run npm run jarvis:inventory"));
  }

  const registryById = new Map();
  for (const record of registry) {
    let parsed;
    try {
      parsed = capabilityRecordSchema.parse(record);
    } catch (error) {
      failures.push(issue("invalid_registry", `Capability failed schema parse: ${error.message}`));
      continue;
    }
    registryById.set(parsed.id, parsed);
    if (!parsed.scopes?.length) {
      failures.push(issue("missing_permissions", `Capability ${parsed.id} has no permission scopes`, { capabilityId: parsed.id }));
    }
    if (!parsed.usageCategory || !JARVIS_USAGE_CATEGORIES.includes(parsed.usageCategory)) {
      failures.push(issue("missing_metering", `Capability ${parsed.id} is missing usageCategory metering metadata`, { capabilityId: parsed.id }));
    }
    if (!parsed.metering) {
      failures.push(issue("missing_metering", `Capability ${parsed.id} is missing metering metadata`, { capabilityId: parsed.id }));
    } else if (parsed.metering.usageCategory !== parsed.usageCategory) {
      failures.push(issue("missing_metering", `Capability ${parsed.id} metering.usageCategory does not match usageCategory`, { capabilityId: parsed.id }));
    }
    if (parsed.availability === "jarvis_wired") {
      if (!parsed.executor) {
        failures.push(issue("missing_executor", `Supported capability ${parsed.id} has no registered executor`, { capabilityId: parsed.id }));
      } else if (!executorExists(parsed)) {
        failures.push(issue("missing_executor", `Supported capability ${parsed.id} executor is not a working file: ${parsed.executor}`, { capabilityId: parsed.id }));
      }
      if (!parsed.tests?.length) {
        failures.push(issue("missing_execution_test", `Supported capability ${parsed.id} has no execution test`, { capabilityId: parsed.id }));
      } else {
        for (const testPath of parsed.tests) {
          const coverage = inspectBehavioralCoverage({ capability: parsed, control: null, testPath });
          if (!coverage.ok) {
            failures.push(issue(coverage.code, coverage.message, { capabilityId: parsed.id, testPath }));
          }
        }
      }
    }
    if (DONE_STATUSES.has(parsed.availability) && parsed.availability !== "jarvis_wired") {
      failures.push(issue("false_done", `Capability ${parsed.id} uses a done status without jarvis_wired`));
    }
  }

  const controlsById = new Map(controls.map((control) => [control.id, control]));
  const bindings = registry.flatMap((record) =>
    (record.productBindings || []).map((binding) => ({ ...binding, capabilityId: record.id, record })),
  );
  const bindingByControl = new Map();
  for (const binding of bindings) {
    if (bindingByControl.has(binding.controlId)) {
      failures.push(issue("duplicate_binding", `Product control ${binding.controlId} has more than one Jarvis binding`));
    }
    bindingByControl.set(binding.controlId, binding);
    const control = controlsById.get(binding.controlId);
    if (!control) {
      failures.push(
        issue("outdated_binding", `Binding for ${binding.controlId} on ${binding.capabilityId} does not match a current product control`, {
          controlId: binding.controlId,
          capabilityId: binding.capabilityId,
        }),
      );
      continue;
    }
    if (binding.source !== control.source) {
      failures.push(
        issue("outdated_binding", `Binding source for ${binding.controlId} is ${binding.source}, product source is ${control.source}`, {
          controlId: binding.controlId,
        }),
      );
    }
    if (binding.fingerprint !== control.fingerprint) {
      failures.push(
        issue("outdated_binding", `Binding fingerprint for ${binding.controlId} is outdated`, {
          controlId: binding.controlId,
          expected: control.fingerprint,
          actual: binding.fingerprint,
        }),
      );
    }
    if (!registryById.has(binding.capabilityId)) {
      failures.push(issue("outdated_binding", `Binding ${binding.controlId} points at unknown capability ${binding.capabilityId}`));
    }
  }

  for (const control of controls) {
    const exemption = unavailableExemption(control);
    if (control.productStatus === "unavailable" && !exemption) {
      failures.push(issue("implicit_unavailable", `Control ${control.id} is unavailable without an explicit product reason`, { controlId: control.id }));
    }
    if (isPermissionGatedProductControl(control) && !control.unavailableReason) {
      failures.push(issue("implicit_unavailable", `Control ${control.id} is permission-gated without an explicit reason`, { controlId: control.id }));
    }
    if (control.exemption && isAvailableProductControl(control)) {
      failures.push(issue("invalid_exemption", `Available control ${control.id} cannot be exempted from Jarvis parity`, { controlId: control.id }));
    }

    const binding = bindingByControl.get(control.id);
    if (!binding) {
      failures.push(
        issue("missing_binding", `Product control ${control.id} has no Jarvis binding in the shared capability registry`, {
          controlId: control.id,
          source: control.source,
          productStatus: control.productStatus,
        }),
      );
    }

    if (exemption) continue;

    const record = binding ? registryById.get(binding.capabilityId) : null;
    if (isAvailableProductControl(control) || isPermissionGatedProductControl(control)) {
      if (!record) {
        const label = isPermissionGatedProductControl(control) ? "Permission-gated" : "Available";
        failures.push(
          issue(
            "available_without_executor",
            `${label} product control ${control.id} has no working Jarvis executor`,
            { controlId: control.id, productStatus: control.productStatus },
          ),
        );
        continue;
      }
      if (record.availability !== "jarvis_wired" || !capabilityIsWorking(record) || !executorExists(record)) {
        failures.push(
          issue(
            "available_capability_not_wired",
            `Available product control ${control.id} is bound to ${record.id}, which is ${record.availability} and lacks a working executor`,
            { controlId: control.id, capabilityId: record.id, availability: record.availability },
          ),
        );
      }
      if (record.availability === "jarvis_wired") {
        for (const testPath of record.tests || []) {
          const coverage = inspectBehavioralCoverage({ capability: record, control, testPath });
          if (!coverage.ok) {
            failures.push(issue(coverage.code, coverage.message, { controlId: control.id, capabilityId: record.id, testPath }));
          }
        }
      }
    }
  }

  for (const item of inventory.items) {
    if (item.jarvisStatus === "implemented") {
      const record = item.binding ? registryById.get(item.binding.capabilityId) : registryById.get(String(item.id).replace(/^capability\./, ""));
      if (!record || record.availability !== "jarvis_wired" || !record.executor) {
        failures.push(issue("false_done", `Inventory marks ${item.id} implemented without a wired executor`));
      }
    }
    if (item.jarvisStatus === "done") {
      failures.push(issue("false_done", `Inventory marks ${item.id} done`));
    }
  }

  const search = registryById.get("research.search_markets");
  const rank = registryById.get("research.rank_markets");
  const list = registryById.get("research.list_markets");
  for (const key of ["query", "venue", "status", "eventId", "limit"]) {
    if (!search?.inputSchema?.properties?.[key]) {
      failures.push(issue("missing_parameter", `research.search_markets does not expose ${key}`, { capabilityId: "research.search_markets" }));
    }
  }
  for (const key of ["venue", "windowHours", "metric", "limit"]) {
    if (!rank?.inputSchema?.properties?.[key]) {
      failures.push(issue("missing_parameter", `research.rank_markets does not expose ${key}`, { capabilityId: "research.rank_markets" }));
    }
  }
  if (!list?.inputSchema?.properties?.order || !list?.inputSchema?.properties?.status) {
    failures.push(issue("missing_parameter", "research.list_markets does not expose integration list parameters", { capabilityId: "research.list_markets" }));
  }
  const identitySource = readCommitted("src/lib/jarvis/data/identity.js") || "";
  if (!identitySource.includes("command.args?.venue") || !identitySource.includes("activeOnly")) {
    failures.push(issue("parameter_not_honored", "research.search_markets executor does not apply declared venue or status filters"));
  }
  const rankSource = readCommitted("src/lib/jarvis/data/marketList.js") || "";
  if (!rankSource.includes("volume_window_unsupported") || rankSource.includes("order=volume24hr") && !rankSource.includes("not volume over the requested")) {
    failures.push(issue("parameter_not_honored", "research.rank_markets does not refuse an unsupported volume window"));
  }
  const integration = registryById.get("data.integration_query");
  for (const key of ["integrationId", "operation", "order", "fields", "min_ts", "max_ts", "ticker", "tag_slug", "minBalance", "start_ts", "period_interval", "start_utc"]) {
    if (!integration?.inputSchema?.properties?.[key]) {
      failures.push(issue("missing_parameter", `data.integration_query does not expose ${key}`, { capabilityId: "data.integration_query" }));
    }
  }
  const integrationSource = readCommitted("src/lib/jarvis/data/integrationQuery.js") || "";
  if (!integrationSource.includes("getTradesByMarket") || !integrationSource.includes("min_ts") || !integrationSource.includes("min_balance") || !integrationSource.includes("endpointParams") || !integrationSource.includes("live-volume")) {
    failures.push(issue("parameter_not_honored", "data.integration_query does not refuse broken trades or honor integration parameters"));
  }
  const handbookSource = readCommitted("src/lib/jarvis/contract/handbook.js") || "";
  if (!handbookSource.includes("getLiveVolume") && !handbookSource.includes("ENDPOINTS.map")) {
    failures.push(issue("handbook_drift", "Operational handbook is not generated from Polymarket ENDPOINTS"));
  }
  const presentationMd = readCommitted("docs/JARVIS_PRESENTATION_HANDBOOK.md");
  const presentationJson = readCommitted("docs/JARVIS_PRESENTATION_HANDBOOK.json");
  const generatedPresentation = buildPresentationHandbook();
  if (presentationMd == null || presentationMd !== renderPresentationHandbookMarkdown(generatedPresentation)) {
    failures.push(issue("stale_docs", "docs/JARVIS_PRESENTATION_HANDBOOK.md is stale; run npm run jarvis:presentation-handbook"));
  }
  if (presentationJson == null || presentationJson !== `${JSON.stringify(generatedPresentation, null, 2)}\n`) {
    failures.push(issue("stale_docs", "docs/JARVIS_PRESENTATION_HANDBOOK.json is stale; run npm run jarvis:presentation-handbook"));
  }
  const workspaceExecutorSource = readCommitted("src/lib/jarvis/workspace/executor.js") || "";
  if (!workspaceExecutorSource.includes("placeNativeSheets") || !workspaceExecutorSource.includes("chartDesignForSheet")) {
    failures.push(issue("presentation_disconnect", "Jarvis workspace executor does not use shared native placement"));
  }
  if (workspaceExecutorSource.includes('defaultDesignForSheet(args.type || "line"')) {
    failures.push(issue("presentation_disconnect", "charts.create still defaults to a generic line chart"));
  }
  const placementSource = readCommitted("src/lib/visualizations/nativePlacement.js") || "";
  if (!placementSource.includes("chartSpecsForSheet") || !placementSource.includes("layoutRunSheets")) {
    failures.push(issue("presentation_disconnect", "Shared native placement does not call the manual layout and chart helpers"));
  }
  const canvasSource = readCommitted("src/components/dashboardComposer/workspaceCanvas.jsx") || "";
  if (!canvasSource.includes("nativeChartBlocksForSheet")) {
    failures.push(issue("presentation_disconnect", "Manual revealRunSheets does not use shared native chart placement"));
  }
  const descriptorSource = readCommitted("src/lib/visualizations/datasetDescriptor.js") || "";
  const presetSource = readCommitted("src/lib/visualizations/presetRegistry.js") || "";
  const sheetChartSource = readCommitted("src/lib/visualizations/sheetCharts.js") || "";
  if (!descriptorSource.includes("export function stampDataset") || !presetSource.includes("trades:one") || !sheetChartSource.includes("chartSpecsForSheet")) {
    failures.push(issue("presentation_disconnect", "Canonical presentation registry files are missing expected exports"));
  }
  if (!rank?.inputSchema?.properties?.metric?.enum?.includes("price_change")) {
    failures.push(issue("missing_parameter", "research.rank_markets does not expose price_change", { capabilityId: "research.rank_markets" }));
  }
  const querySource = readCommitted("src/lib/jarvis/data/query.js") || "";
  if (!querySource.includes("time_window_not_applied")) {
    failures.push(issue("parameter_not_honored", "data.query silently ignores time windows"));
  }
  const bindingSource = readCommitted("src/lib/jarvis/platform/bindings.js") || "";
  if (!bindingSource.includes('get_most_active_markets: "research.rank_markets"')) {
    failures.push(issue("semantic_collapse", "get_most_active_markets is not bound to research.rank_markets"));
  }
  const executorSource = readCommitted("src/lib/jarvis/core/executor.js") || "";
  if (!executorSource.includes('resultStatus === "needs_clarification"')) {
    failures.push(issue("credit_policy", "needs_clarification is still billable"));
  }

  const count = (code) => failures.filter((item) => item.code === code).length;
  const summary = {
    ok: failures.length === 0,
    failureCount: failures.length,
    productControls: controls.length,
    unbound: count("missing_binding"),
    outdatedBindings: count("outdated_binding"),
    missingPermissions: count("missing_permissions"),
    missingMetering: count("missing_metering"),
    missingTests: count("missing_behavioral_test") + count("missing_execution_test") + count("mention_only_test"),
    staleDocs: count("stale_docs"),
    availableWithoutExecutor: count("available_without_executor"),
    availableNotWired: count("available_capability_not_wired"),
    mentionOnlyTests: count("mention_only_test"),
    missingExecutionTests: count("missing_execution_test"),
    invalidExemptions: count("invalid_exemption"),
    codes: Object.fromEntries(
      [...new Set(failures.map((item) => item.code))].sort().map((code) => [code, count(code)]),
    ),
  };

  return { ok: summary.ok, summary, failures, generatedJson, generatedMd };
}

export function formatGateReport(result) {
  const lines = [
    `Jarvis parity gate: ${result.ok ? "PASS" : "FAIL"}`,
    `product controls: ${result.summary.productControls}`,
    `unbound: ${result.summary.unbound}`,
    `outdated bindings: ${result.summary.outdatedBindings}`,
    `missing permissions: ${result.summary.missingPermissions}`,
    `missing metering: ${result.summary.missingMetering}`,
    `missing behavioral tests: ${result.summary.missingTests}`,
    `available without executor: ${result.summary.availableWithoutExecutor}`,
    `available capability not wired: ${result.summary.availableNotWired}`,
    `mention-only tests: ${result.summary.mentionOnlyTests}`,
    `missing execution tests: ${result.summary.missingExecutionTests}`,
    `invalid exemptions: ${result.summary.invalidExemptions}`,
    `stale docs: ${result.summary.staleDocs}`,
    `failures: ${result.summary.failureCount}`,
  ];
  if (result.summary.codes) {
    lines.push("failure codes:");
    for (const [code, n] of Object.entries(result.summary.codes)) {
      lines.push(`- ${code}: ${n}`);
    }
  }
  const preview = result.failures.slice(0, 20);
  for (const failure of preview) {
    lines.push(`- [${failure.code}] ${failure.message}`);
  }
  if (result.failures.length > preview.length) {
    lines.push(`- … ${result.failures.length - preview.length} more`);
  }
  return `${lines.join("\n")}\n`;
}
