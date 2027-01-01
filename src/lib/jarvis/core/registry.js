import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import {
  assertRegistryIntegrity,
  capabilityRecordSchema,
  listCheckpointCapabilities,
} from "../contract/registry.js";
import { JARVIS_CAPABILITY_FAMILIES, familyCapabilityIds } from "../contract/families.js";
import { isForbiddenCapabilityId } from "./security.js";
import { listPlatformCapabilityRecords } from "../platform/catalog.js";
import { modelFacingDescription } from "../contract/operations.js";

const EMPTY_OBJECT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

function liveRecord(partial) {
  return capabilityRecordSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    examples: [],
    outputSchema: { type: "object", additionalProperties: true },
    sourceFiles: ["src/lib/jarvis/core/registry.js"],
    tests: ["src/lib/jarvis/core/core.test.js"],
    ...partial,
  });
}

/**
 * Live registry owned by the core workstream. Checkpoint records stay
 * contract-only; this registry wires the first executors without rewriting
 * MCP tool registration.
 */
export function createCapabilityRegistry() {
  const records = new Map();
  const executors = new Map();

  function register(record, executor) {
    const parsed = liveRecord(record);
    if (isForbiddenCapabilityId(parsed.id)) {
      throw new Error(`Forbidden capability id ${parsed.id}`);
    }
    if (parsed.availability === "jarvis_wired" && typeof executor !== "function") {
      throw new Error(`Capability ${parsed.id} is marked jarvis_wired without an executor`);
    }
    records.set(parsed.id, parsed);
    if (typeof executor === "function") executors.set(parsed.id, executor);
    return parsed;
  }

  function get(id) {
    return records.get(id) || null;
  }

  function getExecutor(id) {
    return executors.get(id) || null;
  }

  function list({ family } = {}) {
    return [...records.values()].filter((row) => !family || row.family === family);
  }

  function modelTools({ family } = {}) {
    return list({ family })
      .filter((row) => row.availability === "jarvis_wired" && executors.has(row.id))
      .map((row) => ({
        type: "function",
        name: row.id.replace(".", "_"),
        capabilityId: row.id,
        description: modelFacingDescription(row.id, row.description),
        parameters: row.inputSchema,
        examples: row.examples || [],
        strict: row.inputSchema?.additionalProperties !== true,
      }));
  }

  function capabilityIdFromToolName(name) {
    const raw = String(name || "");
    if (records.has(raw)) return raw;
    const dotted = raw.replace("_", ".");
    if (records.has(dotted)) return dotted;
    return raw;
  }

  return {
    register,
    get,
    getExecutor,
    list,
    modelTools,
    capabilityIdFromToolName,
    integrity() {
      return assertRegistryIntegrity([...records.values()]);
    },
  };
}

async function discoverExecutor({ args, registry }) {
  const family = args.family ? String(args.family) : "";
  const families = JARVIS_CAPABILITY_FAMILIES.filter((row) => !family || row.id === family).map(
    (row) => ({
      id: row.id,
      operations: row.operations,
      wired: registry.list({ family: row.id }).filter((cap) => cap.availability === "jarvis_wired").map((cap) => cap.id),
    }),
  );
  const { listOperationContracts, familyDescriptions } = await import("../contract/operations.js");
  const contracts = family
    ? listOperationContracts().filter((row) => row.family === family)
    : [];
  return {
    status: "success",
    explanation: family
      ? `Capability family ${family} availability.`
      : "Registered capability families and current wiring.",
    data: {
      family: family || null,
      families: family ? families : familyDescriptions(),
      planned: familyCapabilityIds(),
      checkpoint: listCheckpointCapabilities().map((row) => row.id),
      contracts: contracts.map((row) => ({
        id: row.id,
        purpose: row.purpose,
        examples: row.examples,
        parameters: row.parameters,
        limitations: row.limitations,
        downstream: row.downstream,
        compositionExamples: row.compositionExamples,
      })),
    },
  };
}

async function catalogListExecutor({ registry, command, actor }) {
  const { executeDataCapability } = await import("../data/execute.js");
  const catalog = await executeDataCapability({
    ...(command || {}),
    capabilityId: "catalog.list",
    actor,
    args: command?.args || {},
  });
  const wired = registry.list().map((row) => ({
    id: row.id,
    family: row.family,
    availability: row.availability,
    usageCategory: row.usageCategory,
  }));
  return {
    ...catalog,
    explanation: catalog.explanation || "Listed product catalogs and registered Jarvis capabilities.",
    data: { ...(catalog.data || {}), capabilities: wired },
  };
}

export function registerCoreCapabilities(registry) {
  registry.register(
    {
      id: "tool.discover",
      family: "tool",
      description: "Discover capability families and current Jarvis availability.",
      examples: ["What can you do with this chart?"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: { family: { type: "string", maxLength: 40 } },
      },
      scopes: ["jarvis.discover"],
      availability: "jarvis_wired",
      usageCategory: "orient",
      sideEffect: "none",
      idempotent: true,
      retrySafe: true,
      requiresConfirmation: false,
      executor: "src/lib/jarvis/core/registry.js#discoverExecutor",
    },
    (ctx) => discoverExecutor({ ...ctx, registry }),
  );

  registry.register(
    {
      id: "catalog.list",
      family: "catalog",
      description: "List capabilities currently registered with the Jarvis core executor.",
      examples: ["List data catalogs"],
      inputSchema: EMPTY_OBJECT_SCHEMA,
      scopes: ["jarvis.discover"],
      availability: "jarvis_wired",
      usageCategory: "orient",
      sideEffect: "none",
      idempotent: true,
      retrySafe: true,
      requiresConfirmation: false,
      executor: "src/lib/jarvis/core/registry.js#catalogListExecutor",
    },
    (ctx) => catalogListExecutor({ ...ctx, registry }),
  );

  return registry;
}

function lazyPlatformExecutor(capabilityId) {
  return async (ctx) => {
    const { createCoreCapabilityExecutor } = await import("../platform/execute.js");
    return createCoreCapabilityExecutor(capabilityId)(ctx);
  };
}

export function registerPlatformCapabilities(registry) {
  for (const record of listPlatformCapabilityRecords()) {
    if (record.id === "tool.discover") continue;
    registry.register(record, lazyPlatformExecutor(record.id));
  }
  return registry;
}

export function createLiveRegistry() {
  const registry = registerCoreCapabilities(createCapabilityRegistry());
  return registerPlatformCapabilities(registry);
}
