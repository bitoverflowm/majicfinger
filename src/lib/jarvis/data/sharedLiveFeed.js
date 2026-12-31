/**
 * One shared live tape per exact source identity.
 * Sheet, chart, dataset refresh, and watches attach as consumers.
 * This module does not start a vendor poll loop; callers refresh the tape once
 * and every consumer reads the same revision.
 */

import {
  createLiveTradeDatasetPollerRegistry,
  liveTradeDatasetPollers,
} from "@/lib/realtime/liveTradeDatasetPoller";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore";
import { mergeRows, rowIdentity } from "./datasetStore.js";
import { withTradeId } from "./liveIdentity.js";

const feeds = new Map();

function emptyFeed(identity) {
  return {
    identity,
    datasetIds: new Set(),
    consumers: new Set(),
    rows: [],
    revision: 0,
    refreshCount: 0,
    ingestCount: 0,
    lastAsOf: null,
    stopped: false,
  };
}

export function getSharedLiveFeed(identity) {
  const key = String(identity || "").trim();
  if (!key) return null;
  if (!feeds.has(key)) feeds.set(key, emptyFeed(key));
  return feeds.get(key);
}

export function resetSharedLiveFeeds() {
  for (const feed of feeds.values()) {
    for (const datasetId of feed.datasetIds) {
      liveTradeDatasetPollers.stopDataset(datasetId);
      liveTradeDatasetStore.clearDataset(datasetId);
    }
  }
  feeds.clear();
}

export function bindDatasetToSharedFeed(identity, datasetId, seedRows = []) {
  const feed = getSharedLiveFeed(identity);
  const id = String(datasetId || "").trim();
  if (!feed || !id) return feed;
  feed.datasetIds.add(id);
  const rows = (Array.isArray(seedRows) ? seedRows : feed.rows).map(withTradeId);
  if (!liveTradeDatasetStore.getDataset(id)) {
    liveTradeDatasetStore.ensureDataset(
      id,
      { venue: "shared", ticker: identity, feedKind: "trades" },
      rows,
    );
  } else if (rows.length) {
    liveTradeDatasetStore.applyBatch(id, rows, { seed: true });
  }
  if (!feed.rows.length && rows.length) {
    feed.rows = mergeRows([], rows);
    feed.revision = Math.max(feed.revision, liveTradeDatasetStore.getRevision(id) || 1);
  }
  return feed;
}

export function ingestSharedLiveRows(identity, incoming, { asOf = null } = {}) {
  const feed = getSharedLiveFeed(identity);
  if (!feed) return { added: 0, revision: 0, rows: [] };
  const rows = (Array.isArray(incoming) ? incoming : []).map(withTradeId);
  const before = new Set(feed.rows.map((row) => rowIdentity(row) || row.trade_id).filter(Boolean));
  const merged = mergeRows(feed.rows, rows);
  const addedRows = merged.filter((row) => {
    const id = rowIdentity(row) || row.trade_id;
    return id && !before.has(id);
  });
  feed.ingestCount += 1;
  if (asOf) feed.lastAsOf = asOf;
  if (!addedRows.length) {
    return { added: 0, revision: feed.revision, rows: feed.rows, addedRows: [] };
  }
  feed.rows = merged;
  feed.revision += 1;
  for (const datasetId of feed.datasetIds) {
    if (!liveTradeDatasetStore.getDataset(datasetId)) {
      liveTradeDatasetStore.ensureDataset(
        datasetId,
        { venue: "shared", ticker: identity, feedKind: "trades" },
        feed.rows,
      );
    } else {
      liveTradeDatasetStore.applyBatch(datasetId, addedRows);
    }
  }
  return { added: addedRows.length, revision: feed.revision, rows: feed.rows, addedRows };
}

export async function refreshSharedLiveFeed(identity, snapshotFn, source = {}) {
  const feed = getSharedLiveFeed(identity);
  if (!feed || feed.stopped) {
    return { added: 0, revision: feed?.revision || 0, rows: feed?.rows || [], skipped: true };
  }
  feed.refreshCount += 1;
  const snapshot = await snapshotFn({
    feed: source.feed,
    condition_id: source.conditionId || source.marketId,
    ticker: source.ticker,
    limit: source.query?.limit || 50,
  });
  const rows = Array.isArray(snapshot?.rows)
    ? snapshot.rows
    : Array.isArray(snapshot?.trades)
      ? snapshot.trades
      : [];
  const ingested = ingestSharedLiveRows(identity, rows, { asOf: snapshot?.as_of || null });
  return { ...ingested, snapshot, refreshCount: feed.refreshCount };
}

export function attachSharedLiveConsumer(identity, consumerId) {
  const feed = getSharedLiveFeed(identity);
  const consumer = String(consumerId || "").trim();
  if (!feed || !consumer) return { attached: false, consumerCount: 0 };
  feed.consumers.add(consumer);
  return { attached: true, consumerCount: feed.consumers.size };
}

export function detachSharedLiveConsumer(identity, consumerId) {
  const feed = getSharedLiveFeed(identity);
  if (!feed) return { remaining: 0 };
  feed.consumers.delete(String(consumerId || "").trim());
  return { remaining: feed.consumers.size };
}

/**
 * Bind a sheet and a chart to the same dataset poller.
 * The second consumer reuses the first transport.
 */
export function bindSheetAndChartToLiveTape({
  datasetId,
  identity,
  sheetConsumerId,
  chartConsumerId,
  pollers = liveTradeDatasetPollers,
  startTransport,
} = {}) {
  const id = String(datasetId || "").trim();
  bindDatasetToSharedFeed(identity, id);
  attachSharedLiveConsumer(identity, sheetConsumerId);
  attachSharedLiveConsumer(identity, chartConsumerId);
  let starts = 0;
  const transport = (...args) => {
    starts += 1;
    if (typeof startTransport === "function") return startTransport(...args);
    return { stop() {} };
  };
  const sheet = pollers.attachConsumer(id, sheetConsumerId, {
    block: { id: sheetConsumerId, datasetId: id, type: "sheet" },
    def: { endpoint: "trades" },
    startTransport: transport,
    handlers: {},
  });
  const chart = pollers.attachConsumer(id, chartConsumerId, {
    block: { id: chartConsumerId, datasetId: id, type: "chart" },
    def: { endpoint: "trades" },
    startTransport: transport,
    handlers: {},
  });
  return {
    sheet,
    chart,
    startCount: pollers.startCount(id),
    consumerCount: pollers.consumerCount(id),
    transportStarts: starts,
    sharedRevision: getSharedLiveFeed(identity)?.revision || 0,
    datasetRevision: liveTradeDatasetStore.getRevision(id) || 0,
  };
}

export function sharedLiveFeedStats(identity) {
  const feed = getSharedLiveFeed(identity);
  if (!feed) {
    return { refreshCount: 0, ingestCount: 0, revision: 0, rowCount: 0, consumerCount: 0, datasetIds: [] };
  }
  return {
    refreshCount: feed.refreshCount,
    ingestCount: feed.ingestCount,
    revision: feed.revision,
    rowCount: feed.rows.length,
    consumerCount: feed.consumers.size,
    datasetIds: [...feed.datasetIds],
    lastAsOf: feed.lastAsOf,
    stopped: feed.stopped,
  };
}

export function markSharedLiveFeedStopped(identity, stopped = true) {
  const feed = getSharedLiveFeed(identity);
  if (feed) feed.stopped = Boolean(stopped);
}

export function restoreSharedLiveFeed(identity, rows, revision = 1) {
  const feed = getSharedLiveFeed(identity);
  feed.rows = mergeRows([], (rows || []).map(withTradeId));
  feed.revision = revision || 1;
  feed.stopped = false;
  return feed;
}

export { createLiveTradeDatasetPollerRegistry };
