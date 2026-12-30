import test, { after, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { DATASETS } from "@/lib/mcp/data/flowsCatalog";
import dbConnect from "@/lib/dbConnect";
import User from "@/models/Users";
import McpCreditAccount from "@/models/McpCreditAccount";
import McpHistoricalCursor from "@/models/McpHistoricalCursor";
import JarvisDatasetRef from "@/models/JarvisDatasetRef";
import JarvisExportArtifact from "@/models/JarvisExportArtifact";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";
import { createDatasetStore, resetSharedDatasetStore } from "./datasetStore.js";
import { executeDataCapability } from "./execute.js";
import { listCatalogSources, describeCatalogSource } from "./catalog.js";
import { routeDataSource } from "./sourceRouter.js";
import { csvRowCount } from "./csv.js";
import { tradeNotionalUsd } from "./missing.js";
import { SHEET_MATERIALIZE_ROW_CAP } from "./constants.js";
import { resetDurableLiveState, resetLiveSubscriptions } from "./live.js";
import { clearWatchState } from "../platform/watchStore.js";

const CONDITION = `0x${"a".repeat(64)}`;
const YES = "1".repeat(30);
const NO = "2".repeat(30);
const OLD = Date.parse("2024-11-05T12:00:00Z") / 1000;
const FIXTURE_EMAIL = "jarvis-data-fixture@example.invalid";

const actor = {
  schemaVersion: JARVIS_CONTRACT_VERSION,
  userId: "fixture-user-1",
  authKind: "preview_fixture",
  isOwner: false,
  hasMembership: true,
  scopes: ["workspace.read"],
  locale: "en-US",
  timezone: "America/New_York",
  authorizedProjectIds: [],
};

let originalFetch;
let env;

before(async () => {
  await dbConnect();
  let user = await User.findOne({ email: FIXTURE_EMAIL });
  if (!user) {
    user = await User.create({
      name: "Jarvis data fixture",
      email: FIXTURE_EMAIL,
      subscriptionTier: "lite",
      subscriptionStatus: "active",
      lifetimeMember: true,
    });
  } else if (!user.lifetimeMember) {
    user.lifetimeMember = true;
    user.subscriptionTier = "lite";
    user.subscriptionStatus = "active";
    await user.save();
  }
  actor.userId = String(user._id);
  await McpCreditAccount.findOneAndUpdate(
    { user_id: actor.userId },
    {
      $set: {
        balance: 2000,
        unlimited: false,
        period_key: "",
      },
      $setOnInsert: {
        user_id: actor.userId,
        lifetime_granted: 2000,
        lifetime_spent: 0,
      },
    },
    { upsert: true },
  );
});

beforeEach(async () => {
  originalFetch = globalThis.fetch;
  env = { ...process.env };
  delete process.env.DATA_LAKE_ATHENA_DATABASE;
  delete process.env.DATA_LAKE_ATHENA_DATABASE_KALSHI;
  delete process.env.DATA_LAKE_ATHENA_OUTPUT_S3_URI;
  delete process.env.CENTAUR_REST_DEV;
  delete process.env.CENTAUR_REST_PROD;
  resetLiveSubscriptions();
  await resetDurableLiveState();
  await clearWatchState();
  resetSharedDatasetStore();
  await createDatasetStore().clear();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = env;
});

after(async () => {
  await mongoose.disconnect();
});

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function polyMarket(overrides = {}) {
  return {
    id: "1",
    conditionId: CONDITION,
    question: "Will Donald Trump win the 2024 US Presidential Election?",
    slug: "trump-2024",
    closed: true,
    startDate: "2024-01-01T00:00:00Z",
    closedTime: "2024-11-06 15:17:41+00",
    outcomes: '["Yes","No"]',
    outcomePrices: '["1","0"]',
    clobTokenIds: JSON.stringify([YES, NO]),
    volume: "1000",
    ...overrides,
  };
}

function polyTrade(i, extras = {}) {
  return {
    timestamp: OLD - i,
    side: "BUY",
    outcome: "Yes",
    price: 0.6,
    size: 10,
    proxy_wallet: "0xabc",
    transaction_hash: `0x${i}`,
    token_id: YES,
    ...extras,
  };
}

function mockFetch(routes) {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    for (const [match, handler] of routes) {
      if (match(url)) return handler(url);
    }
    return json({ error: `unexpected ${url.pathname}` }, 404);
  };
}

const path = (p) => (url) => url.pathname === p;

function command(capabilityId, args = {}) {
  return {
    capabilityId,
    commandId: `cmd-${capabilityId}`,
    operationId: `op-${capabilityId}`,
    actor,
    args,
  };
}

function pagedTrades(trades, { duplicateCursor = false } = {}) {
  return (url) => {
    const cursor = url.searchParams.get("cursor");
    if (duplicateCursor) {
      if (!cursor) {
        return json({
          data: trades.slice(0, 1000),
          pagination: { has_more: true, next_cursor: "dup" },
        });
      }
      return json({
        data: trades.slice(1000, 2000),
        pagination: { has_more: true, next_cursor: "dup" },
      });
    }
    const start = cursor ? Number(cursor) : 0;
    const slice = trades.slice(start, start + 1000);
    const next = start + slice.length;
    if (next < trades.length) {
      return json({ data: slice, pagination: { has_more: true, next_cursor: String(next) } });
    }
    return json({ data: slice, pagination: { has_more: false } });
  };
}

test("catalog coverage lists every MCP dataset and keeps unavailable sources unavailable", async () => {
  const listed = listCatalogSources();
  const ids = new Set(listed.datasets.map((row) => row.id));
  for (const dataset of DATASETS) assert.equal(ids.has(dataset.id), true, dataset.id);
  assert.equal(describeCatalogSource("twitter.search").availability, "unavailable");
  assert.equal(describeCatalogSource("rain_radar").availability, "unavailable");
  assert.equal(describeCatalogSource("war-room.overlay.rain").availability, "unavailable");
  assert.equal(describeCatalogSource("social.centaur").availability, "unavailable");
  const twitter = capabilityResultSchema.parse(
    await executeDataCapability(command("catalog.describe", { sourceId: "twitter.search" })),
  );
  assert.equal(twitter.status, "unavailable");
});

test("unavailable source query and router do not invent rows", async () => {
  const store = createDatasetStore();
  const query = await executeDataCapability(command("data.query", { sourceId: "twitter.search" }), { store });
  assert.equal(query.status, "unavailable");
  assert.equal(query.data?.rows, undefined);
  const routed = routeDataSource({ sourceId: "rain_radar" });
  assert.equal(routed.status, "unavailable");
  const lake = describeCatalogSource("lake.athena_polymarket_trades");
  assert.equal(lake.availability, "unavailable");
});

test("missing numeric trade fields stay missing", () => {
  assert.equal(tradeNotionalUsd({ price: 0.4, size: null }), null);
  assert.equal(tradeNotionalUsd({ price: null, size: 12 }), null);
  assert.equal(tradeNotionalUsd({ price: 0.5, size: 10 }), 5);
});

test("full export continues past the sheet preview cap and keeps every fixture row", async () => {
  const trades = Array.from({ length: SHEET_MATERIALIZE_ROW_CAP + 1 }, (_, i) => polyTrade(i));
  mockFetch([
    [path("/markets"), () => json([polyMarket()])],
    [path("/v2/trades"), pagedTrades(trades)],
  ]);
  const store = createDatasetStore();
  const exported = await executeDataCapability(
    command("data.export", {
      condition_id: CONDITION,
      venue: "polymarket",
      limit: SHEET_MATERIALIZE_ROW_CAP,
      format: "csv",
    }),
    { store },
  );
  capabilityResultSchema.parse(exported);
  assert.equal(exported.status, "success");
  assert.equal(exported.data.complete, true);
  assert.equal(exported.counts.rows, SHEET_MATERIALIZE_ROW_CAP + 1);
  assert.equal(exported.data.rowCount, SHEET_MATERIALIZE_ROW_CAP + 1);
  assert.equal(csvRowCount(exported.data.body), SHEET_MATERIALIZE_ROW_CAP + 1);
  assert.equal(exported.data.exceededSheetPreviewCap, true);
  assert.ok(exported.data.rowCount > SHEET_MATERIALIZE_ROW_CAP);
  assert.match(exported.data.body, /0x5000/);
  const lines = exported.data.body.trim().split("\n");
  const header = lines[0].split(",");
  const hashIdx = header.indexOf("transaction_hash");
  const hashes = new Set(lines.slice(1).map((line) => line.split(",")[hashIdx]));
  assert.equal(hashes.size, SHEET_MATERIALIZE_ROW_CAP + 1);
  const artifact = await store.getExport(exported.data.exportId);
  assert.equal(artifact.rowCount, SHEET_MATERIALIZE_ROW_CAP + 1);
  assert.equal(artifact.body, exported.data.body);
  const exportDoc = await JarvisExportArtifact.findOne({ exportId: exported.data.exportId }).lean();
  assert.ok(exportDoc);
  assert.equal(exportDoc.body, undefined);
  assert.ok(exportDoc.storage?.key);
});

test("duplicate continuation cursor is idempotent and does not charge again", async () => {
  const trades = Array.from({ length: 6 }, (_, i) => polyTrade(i));
  mockFetch([
    [path("/markets"), () => json([polyMarket()])],
    [path("/v2/trades"), pagedTrades(trades)],
  ]);
  const store = createDatasetStore();
  const first = await executeDataCapability(
    command("data.materialize", { condition_id: CONDITION, venue: "polymarket", limit: 2 }),
    { store },
  );
  assert.equal(first.status, "partial");
  assert.ok(first.data.next_cursor);
  assert.ok(first.cost.chargedCredits > 0);
  const continued = await executeDataCapability(
    command("data.continue", {
      datasetId: first.data.datasetId,
      cursor: first.data.next_cursor,
      limit: 2,
    }),
    { store },
  );
  assert.equal(continued.cost.chargedCredits, 0);
  const replay = await executeDataCapability(
    command("data.continue", {
      datasetId: first.data.datasetId,
      cursor: first.data.next_cursor,
      limit: 2,
    }),
    { store },
  );
  assert.equal(replay.data.duplicateCursor, true);
  assert.equal(replay.data.charged, false);
  assert.equal(replay.cost.chargedCredits, 0);
  assert.equal(replay.counts.rows, continued.counts.rows);
  const record = await store.get(first.data.datasetId);
  const rows = await store.readRows(first.data.datasetId);
  const ids = rows.map((row) => row.transaction_hash);
  assert.deepEqual(ids, [...new Set(ids)]);
  assert.equal(record.rows, undefined);
  const refDoc = await JarvisDatasetRef.findOne({ datasetId: first.data.datasetId }).lean();
  assert.equal(refDoc.rows, undefined);
  assert.equal(refDoc.charge.charged, true);
});

test("venue duplicate pagination cursor stops as partial without looping", async () => {
  const trades = Array.from({ length: 2500 }, (_, i) => polyTrade(i));
  mockFetch([
    [path("/markets"), () => json([polyMarket()])],
    [path("/v2/trades"), pagedTrades(trades, { duplicateCursor: true })],
  ]);
  const store = createDatasetStore();
  const exported = await executeDataCapability(
    command("data.export", {
      condition_id: CONDITION,
      venue: "polymarket",
      limit: 2000,
      format: "json",
    }),
    { store },
  );
  assert.equal(exported.status, "partial");
  assert.equal(exported.data.incomplete, true);
  assert.ok(exported.counts.rows < trades.length);
  assert.ok(exported.counts.rows > 0);
});

test("export download of a finished artifact does not refetch", async () => {
  const trades = [polyTrade(0, { price: null }), polyTrade(1)];
  let tradeCalls = 0;
  mockFetch([
    [path("/markets"), () => json([polyMarket()])],
    [
      path("/v2/trades"),
      (url) => {
        tradeCalls += 1;
        return pagedTrades(trades)(url);
      },
    ],
  ]);
  const store = createDatasetStore();
  const created = await executeDataCapability(
    command("exports.create", { condition_id: CONDITION, venue: "polymarket", format: "csv" }),
    { store },
  );
  const callsAfterCreate = tradeCalls;
  const downloaded = await executeDataCapability(
    command("exports.download", {
      datasetId: created.refs[0].datasetId,
      exportId: created.data.exportId,
      format: "csv",
    }),
    { store },
  );
  assert.equal(downloaded.data.exportId, created.data.exportId);
  assert.equal(tradeCalls, callsAfterCreate);
  assert.equal(downloaded.cost.chargedCredits, 0);
  const parsed = created.data.body.trim().split("\n");
  const header = parsed[0].split(",");
  const priceIdx = header.indexOf("price");
  const hashIdx = header.indexOf("transaction_hash");
  const missingPriceRow = parsed.find((line, idx) => idx > 0 && line.split(",")[hashIdx] === "0x0");
  assert.ok(missingPriceRow);
  assert.equal(missingPriceRow.split(",")[priceIdx], "");
});

test("resumed historical cursor survives process restart against the durable store", async () => {
  const trades = Array.from({ length: 6 }, (_, i) => polyTrade(i));
  mockFetch([
    [path("/markets"), () => json([polyMarket()])],
    [path("/v2/trades"), pagedTrades(trades)],
  ]);
  const store = createDatasetStore();
  const first = await executeDataCapability(
    command("data.materialize", { condition_id: CONDITION, venue: "polymarket", limit: 2 }),
    { store },
  );
  assert.equal(first.status, "partial");
  assert.ok(first.data.next_cursor);
  const cursorDoc = await McpHistoricalCursor.findOne({
    token: first.data.next_cursor,
    user_id: String(actor.userId),
  }).lean();
  assert.ok(cursorDoc);
  assert.equal(cursorDoc.state.batch >= 1, true);
  const refDoc = await JarvisDatasetRef.findOne({ datasetId: first.data.datasetId }).lean();
  assert.equal(refDoc.rows, undefined);
  assert.ok(refDoc.storage?.chunks?.length);

  resetSharedDatasetStore();
  await mongoose.disconnect();
  if (global.mongoose) {
    global.mongoose.conn = null;
    global.mongoose.promise = null;
  }
  await dbConnect();

  const restarted = createDatasetStore();
  const continued = await executeDataCapability(
    command("data.continue", {
      datasetId: first.data.datasetId,
      cursor: first.data.next_cursor,
      limit: 2,
    }),
    { store: restarted },
  );
  assert.equal(continued.cost.chargedCredits, 0);
  assert.ok(continued.counts.rows > first.counts.rows);
  const resumedRows = await restarted.readRows(first.data.datasetId);
  assert.equal(resumedRows.length, continued.counts.rows);
});
