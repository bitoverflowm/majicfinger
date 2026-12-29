import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import {
  JARVIS_AVAILABILITY,
  JARVIS_SIDE_EFFECTS,
  JARVIS_USAGE_CATEGORIES,
} from "./statuses.js";
import { CAPABILITY_ID_PATTERN } from "./command.js";
import { familyCapabilityIds } from "./families.js";

export const capabilityRecordSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    id: z.string().regex(CAPABILITY_ID_PATTERN),
    family: z.string().min(1).max(40),
    description: z.string().min(1).max(500),
    examples: z.array(z.string().min(1).max(200)).max(8).default([]),
    inputSchema: z.record(z.string(), z.unknown()),
    outputSchema: z.record(z.string(), z.unknown()),
    scopes: z.array(z.string().min(1).max(80)).max(20),
    availability: z.enum(JARVIS_AVAILABILITY),
    usageCategory: z.enum(JARVIS_USAGE_CATEGORIES),
    sideEffect: z.enum(JARVIS_SIDE_EFFECTS),
    idempotent: z.boolean(),
    retrySafe: z.boolean(),
    requiresConfirmation: z.boolean(),
    executor: z.string().min(1).max(200).nullable(),
    sourceFiles: z.array(z.string().min(1).max(240)).max(20),
    tests: z.array(z.string().min(1).max(240)).max(20),
  })
  .strict();

const CONTRACT_ONLY_CAPABILITIES = [
  {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    id: "tool.discover",
    family: "tool",
    description: "Discover capability families and current availability. Checkpoint contract only.",
    examples: ["What can you do with this chart?"],
    inputSchema: { type: "object", additionalProperties: false, properties: { family: { type: "string" } } },
    outputSchema: { type: "object", additionalProperties: true },
    scopes: ["jarvis.discover"],
    availability: "contract_only",
    usageCategory: "orient",
    sideEffect: "none",
    idempotent: true,
    retrySafe: true,
    requiresConfirmation: false,
    executor: null,
    sourceFiles: ["src/lib/jarvis/contract/registry.js"],
    tests: ["src/lib/jarvis/contract/contract.test.js"],
  },
  {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    id: "catalog.list",
    family: "catalog",
    description: "List registered capability families. Checkpoint contract only; product catalogs remain in existing MCP and UI modules.",
    examples: ["List data catalogs"],
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    outputSchema: { type: "object", additionalProperties: true },
    scopes: ["jarvis.discover"],
    availability: "contract_only",
    usageCategory: "orient",
    sideEffect: "none",
    idempotent: true,
    retrySafe: true,
    requiresConfirmation: false,
    executor: null,
    sourceFiles: ["src/lib/mcp/data/flowsCatalog.js", "src/lib/chartDesign.js"],
    tests: ["src/lib/jarvis/contract/contract.test.js"],
  },
];

export function listCheckpointCapabilities() {
  return CONTRACT_ONLY_CAPABILITIES.map((record) => capabilityRecordSchema.parse(record));
}

export function assertRegistryIntegrity(records = listCheckpointCapabilities()) {
  const ids = new Set();
  for (const record of records) {
    const parsed = capabilityRecordSchema.parse(record);
    if (ids.has(parsed.id)) throw new Error(`Duplicate capability id ${parsed.id}`);
    ids.add(parsed.id);
    if (parsed.availability === "jarvis_wired" && !parsed.executor) {
      throw new Error(`Capability ${parsed.id} is marked jarvis_wired without an executor`);
    }
  }
  return { ok: true, count: records.length, plannedFamilyIds: familyCapabilityIds() };
}
