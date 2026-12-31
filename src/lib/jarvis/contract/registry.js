import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import {
  JARVIS_AVAILABILITY,
  JARVIS_SIDE_EFFECTS,
  JARVIS_USAGE_CATEGORIES,
} from "./statuses.js";
import { CAPABILITY_ID_PATTERN } from "./command.js";
import { familyCapabilityIds } from "./families.js";
import { listIntegratedCapabilities } from "../platform/registryRecords.js";

export const productBindingSchema = z
  .object({
    controlId: z.string().min(1).max(200),
    source: z.string().min(1).max(240),
    fingerprint: z.string().min(8).max(64),
  })
  .strict();

export const capabilityMeteringSchema = z
  .object({
    usageCategory: z.enum(JARVIS_USAGE_CATEGORIES),
    billable: z.boolean(),
    quote: z.string().min(1).max(80),
  })
  .strict();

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
    productBindings: z.array(productBindingSchema).max(2000).default([]),
    metering: capabilityMeteringSchema.optional(),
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
    productBindings: [],
    metering: { usageCategory: "orient", billable: false, quote: "zero_discovery" },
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
    productBindings: [],
    metering: { usageCategory: "orient", billable: false, quote: "zero_discovery" },
  },
];

export function listCheckpointCapabilities() {
  return CONTRACT_ONLY_CAPABILITIES.map((record) => capabilityRecordSchema.parse(record));
}

/** Authoritative registered Jarvis operations after workstream executors landed. */
export function listRegisteredCapabilities() {
  return listIntegratedCapabilities();
}

export function listRegisteredExecutors(records = listRegisteredCapabilities()) {
  return records.filter((record) => Boolean(record.executor));
}

export function listProductBindings(records = listRegisteredCapabilities()) {
  return records.flatMap((record) =>
    (record.productBindings || []).map((binding) => ({
      ...binding,
      capabilityId: record.id,
      availability: record.availability,
      executor: record.executor,
    })),
  );
}

export function assertRegistryIntegrity(records = listRegisteredCapabilities()) {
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
