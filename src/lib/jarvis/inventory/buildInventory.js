import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { familyCapabilityIds } from "../contract/families.js";
import {
  listRegisteredCapabilities,
  listRegisteredExecutors,
  listProductBindings,
} from "../contract/registry.js";
import {
  extractProductControls,
  PRODUCT_CONTROL_SOURCES,
  buildTerminalControlManifest,
} from "../parity/extractProductControls.js";

function jarvisStatusFor(control, binding) {
  if (!binding) return "not_implemented";
  if (binding.availability === "jarvis_wired" && binding.executor) return "implemented";
  if (binding.availability === "unavailable") return "unavailable";
  if (binding.availability === "permission_gated") return "permission_gated";
  return "not_implemented";
}

export function buildCapabilityInventory() {
  const controls = extractProductControls();
  const registry = listRegisteredCapabilities();
  const bindings = listProductBindings(registry);
  const bindingByControl = new Map(bindings.map((binding) => [binding.controlId, binding]));
  const executors = listRegisteredExecutors(registry);

  const items = controls.map((control) => {
    const binding = bindingByControl.get(control.id) || null;
    const jarvisStatus = jarvisStatusFor(control, binding);
    return {
      id: control.id,
      family: control.family,
      kind: control.kind,
      humanAction: control.humanAction,
      source: control.source,
      productStatus: control.productStatus,
      unavailableReason: control.unavailableReason,
      fingerprint: control.fingerprint,
      schema: control.schema,
      jarvisStatus,
      binding: binding
        ? {
            capabilityId: binding.capabilityId,
            fingerprint: binding.fingerprint,
            availability: binding.availability,
            executor: binding.executor,
          }
        : null,
    };
  });

  const registryItems = registry.map((record) => ({
    id: `capability.${record.id}`,
    family: record.family,
    kind: "registered_capability",
    humanAction: record.description,
    source: "src/lib/jarvis/contract/registry.js",
    productStatus: record.availability,
    jarvisStatus:
      record.availability === "jarvis_wired" && record.executor ? "implemented" : "not_implemented",
    availability: record.availability,
    executor: record.executor,
    scopes: record.scopes,
    usageCategory: record.usageCategory,
    metering: record.metering || null,
    tests: record.tests,
    productBindings: record.productBindings,
  }));

  const planned = familyCapabilityIds()
    .filter((id) => !registry.some((record) => record.id === id))
    .map((id) => ({
      id: `capability.${id}`,
      family: id.split(".")[0],
      kind: "planned_family_operation",
      humanAction: `Jarvis capability ${id}`,
      source: "src/lib/jarvis/contract/families.js",
      productStatus: "contract_only",
      jarvisStatus: "not_implemented",
    }));

  const counts = {
    productControls: items.length,
    registeredCapabilities: registry.length,
    registeredExecutors: executors.length,
    productBindings: bindings.length,
    unboundProductControls: items.filter((item) => !item.binding).length,
    unavailable: items.filter((item) => item.productStatus === "unavailable").length,
    permissionGated: items.filter((item) => item.productStatus === "permission_gated").length,
    implemented: items.filter((item) => item.jarvisStatus === "implemented").length,
  };

  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    generatedFrom: "src/lib/jarvis/inventory/buildInventory.js",
    sources: PRODUCT_CONTROL_SOURCES,
    honesty:
      "Inventory is generated from product schemas and the Jarvis capability registry. Unimplemented capabilities are not marked done. Unavailable and permission-gated product features stay explicit.",
    counts,
    terminalControlManifest: buildTerminalControlManifest(controls),
    items: [...items, ...registryItems, ...planned],
  };
}
