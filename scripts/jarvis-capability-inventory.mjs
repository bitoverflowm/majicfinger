import { writeFileSync } from "node:fs";
import { buildCapabilityInventory } from "../src/lib/jarvis/inventory/buildInventory.js";
import { renderCapabilityJson, renderCapabilityMarkdown } from "../src/lib/jarvis/inventory/renderDocs.js";

const inventory = buildCapabilityInventory();
writeFileSync(new URL("../docs/JARVIS_CAPABILITIES.json", import.meta.url), renderCapabilityJson(inventory));
writeFileSync(new URL("../docs/JARVIS_CAPABILITIES.md", import.meta.url), renderCapabilityMarkdown(inventory));
console.log(
  `wrote ${inventory.counts.productControls} product controls, ${inventory.counts.registeredCapabilities} registered capabilities, ${inventory.counts.unboundProductControls} unbound`,
);
