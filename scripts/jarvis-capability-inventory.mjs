import { writeFileSync } from "node:fs";
import { buildCapabilityInventory } from "../src/lib/jarvis/inventory/buildInventory.js";

const inventory = buildCapabilityInventory();
const out = new URL("../docs/JARVIS_CAPABILITIES.json", import.meta.url);
writeFileSync(out, `${JSON.stringify(inventory, null, 2)}\n`);
console.log(`wrote ${inventory.items.length} inventory items`);
