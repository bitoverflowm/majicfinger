import { readFileSync } from "node:fs";
import { capabilityRecordSchema, listRegisteredCapabilities } from "../contract/registry.js";
import { JARVIS_USAGE_CATEGORIES } from "../contract/statuses.js";
import { buildCapabilityInventory } from "../inventory/buildInventory.js";
import { renderCapabilityJson, renderCapabilityMarkdown } from "../inventory/renderDocs.js";
import { extractProductControls } from "./extractProductControls.js";
import { repoFileExists, repoPath } from "./repo.js";

const DONE_STATUSES = new Set(["implemented", "done", "complete", "completed"]);

function issue(code, message, extra = {}) {
  return { code, message, ...extra };
}

function readCommitted(relativePath) {
  if (!repoFileExists(relativePath)) return null;
  return readFileSync(repoPath(relativePath), "utf8");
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
      }
      if (!parsed.tests?.length) {
        failures.push(issue("missing_behavioral_test", `Supported capability ${parsed.id} has no behavioral test`, { capabilityId: parsed.id }));
      } else {
        for (const testPath of parsed.tests) {
          if (!repoFileExists(testPath)) {
            failures.push(issue("missing_behavioral_test", `Supported capability ${parsed.id} test file is missing: ${testPath}`, { capabilityId: parsed.id }));
            continue;
          }
          const body = readFileSync(repoPath(testPath), "utf8");
          if (!body.includes(parsed.id)) {
            failures.push(
              issue("missing_behavioral_test", `Supported capability ${parsed.id} is not named in behavioral test ${testPath}`, { capabilityId: parsed.id }),
            );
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
    if (control.productStatus === "unavailable" || control.productStatus === "permission_gated") {
      if (!control.unavailableReason) {
        failures.push(issue("implicit_unavailable", `Control ${control.id} is gated without an explicit reason`, { controlId: control.id }));
      }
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

  const summary = {
    ok: failures.length === 0,
    failureCount: failures.length,
    productControls: controls.length,
    unbound: failures.filter((item) => item.code === "missing_binding").length,
    outdatedBindings: failures.filter((item) => item.code === "outdated_binding").length,
    missingPermissions: failures.filter((item) => item.code === "missing_permissions").length,
    missingMetering: failures.filter((item) => item.code === "missing_metering").length,
    missingTests: failures.filter((item) => item.code === "missing_behavioral_test").length,
    staleDocs: failures.filter((item) => item.code === "stale_docs").length,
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
    `stale docs: ${result.summary.staleDocs}`,
    `failures: ${result.summary.failureCount}`,
  ];
  const preview = result.failures.slice(0, 40);
  for (const failure of preview) {
    lines.push(`- [${failure.code}] ${failure.message}`);
  }
  if (result.failures.length > preview.length) {
    lines.push(`- … ${result.failures.length - preview.length} more`);
  }
  return `${lines.join("\n")}\n`;
}
