import { catalogRealtimeFeeds, getRealtimeSnapshot } from "@/lib/mcp/data/realtime";
import { LIVE_FEED_REGISTRY } from "@/lib/liveFeeds/registry";
import { listRealtimeEndpoints } from "@/lib/realtime/endpointRegistry";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore";
import { describeCatalogSource } from "./catalog.js";
import { datasetRef, getSharedDatasetStore, newDatasetId } from "./datasetStore.js";
import { schemaFromRows, tradeNotionalUsd } from "./missing.js";
import { dataResult, errorResult, unavailableResult } from "./result.js";
import { resolveLiveSource } from "./liveIdentity.js";
import {
  bindDatasetToSharedFeed,
  ingestSharedLiveRows,
  markSharedLiveFeedStopped,
  refreshSharedLiveFeed,
  resetSharedLiveFeeds,
  restoreSharedLiveFeed,
  sharedLiveFeedStats,
} from "./sharedLiveFeed.js";
import {
  clearLiveSubscriptions,
  getLiveSubscriptionByDataset,
  newSubscriptionId,
  putLiveSubscription,
  requireOwnedSubscription,
} from "./liveSubscriptionStore.js";

export function resetLiveSubscriptions() {
  resetSharedLiveFeeds();
}

export async function resetDurableLiveState() {
  resetLiveSubscriptions();
  await clearLiveSubscriptions();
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
  const aliased = feed === "polymarket" || feed === "kalshi" || feed.startsWith("polymarket") || feed.startsWith("kalshi");
  if (!known && !kalshi && !aliased) {
    return { ok: false, unavailable: true, reason: `Live feed ${feed} is not in the existing registry.` };
  }
  return { ok: true, feed };
}

function snapshotRows(snapshot) {
  if (Array.isArray(snapshot?.rows)) return snapshot.rows;
  if (Array.isArray(snapshot?.trades)) return snapshot.trades;
  return [];
}

function denied(command, capabilityId, operationId) {
  return dataResult({
    status: "permission_required",
    capabilityId,
    operationId,
    explanation: "This dataset belongs to another account.",
    errorCode: "TENANT_DENIED",
  });
}

async function persistLiveDataset({ store, actor, datasetId, source, rows, revision, snapshot, existing }) {
  const record = await store.put({
    ...(existing || {}),
    datasetId,
    userId: String(actor.userId),
    catalogId: source.feed,
    revision,
    expectedRevision: existing ? existing.revision : undefined,
    rows,
    schema: schemaFromRows(rows),
    complete: false,
    live: true,
    liveStopped: false,
    liveSource: {
      feed: source.feed,
      venue: source.venue,
      conditionId: source.conditionId,
      ticker: source.ticker,
      marketId: source.marketId,
      identity: source.identity,
      query: source.query,
    },
    sourceIdentity: source.identity,
    query: source.marketId,
    sources: [
      {
        sourceId: source.feed,
        venue: source.venue,
        freshness: snapshot?.as_of || "live",
        coverage: source.marketId,
      },
    ],
    markets: [{ marketId: source.marketId, venue: source.venue, ticker: source.ticker, conditionId: source.conditionId }],
  });
  bindDatasetToSharedFeed(source.identity, record.datasetId, rows);
  return record;
}

export async function attachLive(command, deps = {}) {
  const capabilityId = command.capabilityId || "datasets.attach_live";
  const operationId = command.operationId || command.commandId || "attach-live";
  const resolved = resolveFeed(command.args || {});
  if (!resolved.ok) {
    return unavailableResult({
      capabilityId,
      operationId,
      explanation: resolved.reason,
    });
  }
  const source = resolveLiveSource({ ...command.args, feed: command.args?.feed || resolved.feed });
  if (!source.ok) {
    return errorResult({
      capabilityId,
      operationId,
      explanation: source.reason,
      errorCode: "market_identity_required",
    });
  }

  const store = deps.store || getSharedDatasetStore();
  const requestedId = String(command.args?.datasetId || "").trim();
  let existing = null;
  if (requestedId) {
    const owned = await store.requireOwned(command.actor, requestedId);
    if (!owned.ok) {
      if (owned.reason === "denied") return denied(command, capabilityId, operationId);
      return errorResult({
        capabilityId,
        operationId,
        explanation: "Existing dataset not found. New dataset IDs are generated on the server.",
        errorCode: "not_found",
      });
    }
    existing = owned.record;
    const expectedRevision = command.expectedRevision ?? command.args?.expectedRevision;
    if (expectedRevision != null && Number(existing.revision) !== Number(expectedRevision)) {
      return errorResult({
        capabilityId,
        operationId,
        explanation: "The dataset revision changed before the live attach.",
        errorCode: "revision_conflict",
      });
    }
  }

  const snapshotFn = deps.getRealtimeSnapshot || getRealtimeSnapshot;
  let snapshot;
  try {
    snapshot = await snapshotFn({
      feed: source.feed,
      condition_id: source.conditionId || source.marketId,
      ticker: source.ticker,
      limit: command.args?.limit || 50,
    });
  } catch (err) {
    return errorResult({
      capabilityId,
      operationId,
      explanation: err.message,
    });
  }

  const incoming = snapshotRows(snapshot);
  const datasetId = existing?.datasetId || newDatasetId();
  let record;
  if (existing) {
    const ingested = ingestSharedLiveRows(source.identity, incoming, { asOf: snapshot?.as_of || null });
    const currentRows = await store.readRows(existing.datasetId);
    const mergedCountBefore = currentRows.length;
    record = await persistLiveDataset({
      store,
      actor: command.actor,
      datasetId,
      source,
      rows: ingested.rows.length ? ingested.rows : currentRows,
      revision: ingested.added ? (existing.revision || 1) + 1 : existing.revision || 1,
      snapshot,
      existing,
    });
    if (!ingested.added && mergedCountBefore) {
      record = await store.get(datasetId);
    }
  } else {
    restoreSharedLiveFeed(source.identity, incoming, 1);
    record = await persistLiveDataset({
      store,
      actor: command.actor,
      datasetId,
      source,
      rows: incoming,
      revision: 1,
      snapshot,
      existing: null,
    });
  }

  const subscription =
    (await getLiveSubscriptionByDataset(record.datasetId)) ||
    (await putLiveSubscription({
      subscriptionId: newSubscriptionId(),
      userId: String(command.actor.userId),
      datasetId: record.datasetId,
      sourceIdentity: source.identity,
      feed: source.feed,
      venue: source.venue,
      conditionId: source.conditionId,
      ticker: source.ticker,
      marketId: source.marketId,
      query: source.query,
      stopped: false,
      consumers: [],
      lastAsOf: snapshot?.as_of || "",
      charge: existing?.charge || { charged: false, reason: "live_attach" },
    }));

  if (subscription.stopped) {
    await putLiveSubscription({ ...subscription, stopped: false, lastAsOf: snapshot?.as_of || subscription.lastAsOf });
  }

  const rows = await store.readRows(record.datasetId);
  return dataResult({
    status: rows.length ? "success" : "no_data",
    capabilityId,
    operationId,
    revision: record.revision,
    explanation: `Attached live feed ${source.feed} for market ${source.marketId} on one shared tape.`,
    refs: [datasetRef(record)],
    sources: record.sources,
    counts: { rows: rows.length, returned: rows.length },
    cost: { estimatedCredits: 0, chargedCredits: 0 },
    data: {
      subscriptionId: subscription.subscriptionId,
      datasetId: record.datasetId,
      feed: source.feed,
      marketId: source.marketId,
      condition_id: source.conditionId || source.marketId,
      ticker: source.ticker || null,
      sourceIdentity: source.identity,
      as_of: snapshot?.as_of || null,
      live: true,
      watchInputs: watchDataInputs(),
      sampleNotionals: rows.slice(0, 5).map((row) => tradeNotionalUsd(row)),
      sharedFeed: sharedLiveFeedStats(source.identity),
    },
  });
}

export async function stopLive(command, deps = {}) {
  const capabilityId = command.capabilityId || "datasets.stop";
  const operationId = command.operationId || command.commandId || "stop-live";
  const owned = await requireOwnedSubscription(command.actor, {
    subscriptionId: command.args?.subscriptionId,
    datasetId: command.args?.datasetId,
  });
  if (!owned.ok) {
    if (owned.reason === "denied") return denied(command, capabilityId, operationId);
    return errorResult({
      capabilityId,
      operationId,
      explanation: "Live subscription not found.",
      errorCode: "not_found",
    });
  }
  const store = deps.store || getSharedDatasetStore();
  const datasetOwned = await store.requireOwned(command.actor, owned.record.datasetId);
  if (!datasetOwned.ok) return denied(command, capabilityId, operationId);

  const saved = await putLiveSubscription({ ...owned.record, stopped: true });
  markSharedLiveFeedStopped(owned.record.sourceIdentity, true);
  const record = datasetOwned.record;
  await store.put({
    ...record,
    live: true,
    liveStopped: true,
  });
  return dataResult({
    status: "success",
    capabilityId,
    operationId,
    revision: record.revision,
    explanation: `Stopped subscription ${saved.subscriptionId} only. Historical rows stay on the dataset.`,
    refs: [datasetRef(record)],
    data: {
      subscriptionId: saved.subscriptionId,
      datasetId: record.datasetId,
      stopped: true,
      rowCount: record.rowCount,
    },
  });
}

export async function refreshLive(command, deps = {}) {
  const capabilityId = command.capabilityId || "datasets.refresh";
  const operationId = command.operationId || command.commandId || "refresh-live";
  const owned = await requireOwnedSubscription(command.actor, {
    subscriptionId: command.args?.subscriptionId,
    datasetId: command.args?.datasetId,
  });
  if (!owned.ok) {
    if (owned.reason === "denied") return denied(command, capabilityId, operationId);
    return errorResult({
      capabilityId,
      operationId,
      explanation: "Live subscription is missing or stopped.",
      errorCode: "not_found",
    });
  }
  if (owned.record.stopped) {
    return errorResult({
      capabilityId,
      operationId,
      explanation: "Live subscription is missing or stopped.",
      errorCode: "not_found",
    });
  }

  const store = deps.store || getSharedDatasetStore();
  const datasetOwned = await store.requireOwned(command.actor, owned.record.datasetId);
  if (!datasetOwned.ok) return denied(command, capabilityId, operationId);

  const source = {
    feed: owned.record.feed,
    venue: owned.record.venue,
    conditionId: owned.record.conditionId,
    ticker: owned.record.ticker,
    marketId: owned.record.marketId,
    identity: owned.record.sourceIdentity,
    query: owned.record.query || {},
  };
  const snapshotFn = deps.getRealtimeSnapshot || getRealtimeSnapshot;
  let refreshed;
  try {
    refreshed = await refreshSharedLiveFeed(source.identity, snapshotFn, source);
  } catch (err) {
    return errorResult({
      capabilityId,
      operationId,
      explanation: err.message,
    });
  }

  const existingRows = await store.readRows(owned.record.datasetId);
  const merged = refreshed.rows?.length ? refreshed.rows : existingRows;
  let record = datasetOwned.record;
  if (refreshed.added) {
    record = await persistLiveDataset({
      store,
      actor: command.actor,
      datasetId: record.datasetId,
      source,
      rows: merged,
      revision: (record.revision || 1) + 1,
      snapshot: refreshed.snapshot,
      existing: record,
    });
  }
  await putLiveSubscription({
    ...owned.record,
    lastAsOf: refreshed.snapshot?.as_of || owned.record.lastAsOf,
  });

  const rows = await store.readRows(record.datasetId);
  return dataResult({
    status: rows.length ? "success" : "no_data",
    capabilityId,
    operationId,
    revision: record.revision,
    explanation: `Refreshed shared live tape for ${source.marketId} without resetting revision or market identity.`,
    refs: [datasetRef(record)],
    sources: record.sources,
    counts: { rows: rows.length, returned: rows.length },
    cost: { estimatedCredits: 0, chargedCredits: 0 },
    data: {
      subscriptionId: owned.record.subscriptionId,
      datasetId: record.datasetId,
      feed: source.feed,
      marketId: source.marketId,
      condition_id: source.conditionId || source.marketId,
      ticker: source.ticker || null,
      sourceIdentity: source.identity,
      added: refreshed.added || 0,
      as_of: refreshed.snapshot?.as_of || owned.record.lastAsOf || null,
      sharedFeed: sharedLiveFeedStats(source.identity),
    },
  });
}

export async function reloadLiveDataset(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const datasetId = command.args?.datasetId;
  const owned = await store.requireOwned(command.actor, datasetId);
  if (!owned.ok) {
    return { ok: false, reason: owned.reason };
  }
  const subscription = await getLiveSubscriptionByDataset(datasetId);
  if (subscription && String(subscription.userId) !== String(command.actor.userId)) {
    return { ok: false, reason: "denied" };
  }
  const rows = await store.readRows(datasetId);
  const identity = owned.record.sourceIdentity || subscription?.sourceIdentity;
  if (identity) {
    restoreSharedLiveFeed(identity, rows, owned.record.revision || 1);
    bindDatasetToSharedFeed(identity, datasetId, rows);
    if (subscription?.stopped || owned.record.liveStopped) {
      markSharedLiveFeedStopped(identity, true);
    }
  } else if (!liveTradeDatasetStore.getDataset(datasetId) && rows.length) {
    liveTradeDatasetStore.ensureDataset(
      datasetId,
      { venue: "shared", ticker: datasetId, feedKind: "trades" },
      rows,
    );
  }
  return {
    ok: true,
    record: owned.record,
    subscription,
    rows,
    revision: owned.record.revision,
    stopped: Boolean(subscription?.stopped || owned.record.liveStopped),
    source: owned.record.liveSource || null,
  };
}

export async function ingestLiveFixtureTrade(command, deps = {}) {
  const store = deps.store || getSharedDatasetStore();
  const owned = await store.requireOwned(command.actor, command.args?.datasetId);
  if (!owned.ok) return { ok: false, reason: owned.reason };
  const identity = owned.record.sourceIdentity;
  if (!identity) return { ok: false, reason: "missing_identity" };
  const ingested = ingestSharedLiveRows(identity, command.args?.rows || [command.args?.row].filter(Boolean));
  let record = owned.record;
  if (ingested.added) {
    record = await store.put({
      ...record,
      rows: ingested.rows,
      revision: (record.revision || 1) + 1,
      live: true,
    });
  }
  return { ok: true, ingested, record };
}
