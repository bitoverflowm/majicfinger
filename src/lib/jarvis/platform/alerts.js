import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";
import { executeTerminalCapability } from "../terminals/execute.js";
import { getSharedDatasetStore } from "../data/datasetStore.js";
import { getLiveSubscriptionByDataset } from "../data/liveSubscriptionStore.js";
import { tradeKey } from "../data/liveIdentity.js";
import { evaluateWatch, seedWatchCheckpoint } from "./watchEngine.js";
import {
  getWatch,
  listNotifications,
  listWatches,
  newWatchId,
  putWatch,
  requireOwnedWatch,
} from "./watchStore.js";

function result(partial) {
  return capabilityResultSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    refs: [],
    sources: [],
    ...partial,
  });
}

function alertSurface(capabilityId, args) {
  if (capabilityId.startsWith("watch.")) return args.surface || "markets";
  return args.surface || "markets";
}

function operationIdOf(command, args) {
  return command?.commandId || command?.operationId || args.operationId || "alert-op";
}

function actorOf(command, args) {
  return command?.actor || args.actor || null;
}

function durableWatchId(args) {
  return String(args.watchId || args.alertId || args.id || "").trim();
}

function permission(capabilityId, operationId, explanation = "Sign in to manage watches.") {
  return result({
    status: "permission_required",
    capabilityId,
    operationId,
    explanation,
    errorCode: "SIGNED_OUT",
  });
}

/**
 * Durable watches use shared authorized feeds and a persistent inbox.
 * Terminal pause/resume stays on the existing live surfaces when no watch id is given.
 */
export async function executeAlertOrWatch(capabilityId, args = {}, command = {}) {
  const operationId = operationIdOf(command, args);
  const actor = actorOf(command, args);

  if (
    (capabilityId === "alerts.pause" || capabilityId === "watch.pause" || capabilityId === "alerts.resume" || capabilityId === "watch.resume") &&
    !durableWatchId(args)
  ) {
    const surface = alertSurface(capabilityId, args);
    if (capabilityId === "alerts.pause" || capabilityId === "watch.pause") {
      return executeTerminalCapability("terminal.apply_controls", {
        ...args,
        surface,
        control: args.control || "pause_alerts",
        value: true,
        paused: true,
      });
    }
    return executeTerminalCapability("terminal.apply_controls", {
      ...args,
      surface,
      control: args.control || "pause_alerts",
      value: false,
      paused: false,
    });
  }

  if ((capabilityId === "alerts.list" || capabilityId === "watch.list") && !actor?.userId) {
    const surface = alertSurface(capabilityId, args);
    const state = executeTerminalCapability("terminal.read_state", { ...args, surface });
    return result({
      status: state.status === "success" || state.status === "partial" ? state.status : "unavailable",
      capabilityId,
      operationId: state.operationId,
      explanation:
        state.status === "success" || state.status === "partial"
          ? "Read alert state from the active terminal surface."
          : state.explanation,
      data: state.data,
      errorCode: state.errorCode,
    });
  }

  if (!actor?.userId) return permission(capabilityId, operationId);

  if (capabilityId === "alerts.list" || capabilityId === "watch.list") {
    const watches = await listWatches(actor.userId);
    const notifications = await listNotifications(actor.userId);
    return result({
      status: "success",
      capabilityId,
      operationId,
      explanation: `Listed ${watches.length} durable watches and ${notifications.length} inbox alerts.`,
      counts: { returned: watches.length, matched: notifications.length },
      data: { watches, notifications },
    });
  }

  if (capabilityId === "alerts.create" || capabilityId === "watch.create") {
    return createWatch(capabilityId, args, actor, operationId);
  }
  if (capabilityId === "alerts.update" || capabilityId === "watch.update") {
    return updateWatch(capabilityId, args, actor, operationId);
  }
  if (capabilityId === "alerts.pause" || capabilityId === "watch.pause") {
    return setWatchStatus(capabilityId, args, actor, operationId, "paused");
  }
  if (capabilityId === "alerts.resume" || capabilityId === "watch.resume") {
    return setWatchStatus(capabilityId, args, actor, operationId, "active");
  }
  if (capabilityId === "alerts.delete" || capabilityId === "watch.delete") {
    return setWatchStatus(capabilityId, args, actor, operationId, "canceled");
  }

  return result({
    status: "unavailable",
    capabilityId,
    operationId,
    explanation: "That alert operation is not available.",
    errorCode: "alert_operation_unavailable",
  });
}

async function createWatch(capabilityId, args, actor, operationId) {
  const store = getSharedDatasetStore();
  const datasetId = String(args.datasetId || "").trim();
  if (!datasetId) {
    return result({
      status: "needs_clarification",
      capabilityId,
      operationId,
      explanation: "A watch needs the owned live datasetId and an exact market identity.",
      errorCode: "dataset_required",
    });
  }
  const owned = await store.requireOwned(actor, datasetId);
  if (!owned.ok) {
    return result({
      status: owned.reason === "denied" ? "permission_required" : "error",
      capabilityId,
      operationId,
      explanation: owned.reason === "denied" ? "This dataset belongs to another account." : "Dataset not found.",
      errorCode: owned.reason === "denied" ? "TENANT_DENIED" : "not_found",
    });
  }
  const threshold = Number(args.threshold ?? args.notionalUsd ?? args.minNotional);
  if (!Number.isFinite(threshold) || threshold < 0) {
    return result({
      status: "needs_clarification",
      capabilityId,
      operationId,
      explanation: "Set an individual-trade USD notional threshold. Missing prices stay missing and do not fire.",
      errorCode: "threshold_required",
    });
  }
  const subscription = await getLiveSubscriptionByDataset(datasetId);
  const source = owned.record.liveSource || {};
  const marketId = String(args.marketId || args.condition_id || args.ticker || source.marketId || subscription?.marketId || "").trim();
  if (!marketId) {
    return result({
      status: "needs_clarification",
      capabilityId,
      operationId,
      explanation: "Exact market ID is required for a live watch.",
      errorCode: "market_identity_required",
    });
  }
  const rows = await store.readRows(datasetId);
  const seenTradeIds = await seedWatchCheckpoint({ seenTradeIds: [] }, rows);
  const watch = await putWatch({
    watchId: newWatchId(),
    userId: String(actor.userId),
    kind: capabilityId.startsWith("alerts.") ? "alert" : "watch",
    datasetId,
    sourceIdentity: owned.record.sourceIdentity || subscription?.sourceIdentity || "",
    feed: source.feed || subscription?.feed || "",
    venue: source.venue || subscription?.venue || "",
    marketId,
    conditionId: source.conditionId || subscription?.conditionId || "",
    ticker: source.ticker || subscription?.ticker || "",
    predicate: args.predicate || "trade_notional_gte",
    threshold,
    status: "active",
    seenTradeIds,
    lastEvaluatedRevision: owned.record.revision || 1,
    lastEvaluatedAt: new Date(),
    nextEvaluateAt: new Date(),
    leaseOwner: null,
    leaseUntil: null,
    jobId: "",
  });
  return result({
    status: "success",
    capabilityId,
    operationId,
    explanation: `Watch ${watch.watchId} is active on market ${marketId}. Existing tape rows will not replay as alerts.`,
    refs: [{ kind: "dataset", datasetId, revision: owned.record.revision }],
    cost: { estimatedCredits: 0, chargedCredits: 0 },
    data: { watch, seenTradeCount: seenTradeIds.length, tradeKeys: rows.map((row) => tradeKey(row)).filter(Boolean) },
  });
}

async function updateWatch(capabilityId, args, actor, operationId) {
  const owned = await requireOwnedWatch(actor, durableWatchId(args));
  if (!owned.ok) {
    return result({
      status: owned.reason === "denied" ? "permission_required" : "error",
      capabilityId,
      operationId,
      explanation: owned.reason === "denied" ? "This watch belongs to another account." : "Watch not found.",
      errorCode: owned.reason === "denied" ? "TENANT_DENIED" : "not_found",
    });
  }
  const next = { ...owned.record };
  if (args.threshold != null || args.notionalUsd != null) {
    const threshold = Number(args.threshold ?? args.notionalUsd);
    if (!Number.isFinite(threshold) || threshold < 0) {
      return result({
        status: "needs_clarification",
        capabilityId,
        operationId,
        explanation: "Threshold must be a finite USD notional.",
        errorCode: "threshold_required",
      });
    }
    next.threshold = threshold;
  }
  const saved = await putWatch(next);
  return result({
    status: "success",
    capabilityId,
    operationId,
    explanation: `Updated watch ${saved.watchId}.`,
    data: { watch: saved },
  });
}

async function setWatchStatus(capabilityId, args, actor, operationId, status) {
  const owned = await requireOwnedWatch(actor, durableWatchId(args));
  if (!owned.ok) {
    return result({
      status: owned.reason === "denied" ? "permission_required" : "error",
      capabilityId,
      operationId,
      explanation: owned.reason === "denied" ? "This watch belongs to another account." : "Watch not found.",
      errorCode: owned.reason === "denied" ? "TENANT_DENIED" : "not_found",
    });
  }
  const saved = await putWatch({
    ...owned.record,
    status,
    nextEvaluateAt: status === "active" ? new Date() : owned.record.nextEvaluateAt,
    leaseOwner: null,
    leaseUntil: null,
  });
  return result({
    status: "success",
    capabilityId,
    operationId,
    explanation:
      status === "canceled"
        ? `Canceled watch ${saved.watchId}. New evaluation stops immediately.`
        : `${status === "paused" ? "Paused" : "Resumed"} watch ${saved.watchId}.`,
    data: { watch: saved },
  });
}

export { evaluateWatch, getWatch };
