import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";
import { DATA_CAPABILITY_IDS } from "../data/constants.js";
import { executeDataCapability } from "../data/execute.js";
import { WORKSPACE_CAPABILITY_IDS } from "../workspace/executor.js";
import { executeWorkspaceCommand } from "../workspace/executor.js";
import { TERMINAL_EXECUTORS, executeTerminalCapability } from "../terminals/execute.js";
import { deliverClientIntent } from "../ui/clientIntentBus.js";
import { getClientContext, getRunClientContext } from "../ui/clientContextStore.js";
import { isTerminalSurface } from "../terminals/surfaces.js";
import { executeAlertOrWatch } from "./alerts.js";
import { getPlatformWorkspaceStore } from "./stores.js";

const DATA_IDS = new Set([...DATA_CAPABILITY_IDS, "exports.preview", "exports.create", "exports.download"]);
const WORKSPACE_IDS = new Set(WORKSPACE_CAPABILITY_IDS);
const TERMINAL_IDS = new Set(Object.keys(TERMINAL_EXECUTORS));

function asCapabilityResult(partial, fallbackId) {
  return capabilityResultSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    capabilityId: partial.capabilityId || fallbackId,
    operationId: partial.operationId || partial.commandId || "platform-op",
    status: partial.status || "error",
    explanation: partial.explanation || "No explanation.",
    refs: partial.refs || [],
    sources: partial.sources || [],
    ...(partial.revision != null ? { revision: partial.revision } : {}),
    ...(partial.counts ? { counts: partial.counts } : {}),
    ...(partial.cost ? { cost: partial.cost } : {}),
    ...(partial.data !== undefined ? { data: partial.data } : {}),
    ...(partial.followUp ? { followUp: partial.followUp } : {}),
    ...(partial.errorCode ? { errorCode: partial.errorCode } : {}),
  });
}

function boundTerminalSurface(args = {}, context = null) {
  const requested = String(args.surface || args.target?.surface || "").trim();
  const open = String(context?.surface || "").trim();
  const terminalSurface = String(context?.terminal?.surface || "").trim();
  const openProduct = isTerminalSurface(open) && open !== "dashboard" && open !== "projects" ? open : "";
  if (isTerminalSurface(requested) && requested !== "dashboard") return requested;
  if (openProduct) return openProduct;
  if (isTerminalSurface(open)) return open;
  if (isTerminalSurface(terminalSurface) && terminalSurface !== "dashboard") return terminalSurface;
  if (isTerminalSurface(requested)) return requested;
  return "";
}

function workspaceOwns(capabilityId, args = {}) {
  if (!WORKSPACE_IDS.has(capabilityId)) return false;
  if (capabilityId.startsWith("exports.") && (args.datasetId || args.dataset_id)) return false;
  return true;
}

/**
 * Shared product executor. QA invokeCapability and the core registry both call this.
 * Historical pulls keep using the data adapter and the existing historical download path.
 */
export async function executeJarvisCapability(command, deps = {}) {
  const capabilityId = command?.capabilityId;
  const args = command?.args || {};

  if (capabilityId === "tool.discover") {
    const { listIntegratedCapabilities } = await import("./registryRecords.js");
    const family = args.family ? String(args.family) : "";
    const capabilities = listIntegratedCapabilities()
      .filter((row) => !family || row.family === family)
      .map((row) => ({
        id: row.id,
        family: row.family,
        availability: row.availability,
        usageCategory: row.usageCategory,
      }));
    return asCapabilityResult(
      {
        status: "success",
        capabilityId,
        operationId: command.commandId || command.operationId,
        explanation: family
          ? `Capability family ${family} availability.`
          : "Registered capability families and current wiring.",
        data: { capabilities, family: family || null },
      },
      capabilityId,
    );
  }

  if (capabilityId?.startsWith("alerts.") || capabilityId?.startsWith("watch.")) {
    return executeAlertOrWatch(capabilityId, { ...args, operationId: command.commandId }, command);
  }

  if (TERMINAL_IDS.has(capabilityId)) {
    const actor = command?.actor || {};
    const context = getClientContext(actor.userId, actor.clientId) || getRunClientContext(actor.runId);
    const surface = boundTerminalSurface(args, context);
    const local = executeTerminalCapability(capabilityId, {
      ...args,
      clientId: args.clientId || actor.clientId,
      userId: actor.userId,
      surface,
    });
    if (local?.status === "partial" && local?.data?.pending && actor.userId && actor.clientId) {
      const deliveredSurface = surface || local.data.surface;
      const delivered = await deliverClientIntent(
        {
          userId: actor.userId,
          clientId: actor.clientId,
          kind: capabilityId === "terminal.read_state" ? "terminal.read" : capabilityId === "terminal.open" ? "terminal.open" : "terminal.apply",
          surface: deliveredSurface,
          target: { surface: deliveredSurface, clientId: actor.clientId },
          payload: {
            control:
              args.control ||
              args.controlId ||
              ({
                "map.set_view": "set_view",
                "map.set_projection": "set_projection",
                "map.set_filters": args.categoryId || args.category ? "set_category" : args.feed || args.exploreFeedId ? "set_explore_feed" : "set_venues",
                "map.toggle_supported_layer": "toggle_overlay",
              }[capabilityId] || ""),
            args,
          },
        },
        { requireLive: true, timeoutMs: 4000 },
      );
      if (delivered.ok) {
        return asCapabilityResult(
          {
            status: "success",
            capabilityId,
            operationId: command.commandId || local.operationId,
            explanation: `Applied ${capabilityId} on the active client.`,
            data: { state: delivered.readback, clientApplied: true, operationId: delivered.intent.operationId },
          },
          capabilityId,
        );
      }
      if (delivered.reason !== "client_unavailable") {
        return asCapabilityResult(
          {
            status: "error",
            capabilityId,
            operationId: command.commandId || local.operationId,
            explanation: delivered.intent?.ack?.error || "The active client did not acknowledge the view change.",
            errorCode: delivered.reason || delivered.intent?.status || "ack_missing",
            data: { pending: true, surface: deliveredSurface, clientApplied: false },
          },
          capabilityId,
        );
      }
    }
    return local;
  }

  if (workspaceOwns(capabilityId, args)) {
    const store = deps.workspaceStore || (await getPlatformWorkspaceStore());
    return executeWorkspaceCommand(command, store);
  }

  if (DATA_IDS.has(capabilityId) || capabilityId === "catalog.list" || capabilityId === "catalog.describe") {
    return executeDataCapability(command, { ...deps, meteredByCore: deps.meteredByCore === true });
  }

  if (String(capabilityId || "").startsWith("pulse.")) {
    const { executePulseCapability } = await import("../pulse/execute.js");
    return asCapabilityResult(await executePulseCapability(command), capabilityId);
  }

  return asCapabilityResult(
    {
      status: "unavailable",
      capabilityId: capabilityId || "tool.discover",
      operationId: command?.commandId || "unknown",
      explanation: `No product executor owns ${capabilityId}.`,
      errorCode: "unsupported_capability",
    },
    capabilityId || "tool.discover",
  );
}

export async function runExecutor(command, deps = {}) {
  return executeJarvisCapability(command, deps);
}

export async function executeCapability(command, deps = {}) {
  return executeJarvisCapability(command, deps);
}

export function createCoreCapabilityExecutor(capabilityId) {
  return async ({ actor, command, args }) => {
    const outcome = await executeJarvisCapability(
      {
        ...command,
        actor,
        args: args || command.args || {},
        capabilityId,
      },
      { meteredByCore: true },
    );
    return outcome;
  };
}
