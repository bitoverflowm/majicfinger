import { getSharedDatasetStore, rowIdentity } from "../data/datasetStore.js";
import { tradeNotionalUsd } from "../data/missing.js";
import { tradeKey } from "../data/liveIdentity.js";
import { ingestSharedLiveRows, restoreSharedLiveFeed, sharedLiveFeedStats } from "../data/sharedLiveFeed.js";
import {
  claimWatch,
  insertNotification,
  listDueWatches,
  newNotificationId,
  releaseWatch,
} from "./watchStore.js";

const EVALUATE_EVERY_MS = 5_000;

function seenSet(watch) {
  return new Set((watch.seenTradeIds || []).map(String));
}

export async function seedWatchCheckpoint(watch, rows) {
  const seen = [...seenSet(watch)];
  for (const row of rows || []) {
    const id = tradeKey(row) || rowIdentity(row);
    if (id && !seen.includes(id)) seen.push(id);
  }
  return seen;
}

export async function evaluateWatch(watch, { store = getSharedDatasetStore(), rows = null } = {}) {
  if (!watch || watch.status !== "active") {
    return { fired: 0, skipped: watch?.status || "missing" };
  }
  const datasetRows = rows || (watch.datasetId ? await store.readRows(watch.datasetId) : []);
  const seen = seenSet(watch);
  let fired = 0;
  const notifications = [];
  for (const row of datasetRows) {
    const tradeId = tradeKey(row) || rowIdentity(row);
    if (!tradeId || seen.has(tradeId)) continue;
    seen.add(tradeId);
    if (watch.predicate !== "trade_notional_gte") continue;
    const notional = tradeNotionalUsd(row);
    if (notional == null) continue;
    if (!(Number(watch.threshold) >= 0) || notional < Number(watch.threshold)) continue;
    const dedupKey = `${watch.watchId}:${watch.sourceIdentity}:${tradeId}:${watch.threshold}`;
    const inserted = await insertNotification({
      notificationId: newNotificationId(),
      dedupKey,
      userId: watch.userId,
      watchId: watch.watchId,
      datasetId: watch.datasetId,
      sourceIdentity: watch.sourceIdentity,
      marketId: watch.marketId,
      tradeId,
      predicate: watch.predicate,
      threshold: watch.threshold,
      notionalUsd: notional,
      payload: {
        price: row.price ?? null,
        size: row.size ?? row.count ?? null,
        venue: row.venue || watch.venue,
        timestamp: row.timestamp || row.t || null,
      },
    });
    if (inserted.inserted) {
      fired += 1;
      notifications.push(inserted.record);
    }
  }
  return {
    fired,
    notifications,
    seenTradeIds: [...seen],
    lastEvaluatedRevision: watch.lastEvaluatedRevision,
  };
}

export async function tickDurableWatches({
  workerId = "watch-worker",
  now = new Date(),
  store = getSharedDatasetStore(),
  refreshFeed = null,
} = {}) {
  const due = await listDueWatches(now);
  const refreshed = new Set();
  const results = [];
  for (const candidate of due) {
    const claimed = await claimWatch({ watchId: candidate.watchId, workerId, now });
    if (!claimed) continue;
    try {
      if (refreshFeed && claimed.sourceIdentity && !refreshed.has(claimed.sourceIdentity)) {
        await refreshFeed(claimed);
        refreshed.add(claimed.sourceIdentity);
      } else if (claimed.datasetId && claimed.sourceIdentity) {
        const rows = await store.readRows(claimed.datasetId);
        restoreSharedLiveFeed(claimed.sourceIdentity, rows, claimed.lastEvaluatedRevision || 1);
        ingestSharedLiveRows(claimed.sourceIdentity, rows);
      }
      const evaluated = await evaluateWatch(claimed, { store });
      const saved = await releaseWatch(claimed.watchId, {
        seenTradeIds: evaluated.seenTradeIds,
        lastEvaluatedAt: now,
        nextEvaluateAt: new Date(now.getTime() + EVALUATE_EVERY_MS),
        lastEvaluatedRevision: claimed.datasetId
          ? (await store.get(claimed.datasetId))?.revision || claimed.lastEvaluatedRevision
          : claimed.lastEvaluatedRevision,
      });
      results.push({
        watchId: claimed.watchId,
        fired: evaluated.fired,
        status: saved?.status,
        sharedFeed: claimed.sourceIdentity ? sharedLiveFeedStats(claimed.sourceIdentity) : null,
      });
    } catch (err) {
      await releaseWatch(claimed.watchId, {
        nextEvaluateAt: new Date(now.getTime() + EVALUATE_EVERY_MS),
      });
      results.push({ watchId: claimed.watchId, error: err.message });
    }
  }
  return { evaluated: results.length, results, refreshedIdentities: [...refreshed] };
}
