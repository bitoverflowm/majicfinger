import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { createDatasetStore, resetSharedDatasetStore } from "./datasetStore.js";
import { executeDataCapability } from "./execute.js";
import {
  ingestLiveFixtureTrade,
  reloadLiveDataset,
  resetDurableLiveState,
} from "./live.js";
import { bindSheetAndChartToLiveTape, resetSharedLiveFeeds, sharedLiveFeedStats } from "./sharedLiveFeed.js";
import { liveTradeDatasetPollers } from "@/lib/realtime/liveTradeDatasetPoller";
import { executeAlertOrWatch } from "../platform/alerts.js";
import { tickDurableWatches } from "../platform/watchEngine.js";
import { clearWatchState, listNotifications } from "../platform/watchStore.js";
import { executeJarvisCapability } from "../platform/execute.js";

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../qa/fixtures/sports-live.json"), "utf8"),
);
const MARKET = fixture.fixtureCatalog[0].markets[0].marketId;
const KICKOFF = fixture.fixtureCatalog[0].kickoff;

const actor = {
  schemaVersion: JARVIS_CONTRACT_VERSION,
  userId: "live-fixture-user-a",
  authKind: "preview_fixture",
  isOwner: false,
  hasMembership: true,
  scopes: ["data.read", "workspace.write"],
  locale: "en-US",
  timezone: "America/New_York",
  authorizedProjectIds: [],
};

const other = { ...actor, userId: "live-fixture-user-b" };

function command(capabilityId, args = {}, who = actor) {
  return {
    capabilityId,
    commandId: `cmd-${capabilityId}`,
    operationId: `op-${capabilityId}`,
    actor: who,
    args,
  };
}

function tape(trades) {
  return async () => ({
    as_of: "fixture",
    rows: trades,
  });
}

function trade(id, extras = {}) {
  return {
    timestamp: KICKOFF,
    venue: "polymarket",
    price: 0.55,
    size: 20,
    trade_id: id,
    condition_id: MARKET,
    ...extras,
  };
}

before(async () => {
  await dbConnect();
});

beforeEach(async () => {
  resetSharedLiveFeeds();
  liveTradeDatasetPollers.clear();
  await resetDurableLiveState();
  await clearWatchState();
  resetSharedDatasetStore();
  await createDatasetStore().clear();
});

after(async () => {
  await mongoose.disconnect();
});

test("live attach generates a server dataset id and keeps exact sports market identity", async () => {
  const store = createDatasetStore();
  const attached = await executeDataCapability(
    command("datasets.attach_live", {
      feed: "polymarket",
      condition_id: MARKET,
      datasetId: "client-chosen-id",
    }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1")]) },
  );
  assert.equal(attached.status, "error");
  assert.equal(attached.errorCode, "not_found");

  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1")]) },
  );
  assert.equal(created.status, "success");
  assert.match(created.data.datasetId, /^ds_/);
  assert.notEqual(created.data.datasetId, "client-chosen-id");
  assert.equal(created.data.marketId, MARKET);
  assert.equal(created.data.condition_id, MARKET);
  const record = await store.get(created.data.datasetId);
  assert.equal(record.liveSource.marketId, MARKET);
  assert.equal(record.revision, 1);
  assert.equal(record.rowCount, 1);
});

test("refresh keeps ticker and condition, increments revision, and does not reset history", async () => {
  const store = createDatasetStore();
  const firstRows = [trade("fixture-trade-1")];
  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket:trades", condition_id: MARKET, ticker: "BILLS-ML" }),
    { store, getRealtimeSnapshot: tape(firstRows) },
  );
  const refreshed = await executeDataCapability(
    command("datasets.refresh", { subscriptionId: created.data.subscriptionId }),
    {
      store,
      getRealtimeSnapshot: tape([trade("fixture-trade-1"), trade("fixture-trade-2", { price: 0.6, size: 10 })]),
    },
  );
  assert.equal(refreshed.status, "success");
  assert.equal(refreshed.data.marketId, MARKET);
  assert.equal(refreshed.data.condition_id, MARKET);
  assert.equal(refreshed.data.ticker, "BILLS-ML");
  assert.equal(refreshed.revision, 2);
  const rows = await store.readRows(created.data.datasetId);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => row.trade_id).sort(),
    ["fixture-trade-1", "fixture-trade-2"],
  );
});

test("sheet and chart share one live tape and one poller start", async () => {
  const store = createDatasetStore();
  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1")]) },
  );
  const bound = bindSheetAndChartToLiveTape({
    datasetId: created.data.datasetId,
    identity: created.data.sourceIdentity,
    sheetConsumerId: "page:sheet-bills",
    chartConsumerId: "page:chart-bills",
  });
  assert.equal(bound.sheet.started, true);
  assert.equal(bound.chart.reused, true);
  assert.equal(bound.startCount, 1);
  assert.equal(bound.transportStarts, 1);
  assert.equal(bound.consumerCount, 2);
});

test("foreign account cannot refresh or overwrite a live dataset", async () => {
  const store = createDatasetStore();
  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1")]) },
  );
  const stolen = await executeDataCapability(
    command("datasets.refresh", { datasetId: created.data.datasetId, subscriptionId: created.data.subscriptionId }, other),
    { store, getRealtimeSnapshot: tape([trade("attacker-trade")]) },
  );
  assert.equal(stolen.status, "permission_required");
  const overwrite = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET, datasetId: created.data.datasetId }, other),
    { store, getRealtimeSnapshot: tape([trade("attacker-trade")]) },
  );
  assert.equal(overwrite.status, "permission_required");
  const rows = await store.readRows(created.data.datasetId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].trade_id, "fixture-trade-1");
});

test("sports fixture watch fires once for a new qualifying trade after reload", async () => {
  const store = createDatasetStore();
  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1", { price: 0.4, size: 10 })]) },
  );
  bindSheetAndChartToLiveTape({
    datasetId: created.data.datasetId,
    identity: created.data.sourceIdentity,
    sheetConsumerId: "page:sheet-bills",
    chartConsumerId: "page:chart-bills",
  });

  const watch = await executeAlertOrWatch(
    "watch.create",
    { datasetId: created.data.datasetId, threshold: 100, marketId: MARKET },
    command("watch.create"),
  );
  assert.equal(watch.status, "success");
  const refreshFeed = async () => {};
  const backfillTick = await tickDurableWatches({ workerId: "watch-a", now: new Date(Date.now() + 10_000), refreshFeed });
  assert.equal(backfillTick.results[0].fired, 0);

  resetSharedLiveFeeds();
  liveTradeDatasetPollers.clear();
  const reloaded = await reloadLiveDataset(command("datasets.refresh", { datasetId: created.data.datasetId }), { store });
  assert.equal(reloaded.ok, true);
  assert.equal(reloaded.rows.length, 1);
  assert.equal(reloaded.source.marketId, MARKET);
  assert.equal(reloaded.revision, 1);

  const ingested = await ingestLiveFixtureTrade(
    command("datasets.refresh", {
      datasetId: created.data.datasetId,
      row: trade("fixture-trade-whale", { price: 0.7, size: 200 }),
    }),
    { store },
  );
  assert.equal(ingested.ok, true);
  assert.equal(ingested.ingested.added, 1);
  const duplicate = await ingestLiveFixtureTrade(
    command("datasets.refresh", {
      datasetId: created.data.datasetId,
      row: trade("fixture-trade-whale", { price: 0.7, size: 200 }),
    }),
    { store },
  );
  assert.equal(duplicate.ingested.added, 0);

  const first = await tickDurableWatches({ workerId: "watch-a", now: new Date(Date.now() + 20_000), refreshFeed });
  assert.equal(first.results[0].fired, 1);
  const second = await tickDurableWatches({ workerId: "watch-b", now: new Date(Date.now() + 30_000), refreshFeed });
  assert.equal(second.results[0].fired, 0);
  const notes = await listNotifications(actor.userId, { watchId: watch.data.watch.watchId });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].tradeId, "fixture-trade-whale");
  assert.equal(notes[0].notionalUsd, 140);

  const stopped = await executeDataCapability(
    command("datasets.stop", { subscriptionId: created.data.subscriptionId }),
    { store },
  );
  assert.equal(stopped.status, "success");
  resetSharedLiveFeeds();
  const afterStop = await reloadLiveDataset(command("datasets.refresh", { datasetId: created.data.datasetId }), { store });
  assert.equal(afterStop.stopped, true);
  assert.equal(afterStop.rows.length, 2);
  const stats = sharedLiveFeedStats(created.data.sourceIdentity);
  assert.equal(stats.rowCount, 2);
});

test("canceled watch stops evaluation and missing notional does not fire", async () => {
  const store = createDatasetStore();
  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1")]) },
  );
  const watch = await executeJarvisCapability(
    command("watch.create", { datasetId: created.data.datasetId, threshold: 50, marketId: MARKET }),
  );
  assert.equal(watch.status, "success");
  await ingestLiveFixtureTrade(
    command("datasets.refresh", {
      datasetId: created.data.datasetId,
      row: trade("fixture-missing", { price: null, size: 500 }),
    }),
    { store },
  );
  const missingTick = await tickDurableWatches({ workerId: "watch-a", now: new Date(Date.now() + 10_000), refreshFeed: async () => {} });
  assert.equal(missingTick.results[0].fired, 0);

  const canceled = await executeAlertOrWatch(
    "watch.delete",
    { watchId: watch.data.watch.watchId },
    command("watch.delete"),
  );
  assert.equal(canceled.status, "success");
  await ingestLiveFixtureTrade(
    command("datasets.refresh", {
      datasetId: created.data.datasetId,
      row: trade("fixture-after-cancel", { price: 0.9, size: 400 }),
    }),
    { store },
  );
  const afterCancel = await tickDurableWatches({ workerId: "watch-a", now: new Date(Date.now() + 20_000), refreshFeed: async () => {} });
  assert.equal(afterCancel.evaluated, 0);
  const notes = await listNotifications(actor.userId);
  assert.equal(notes.length, 0);
});

test("watch restart does not evaluate a saved snapshot as the current tape", async () => {
  const store = createDatasetStore();
  const created = await executeDataCapability(
    command("datasets.attach_live", { feed: "polymarket", condition_id: MARKET }),
    { store, getRealtimeSnapshot: tape([trade("fixture-trade-1", { price: 0.9, size: 400 })]) },
  );
  const watch = await executeAlertOrWatch(
    "watch.create",
    { datasetId: created.data.datasetId, threshold: 50, marketId: MARKET },
    command("watch.create"),
  );
  assert.equal(watch.status, "success");
  resetSharedLiveFeeds();
  const stale = await tickDurableWatches({ workerId: "watch-stale", now: new Date(Date.now() + 10_000) });
  assert.equal(stale.results[0].fired, undefined);
  assert.equal(stale.results[0].error, "stale_snapshot");
  assert.equal(stale.refreshedIdentities.length, 0);
  const notes = await listNotifications(actor.userId, { watchId: watch.data.watch.watchId });
  assert.equal(notes.length, 0);
});
