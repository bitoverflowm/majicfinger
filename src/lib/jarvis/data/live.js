import { catalogRealtimeFeeds, getRealtimeSnapshot } from "@/lib/mcp/data/realtime";
import { LIVE_FEED_REGISTRY } from "@/lib/liveFeeds/registry";
import { listRealtimeEndpoints } from "@/lib/realtime/endpointRegistry";
import { describeCatalogSource } from "./catalog.js";
import { datasetRef, getSharedDatasetStore, newDatasetId } from "./datasetStore.js";
import { schemaFromRows, tradeNotionalUsd } from "./missing.js";
import { dataResult, errorResult, unavailableResult } from "./result.js";

const subscriptions = new Map();

export function resetLiveSubscriptions() {
  subscriptions.clear();
}

export function watchDataInputs() {
  return {
    tradeFields: ["timestamp", "venue", "price", "size", "trade_id", "condition_id", "ticker", "side", "outcome"],
    notional: {
      formula: "price * size",
      missing: "If price or size is missing, notional stays missing.",
    },
    predicates: ["trade_notional_gte", "price_change", "volume_change"],
    feeds: catalogRealtimeFeeds().feeds,
    kalshiRegistry: Object.keys(LIVE_FEED_REGISTRY),
    polymarketEndpoints: listRealtimeEndpoints({ integration: "polymarket" }).map((row) => row.endpoint),
    note: "Watch evaluation uses these source fields. One shared feed per exact source subscription.",
  };
}

export function listWatchDataInputs(command) {
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "datasets.refresh",
    operationId: command.operationId || command.commandId || "watch-inputs",
    explanation: "Live subscription and watch inputs come from the existing feed registries.",
    data: watchDataInputs(),
  });
}

function resolveFeed(args) {
  const feed = String(args.feed || args.sourceId || "").trim();
  if (!feed) return { ok: false, reason: "feed required" };
  const described = describeCatalogSource(feed);
  if (described.found && described.availability === "unavailable") {
    return { ok: false, unavailable: true, reason: described.reason };
  }
  const catalog = catalogRealtimeFeeds();
  const known = (catalog.feeds || []).some((row) => row.id === feed || row.endpoint === feed);
  const kalshi = Boolean(LIVE_FEED_REGISTRY[feed]);
  if (!known && !kalshi && !feed.startsWith("polymarket") && !feed.startsWith("kalshi")) {
    return { ok: false, unavailable: true, reason: `Live feed ${feed} is not in the existing registry.` };
  }
  return { ok: true, feed };
}

export async function attachLive(command, deps = {}) {
  const resolved = resolveFeed(command.args || {});
  if (!resolved.ok) {
    return unavailableResult({
      capabilityId: command.capabilityId || "datasets.attach_live",
      operationId: command.operationId || command.commandId || "attach-live",
      explanation: resolved.reason,
    });
  }
  const snapshotFn = deps.getRealtimeSnapshot || getRealtimeSnapshot;
  let snapshot;
  try {
    snapshot = await snapshotFn({
      feed: resolved.feed,
      condition_id: command.args?.condition_id,
      ticker: command.args?.ticker,
      limit: command.args?.limit || 50,
    });
  } catch (err) {
    return errorResult({
      capabilityId: command.capabilityId || "datasets.attach_live",
      operationId: command.operationId || command.commandId || "attach-live",
      explanation: err.message,
    });
  }
  const rows = Array.isArray(snapshot?.rows)
    ? snapshot.rows
    : Array.isArray(snapshot?.trades)
      ? snapshot.trades
      : [];
  const store = deps.store || getSharedDatasetStore();
  let datasetId = newDatasetId();
  let revision = 1;
  if (command.args?.datasetId) {
    const owned = await store.requireOwned(command.actor, command.args.datasetId);
    if (!owned.ok) {
      return errorResult({
        capabilityId: command.capabilityId || "datasets.attach_live",
        operationId: command.operationId || command.commandId || "attach-live",
        explanation: "That dataset is not available to this account.",
        errorCode: owned.reason === "denied" ? "permission_required" : "not_found",
      });
    }
    if (
      command.expectedRevision != null &&
      Number(owned.record.revision) !== Number(command.expectedRevision)
    ) {
      return errorResult({
        capabilityId: command.capabilityId || "datasets.attach_live",
        operationId: command.operationId || command.commandId || "attach-live",
        explanation: "The dataset revision changed before the live attach.",
        errorCode: "revision_conflict",
      });
    }
    datasetId = owned.record.datasetId;
    revision = Number(owned.record.revision || 1);
  }
  const record = await store.put({
    datasetId,
    userId: String(command.actor.userId),
    catalogId: resolved.feed,
    revision,
    expectedRevision: command.args?.datasetId ? revision : undefined,
    rows,
    schema: schemaFromRows(rows),
    complete: false,
    live: true,
    sources: [{ sourceId: resolved.feed, freshness: snapshot?.as_of || "live" }],
  });
  const subscriptionId = `sub_${record.datasetId}`;
  subscriptions.set(subscriptionId, {
    subscriptionId,
    datasetId: record.datasetId,
    userId: String(command.actor.userId),
    feed: resolved.feed,
    stopped: false,
  });
  return dataResult({
    status: rows.length ? "success" : "no_data",
    capabilityId: command.capabilityId || "datasets.attach_live",
    operationId: command.operationId || command.commandId || "attach-live",
    explanation: `Attached live feed ${resolved.feed} using the existing snapshot path.`,
    refs: [datasetRef(record)],
    sources: record.sources,
    counts: { rows: rows.length, returned: rows.length },
    data: {
      subscriptionId,
      datasetId: record.datasetId,
      feed: resolved.feed,
      as_of: snapshot?.as_of || null,
      watchInputs: watchDataInputs(),
      sampleNotionals: rows.slice(0, 5).map((row) => tradeNotionalUsd(row)),
    },
  });
}

export function stopLive(command) {
  const subscriptionId = command.args?.subscriptionId;
  const current = subscriptions.get(subscriptionId);
  if (!current || current.userId !== String(command.actor.userId)) {
    return errorResult({
      capabilityId: command.capabilityId || "datasets.stop",
      operationId: command.operationId || command.commandId || "stop-live",
      explanation: "Live subscription not found.",
      errorCode: "not_found",
    });
  }
  current.stopped = true;
  return dataResult({
    status: "success",
    capabilityId: command.capabilityId || "datasets.stop",
    operationId: command.operationId || command.commandId || "stop-live",
    explanation: `Stopped subscription ${subscriptionId} only.`,
    data: { subscriptionId, stopped: true },
  });
}

export async function refreshLive(command, deps = {}) {
  const subscriptionId = command.args?.subscriptionId;
  const current = subscriptions.get(subscriptionId);
  if (!current || current.userId !== String(command.actor.userId) || current.stopped) {
    return errorResult({
      capabilityId: command.capabilityId || "datasets.refresh",
      operationId: command.operationId || command.commandId || "refresh-live",
      explanation: "Live subscription is missing or stopped.",
      errorCode: "not_found",
    });
  }
  return attachLive(
    {
      ...command,
      capabilityId: "datasets.refresh",
      args: { ...command.args, feed: current.feed, datasetId: current.datasetId },
    },
    deps,
  );
}
