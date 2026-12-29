/**
 * Local section 13 stories. A gate passes only when this module executed the
 * story against real executors. Live keys, a microphone, and paid pulls stay
 * pending with the command that still has to be run.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dbConnect from "@/lib/dbConnect";
import User from "@/models/Users";
import McpCreditAccount from "@/models/McpCreditAccount";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { familyCapabilityIds } from "../contract/families.js";
import { csvField, sheetCsvBody } from "../../sheetExportTable.js";
import { createDatasetStore, resetSharedDatasetStore } from "../data/datasetStore.js";
import { executeDataCapability } from "../data/execute.js";
import { csvRowCount } from "../data/csv.js";
import { resetLiveSubscriptions } from "../data/live.js";
import { SHEET_MATERIALIZE_ROW_CAP } from "../data/constants.js";
import { createMemoryWorkspaceStore } from "../workspace/store.js";
import { executeWorkspaceCommand } from "../workspace/executor.js";
import { listChartTypes } from "../workspace/chartCatalog.js";
import {
  applyTerminalControls,
  createMemoryTerminalHost,
  executeTerminalCapability,
  readTerminalState,
  resetTerminalViewStore,
  toggleSupportedLayer,
} from "../terminals/index.js";
import { NYC_COORDINATES } from "../../warRoom/constants.js";
import { executeAlertOrWatch } from "../platform/alerts.js";
import { createJarvisRuntime } from "../core/runtime.js";
import { createMemoryStore } from "../core/stores/memory.js";
import { buildActorContext } from "../core/actor.js";
import { createPlannerClient } from "../ui/plannerClient.js";
import { createFixturePlannerPort } from "../ui/fixtureTransport.js";
import { createVoiceClient } from "../ui/voiceClient.js";
import { computePanelLayout } from "../ui/panelLayout.js";
import { evaluateSecurityCases } from "./security.js";
import { evaluateProductRegressions } from "./product-regressions.js";
import { weatherCalibrationOracle } from "./oracle.js";
import { fail, pass, pending } from "./status.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const FIXTURE_EMAIL = "jarvis-qa-fixture@example.invalid";
const CONDITION = `0x${"a".repeat(64)}`;
const YES = "1".repeat(30);
const OLD = Date.parse("2024-11-05T12:00:00Z") / 1000;

function loadFixture(name) {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8"));
}

function qaActor(userId, overrides = {}) {
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    userId,
    authKind: "preview_fixture",
    sessionId: "qa-session-1",
    runId: "qa-run-1",
    clientId: "qa-client-1",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["workspace.read", "workspace.write", "data.read", "jarvis.discover"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: ["fixture-project-1"],
    ...overrides,
  };
}

let commandSeq = 0;
function nextId(prefix) {
  commandSeq += 1;
  return `${prefix}-${commandSeq.toString().padStart(4, "0")}`;
}

async function workspaceRun(store, actor, capabilityId, args, extra = {}) {
  return executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: nextId("cmd-qa"),
      idempotencyKey: nextId("idem-qa"),
      capabilityId,
      actor,
      target: extra.projectId ? { kind: "workspace", projectId: extra.projectId } : undefined,
      expectedRevision: extra.expectedRevision,
      args,
      confirmationToken: extra.confirmationToken,
    },
    store,
  );
}

async function latestRevision(store, projectId) {
  return (await store.get(projectId)).revision;
}

async function seedSheet(store, actor, projectId, title, columns, records) {
  const created = await workspaceRun(store, actor, "workspace.create", { name: title, projectId }, { projectId });
  if (created.status !== "success") throw new Error(created.explanation);
  const sheet = await workspaceRun(
    store,
    actor,
    "sheets.create",
    { title, columns, records },
    { projectId, expectedRevision: created.revision },
  );
  if (sheet.status !== "success") throw new Error(sheet.explanation);
  return { sheetId: sheet.data.sheetId, revision: sheet.revision };
}

async function ensureFixtureUser() {
  await dbConnect();
  let user = await User.findOne({ email: FIXTURE_EMAIL });
  if (!user) {
    user = await User.create({
      name: "Jarvis QA fixture",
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
  const userId = String(user._id);
  await McpCreditAccount.findOneAndUpdate(
    { user_id: userId },
    {
      $set: { balance: 2000, unlimited: false, period_key: "" },
      $setOnInsert: { user_id: userId, lifetime_granted: 2000, lifetime_spent: 0 },
    },
    { upsert: true },
  );
  return userId;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function polyMarket() {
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
    clobTokenIds: JSON.stringify([YES, "2".repeat(30)]),
    volume: "1000",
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

function pagedTrades(trades) {
  return (url) => {
    const cursor = url.searchParams.get("cursor");
    const start = cursor ? Number(cursor) : 0;
    const slice = trades.slice(start, start + 1000);
    const next = start + slice.length;
    if (next < trades.length) {
      return json({ data: slice, pagination: { has_more: true, next_cursor: String(next) } });
    }
    return json({ data: slice, pagination: { has_more: false } });
  };
}

async function withMockedHistory(trades, fn) {
  const originalFetch = globalThis.fetch;
  const env = { ...process.env };
  delete process.env.DATA_LAKE_ATHENA_DATABASE;
  delete process.env.DATA_LAKE_ATHENA_DATABASE_KALSHI;
  delete process.env.DATA_LAKE_ATHENA_OUTPUT_S3_URI;
  delete process.env.CENTAUR_REST_DEV;
  delete process.env.CENTAUR_REST_PROD;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/markets") return json([polyMarket()]);
    if (url.pathname === "/v2/trades") return pagedTrades(trades)(url);
    return json({ error: `unexpected ${url.pathname}` }, 404);
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
    process.env = env;
  }
}

function storyPass(detail, extra = {}) {
  return pass(detail, { storyEvidence: true, ...extra });
}

function storyFail(reason, extra = {}) {
  return fail(reason, { storyEvidence: true, ...extra });
}

export async function runGateStory(gate, context = {}) {
  switch (gate.gate) {
    case 1:
      return storyLiveSports();
    case 2:
      return storyWeather();
    case 3:
      return storyHistoryExport();
    case 4:
      return storyCharts();
    case 5:
      return storyWorkspace();
    case 6:
      return storyTerminals();
    case 7:
      return storyVoiceUx();
    case 8:
      return storyWorkerAlerts();
    case 9:
      return storyMeteringSecurity();
    case 10:
      return storyPublishExport();
    case 11:
      return storyEndToEnd(context.prior || []);
    default:
      return pending(`No local story runner for gate ${gate.gate}`);
  }
}

async function storyLiveSports() {
  const fixture = loadFixture("sports-live.json");
  resetTerminalViewStore();
  resetLiveSubscriptions();
  const actor = qaActor("qa-sports-user");
  const store = createDatasetStore();
  const attached = await executeDataCapability(
    {
      capabilityId: "datasets.attach_live",
      commandId: nextId("cmd-sports"),
      operationId: nextId("op-sports"),
      actor,
      args: {
        feed: "polymarket",
        condition_id: fixture.fixtureCatalog[0].markets[0].marketId,
      },
    },
    {
      store,
      getRealtimeSnapshot: async () => ({
        as_of: "fixture",
        rows: [
          {
            timestamp: fixture.fixtureCatalog[0].kickoff,
            venue: "polymarket",
            price: 0.55,
            size: 20,
            trade_id: "fixture-trade-1",
            condition_id: fixture.fixtureCatalog[0].markets[0].marketId,
          },
        ],
      }),
    },
  );
  if (attached.status !== "success" && attached.status !== "no_data") {
    return storyFail(`Live attach did not return a real snapshot result: ${attached.explanation}`);
  }
  const workspace = createMemoryWorkspaceStore();
  const seeded = await seedSheet(
    workspace,
    qaActor("fixture-user-1"),
    "fixture-project-1",
    "Bills moneyline",
    [
      { id: "market", title: "Market", width: 120, type: "text" },
      { id: "price", title: "Price", width: 120, type: "number" },
    ],
    [{ market: fixture.fixtureCatalog[0].fixtureId, price: 0.55 }],
  );
  const chart = await workspaceRun(
    workspace,
    qaActor("fixture-user-1"),
    "charts.create",
    { type: "line", sheetId: seeded.sheetId, title: "Moneyline" },
    { projectId: "fixture-project-1", expectedRevision: seeded.revision },
  );
  if (chart.status !== "success" || chart.data?.sample) {
    return storyFail(`Chart from the fixture sheet failed: ${chart.explanation}`);
  }
  const alert = executeAlertOrWatch("alerts.create", { surface: "markets" });
  const watch = executeAlertOrWatch("watch.create", { surface: "markets" });
  if (alert.status !== "unavailable" || watch.status !== "unavailable") {
    return storyFail("Alert or watch create did not stay unavailable");
  }
  return pending(
    "Local fixture attach and moneyline chart ran, but live sports search and exactly-once alerts were not executed. alerts.create and watch.create stay unavailable because there is no durable alert editor.",
    {
      storyEvidence: true,
      command:
        "JARVIS_UI_PREVIEW=1 npm run dev  # then search a real game, attach the live feed, and confirm alerts.create stays unavailable",
      local: {
        attachStatus: attached.status,
        chartId: chart.data.chartId,
        alertStatus: alert.status,
        watchStatus: watch.status,
        query: fixture.query,
      },
    },
  );
}

async function storyWeather() {
  const fixture = loadFixture("weather-calibration.json");
  const oracle = weatherCalibrationOracle(fixture);
  const userId = await ensureFixtureUser();
  const actor = qaActor(userId);
  resetSharedDatasetStore();
  const store = createDatasetStore();
  await store.clear();
  const rows = fixture.parentEvents.map((event) => ({
    parentEventId: event.parentEventId,
    station: event.station,
    forecast_probability: event.eligibleProbability,
    outcome_numeric: event.settlement,
    later_print: event.laterPrint?.probability ?? null,
    cutoffAt: event.cutoffAt,
    missing: Boolean(event.missing),
  }));
  const record = await store.put({
    userId,
    catalogId: "weather.fixture",
    revision: 1,
    rows,
    complete: true,
    sources: [{ sourceId: "weather.fixture", freshness: "fixture" }],
  });
  const sampled = await executeDataCapability(
    {
      capabilityId: "data.sample",
      commandId: nextId("cmd-wx"),
      operationId: nextId("op-wx"),
      actor,
      args: { datasetId: record.datasetId, size: 5, seed: fixture.seed, groupBy: "parentEventId" },
    },
    { store },
  );
  if (sampled.status !== "success") return storyFail(`Weather sample failed: ${sampled.explanation}`);
  const sampleRows = await store.readRows(sampled.data.datasetId);
  const scoredRows = sampleRows.filter((row) => row.forecast_probability != null && row.missing !== true);
  if (scoredRows.length !== oracle.scored) {
    return storyFail(`Weather sample kept ${scoredRows.length} scored rows; oracle expects ${oracle.scored}`);
  }
  if (scoredRows.some((row) => row.later_print === 0.95 && row.forecast_probability === 0.95)) {
    return storyFail("Post-cutoff print replaced the eligible probability");
  }
  const scoredRecord = await store.put({
    userId,
    catalogId: "weather.scored",
    revision: 1,
    rows: scoredRows,
    complete: true,
  });
  const brier = await executeDataCapability(
    {
      capabilityId: "data.transform",
      commandId: nextId("cmd-wx-brier"),
      operationId: nextId("op-wx-brier"),
      actor,
      args: {
        datasetId: scoredRecord.datasetId,
        kind: "brier",
        probabilityColumn: "forecast_probability",
        outcomeColumn: "outcome_numeric",
        mode: "row_level",
        probabilityScale: "decimal",
      },
    },
    { store },
  );
  if (brier.status !== "success") return storyFail(`Weather Brier failed: ${brier.explanation}`);
  const scored = (brier.data.stats.rowLevelRows || []).filter((row) => row.brier_score != null);
  const meanBrier = scored.reduce((sum, row) => sum + row.brier_score, 0) / (scored.length || Number.NaN);
  if (scored.length !== fixture.expected.scored || Math.abs(meanBrier - fixture.expected.meanBrier) > 1e-9) {
    return storyFail(`Weather Brier ${meanBrier} on ${scored.length} rows does not match the fixture oracle`);
  }
  const aggregate = await executeDataCapability(
    {
      capabilityId: "data.aggregate",
      commandId: nextId("cmd-wx-agg"),
      operationId: nextId("op-wx-agg"),
      actor,
      args: { datasetId: scoredRecord.datasetId },
    },
    { store },
  );
  if (aggregate.status !== "success") return storyFail(`Weather aggregate failed: ${aggregate.explanation}`);
  const workspace = createMemoryWorkspaceStore();
  const workspaceActor = qaActor("fixture-user-1");
  const seeded = await seedSheet(
    workspace,
    workspaceActor,
    "fixture-project-1",
    "Weather calibration",
    [
      { id: "parentEventId", title: "Parent", width: 120, type: "text" },
      { id: "forecast_probability", title: "Probability", width: 120, type: "number" },
      { id: "outcome_numeric", title: "Outcome", width: 120, type: "number" },
    ],
    scoredRows,
  );
  const chart = await workspaceRun(
    workspace,
    workspaceActor,
    "charts.create",
    { type: "line", sheetId: seeded.sheetId, title: "Calibration" },
    { projectId: "fixture-project-1", expectedRevision: seeded.revision },
  );
  if (chart.status !== "success") return storyFail(`Weather chart failed: ${chart.explanation}`);
  const read = await workspaceRun(
    workspace,
    workspaceActor,
    "workspace.read",
    {},
    { projectId: "fixture-project-1" },
  );
  if (read.status !== "success") return storyFail(`Weather workspace read failed: ${read.explanation}`);
  return storyPass("Weather fixture sample, Brier, sheet, and chart persisted from eligible pre-cutoff rows", {
    scored: scored.length,
    meanBrier,
    excludedMissing: oracle.excludedMissing,
  });
}

async function storyHistoryExport() {
  const fixture = loadFixture("history-export.json");
  const userId = await ensureFixtureUser();
  const actor = qaActor(userId);
  const other = qaActor("qa-other-user");
  resetSharedDatasetStore();
  resetLiveSubscriptions();
  const store = createDatasetStore();
  await store.clear();
  const trades = Array.from({ length: SHEET_MATERIALIZE_ROW_CAP + 1 }, (_, i) =>
    polyTrade(i, i === 0 ? { outcome: "=CMD" } : {}),
  );
  return withMockedHistory(trades, async () => {
    const materialized = await executeDataCapability(
      {
        capabilityId: "data.materialize",
        commandId: nextId("cmd-hist"),
        operationId: nextId("op-hist"),
        actor,
        args: { condition_id: CONDITION, venue: "polymarket", limit: 2 },
      },
      { store },
    );
    if (materialized.status !== "partial" || !materialized.data?.next_cursor) {
      return storyFail(`History materialize did not stop on a continuation cursor: ${materialized.explanation}`);
    }
    const continued = await executeDataCapability(
      {
        capabilityId: "data.continue",
        commandId: nextId("cmd-hist-continue"),
        operationId: nextId("op-hist-continue"),
        actor,
        args: { datasetId: materialized.data.datasetId, cursor: materialized.data.next_cursor, limit: 2 },
      },
      { store },
    );
    if (continued.cost?.chargedCredits !== 0) {
      return storyFail("History continuation charged again");
    }
    const exported = await executeDataCapability(
      {
        capabilityId: "data.export",
        commandId: nextId("cmd-hist-export"),
        operationId: nextId("op-hist-export"),
        actor,
        args: {
          condition_id: CONDITION,
          venue: "polymarket",
          limit: SHEET_MATERIALIZE_ROW_CAP,
          format: "csv",
        },
      },
      { store },
    );
    if (exported.status !== "success") return storyFail(`History export failed: ${exported.explanation}`);
    if (exported.data.rowCount !== fixture.expected.completeRowCount) {
      return storyFail(`History export row count ${exported.data.rowCount} is not ${fixture.expected.completeRowCount}`);
    }
    if (csvRowCount(exported.data.body) !== fixture.rowCount) {
      return storyFail("History CSV silently truncated");
    }
    if (!exported.data.body.includes("'=CMD")) {
      return storyFail("History CSV wrote an unescaped formula cell");
    }
    const datasetId = exported.refs?.[0]?.datasetId;
    const denied = await executeDataCapability(
      {
        capabilityId: "data.export",
        commandId: nextId("cmd-hist-deny"),
        operationId: nextId("op-hist-deny"),
        actor: other,
        args: { datasetId, format: "csv" },
      },
      { store },
    );
    if (denied.status === "success") return storyFail("Unauthorized actor exported another actor's dataset");
    if (csvField("=1+1") !== "'=1+1" || csvField("-1.5") !== "-1.5") {
      return storyFail("Sheet CSV writer does not neutralize formula cells while keeping numeric cells");
    }
    return storyPass("History export kept 5001 fixture rows, escaped formula cells, denied the other actor, and did not recharge continuation", {
      rowCount: exported.data.rowCount,
      deniedStatus: denied.status,
    });
  });
}

async function storyCharts() {
  const types = listChartTypes();
  if (types.length !== 19) return storyFail(`Expected 19 chart types, found ${types.length}`);
  const actor = qaActor("fixture-user-1");
  for (const chart of types) {
    const store = createMemoryWorkspaceStore();
    const seeded = await seedSheet(
      store,
      actor,
      "fixture-project-1",
      "Chart fixture",
      [
        { id: "date", title: "Date", width: 120, type: "date" },
        { id: "close", title: "Close", width: 120, type: "number" },
        { id: "category", title: "Category", width: 120, type: "text" },
      ],
      [
        { date: "2026-01-01", close: 11, category: "Alpha" },
        { date: "2026-01-02", close: 12, category: "Beta" },
      ],
    );
    const created = await workspaceRun(
      store,
      actor,
      "charts.create",
      { type: chart.id, sheetId: seeded.sheetId, title: `${chart.label} fixture` },
      { projectId: "fixture-project-1", expectedRevision: seeded.revision },
    );
    if (created.status !== "success" || created.data?.sample || created.data?.chartDesign?.type !== chart.id) {
      return storyFail(`Chart ${chart.id} did not persist from real rows: ${created.explanation}`);
    }
    const style = chart.styles[0];
    if (style) {
      const styled = await workspaceRun(
        store,
        actor,
        "charts.update_style",
        { chartId: created.data.chartId, style },
        { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
      );
      if (styled.status !== "success") return storyFail(`Chart ${chart.id} style failed: ${styled.explanation}`);
    }
    const resized = await workspaceRun(
      store,
      actor,
      "charts.resize",
      { chartId: created.data.chartId, width: 480, height: 320 },
      { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
    );
    if (resized.status !== "success") return storyFail(`Chart ${chart.id} resize failed: ${resized.explanation}`);
    const undone = await workspaceRun(
      store,
      actor,
      "workspace.undo",
      {},
      { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
    );
    if (undone.status !== "success") return storyFail(`Chart ${chart.id} undo failed: ${undone.explanation}`);
  }
  const emptyStore = createMemoryWorkspaceStore();
  const empty = await seedSheet(
    emptyStore,
    actor,
    "fixture-project-1",
    "Empty",
    [{ id: "close", title: "Close", width: 120, type: "number" }],
    [],
  );
  const refused = await workspaceRun(
    emptyStore,
    actor,
    "charts.create",
    { type: "line", sheetId: empty.sheetId, title: "No sample" },
    { projectId: "fixture-project-1", expectedRevision: empty.revision },
  );
  if (refused.status === "success") return storyFail("Empty sheet chart fell back to sample data");
  return storyPass(`Created, styled, resized, and undid all ${types.length} chart types from real rows`);
}

async function storyWorkspace() {
  const actor = qaActor("fixture-user-1");
  const store = createMemoryWorkspaceStore();
  const seeded = await seedSheet(
    store,
    actor,
    "fixture-project-1",
    "Workspace fixture",
    [
      { id: "category", title: "Category", width: 120, type: "text" },
      { id: "close", title: "Close", width: 120, type: "number" },
      { id: "note", title: "Note", width: 120, type: "text" },
    ],
    [
      { category: "Alpha", close: 11, note: "=1+1" },
      { category: "Beta", close: 12, note: "plain" },
      { category: "Alpha", close: 13, note: "-2" },
    ],
  );
  const formula = await workspaceRun(
    store,
    actor,
    "sheets.formula",
    { sheetId: seeded.sheetId, columnId: "close", row: 0, formula: "=1+2" },
    { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
  );
  if (formula.status !== "success" || formula.data?.value !== 3) {
    return storyFail(`Sheet formula failed: ${formula.explanation}`);
  }
  const filtered = await workspaceRun(
    store,
    actor,
    "sheets.filter",
    { sheetId: seeded.sheetId, columnId: "category", op: "eq", value: "Alpha" },
    { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
  );
  if (filtered.status !== "success" || filtered.data?.rowCount !== 2) {
    return storyFail(`Sheet filter failed: ${filtered.explanation}`);
  }
  const sorted = await workspaceRun(
    store,
    actor,
    "sheets.sort",
    { sheetId: seeded.sheetId, columnId: "close", direction: "desc" },
    { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
  );
  if (sorted.status !== "success") return storyFail(`Sheet sort failed: ${sorted.explanation}`);
  const before = await store.get("fixture-project-1");
  const conflict = await workspaceRun(
    store,
    actor,
    "sheets.mutate",
    { sheetId: seeded.sheetId, title: "Stale" },
    { projectId: "fixture-project-1", expectedRevision: before.revision - 1 },
  );
  if (conflict.errorCode !== "REVISION_CONFLICT") return storyFail("Stale revision was not rejected");
  const exported = await workspaceRun(
    store,
    actor,
    "exports.create",
    { sheetId: seeded.sheetId, format: "csv" },
    { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
  );
  if (exported.status !== "success") return storyFail(`Sheet export failed: ${exported.explanation}`);
  const download = await workspaceRun(
    store,
    actor,
    "exports.download",
    { exportId: exported.data.exportId },
    { projectId: "fixture-project-1" },
  );
  if (!String(download.data?.payload?.body || "").includes("'=1+1")) {
    return storyFail("Workspace CSV export did not neutralize a formula cell");
  }
  resetLiveSubscriptions();
  const dataStore = createDatasetStore();
  const liveActor = qaActor(await ensureFixtureUser());
  const live = await executeDataCapability(
    {
      capabilityId: "datasets.attach_live",
      commandId: nextId("cmd-live"),
      operationId: nextId("op-live"),
      actor: liveActor,
      args: { feed: "polymarket", condition_id: CONDITION },
    },
    {
      store: dataStore,
      getRealtimeSnapshot: async () => ({
        as_of: "fixture",
        rows: [{ price: 0.4, size: 5, trade_id: "live-1" }],
      }),
    },
  );
  if (live.status !== "success") return storyFail(`Live attach failed: ${live.explanation}`);
  const stopped = await executeDataCapability(
    {
      capabilityId: "datasets.stop",
      commandId: nextId("cmd-stop"),
      operationId: nextId("op-stop"),
      actor: liveActor,
      args: { subscriptionId: live.data.subscriptionId },
    },
    { store: dataStore },
  );
  if (stopped.status !== "success") return storyFail(`Live stop failed: ${stopped.explanation}`);
  return storyPass("Sheet formula, filter, sort, revision conflict, CSV export, and live attach/stop executed");
}

async function storyTerminals() {
  resetTerminalViewStore();
  const war = createMemoryTerminalHost("war-room");
  const opened = executeTerminalCapability("terminal.open", { surface: "war-room" });
  if (opened.status !== "success") return storyFail(opened.explanation);
  const projection = executeTerminalCapability("map.set_projection", { surface: "war-room", projection: "2d" });
  const zoom = executeTerminalCapability("map.set_view", { surface: "war-room", place: "nyc" });
  const category = executeTerminalCapability("map.set_filters", { surface: "war-room", categoryId: "weather" });
  if (projection.status !== "success" || zoom.status !== "success" || category.status !== "success") {
    return storyFail("War Room controls did not apply");
  }
  if (war.read().projection !== "mercator" || war.read().center?.[0] !== NYC_COORDINATES[0]) {
    return storyFail("War Room readback did not match the applied view");
  }
  const rain = toggleSupportedLayer({ surface: "war-room", layerId: "rain" });
  if (rain.status !== "unavailable" || rain.explanation !== "Rain radar isn't connected yet") {
    return storyFail("Rain radar did not stay unavailable");
  }
  war.unregister();

  const markets = createMemoryTerminalHost("markets");
  if (applyTerminalControls({ surface: "markets", control: "set_category", categoryId: "economics" }).status !== "success") {
    return storyFail("Markets category did not apply");
  }
  if (readTerminalState({ surface: "markets" }).data.categoryId !== "economics") {
    return storyFail("Markets readback mismatch");
  }
  markets.unregister();

  const holders = createMemoryTerminalHost("holders");
  const holderOpen = executeTerminalCapability("terminal.open", { surface: "holders" });
  if (holderOpen.status !== "success" && holderOpen.status !== "partial") {
    return storyFail(`Holders open failed: ${holderOpen.explanation}`);
  }
  holders.unregister();

  const compare = createMemoryTerminalHost("kalshi-vs-polymarket");
  if (
    applyTerminalControls({
      surface: "kalshi-vs-polymarket",
      control: "select_seed",
      venue: "kalshi",
      ticker: "KXHIGHNY",
    }).status !== "success"
  ) {
    return storyFail("Compare seed did not apply");
  }
  compare.unregister();

  const social = createMemoryTerminalHost("social-signals");
  if (applyTerminalControls({ surface: "social-signals", control: "set_classes", classes: ["crypto"] }).status !== "success") {
    return storyFail("Social signals class did not apply");
  }
  const centaur = applyTerminalControls({
    surface: "social-signals",
    control: "toggle_overlay",
    layer: "centaur",
    enabled: true,
    centaurAvailable: false,
  });
  if (centaur.status !== "unavailable") return storyFail("Centaur overlay did not stay unavailable");
  social.unregister();
  return storyPass("War Room, markets, holders, compare, and social signals applied with readback; rain radar and Centaur stayed unavailable");
}

async function storyVoiceUx() {
  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  const voice = createVoiceClient({ mediaDevices: null, planner });
  const started = await voice.start({ conversationId: "qa-voice" });
  if (started.textFallback !== true) return storyFail("Missing microphone did not keep text fallback");
  const submitted = await planner.submitTurn({
    text: "List registered capability families",
    conversationId: "qa-voice",
    source: "text",
  });
  if (submitted.duplicate) return storyFail("Text fallback treated the first turn as a duplicate");
  const payload = {
    text: "Can you edit this chart title?",
    segmentId: "seg-qa-1",
    turnId: "turn-qa-1",
    isFinal: true,
    source: "voice",
    conversationId: "qa-dup",
  };
  await planner.submitTurn(payload);
  const replay = await planner.submitTurn(payload);
  if (!replay.duplicate || port.submitCount() !== 2) {
    return storyFail("Duplicate finalized transcript submitted twice");
  }
  const desktop = computePanelLayout({ viewportWidth: 1280, open: true });
  const mobile = computePanelLayout({ viewportWidth: 375, open: true });
  if (desktop.panelWidth !== 400 || mobile.panelWidth !== 375) {
    return storyFail("Panel layout did not match desktop docking or mobile full width");
  }
  return pending(
    "Text fallback, duplicate transcript, and panel layout ran locally. Live microphone, barge-in, and Hey Jarvis wake word still need a browser.",
    {
      storyEvidence: true,
      command:
        "JARVIS_UI_PREVIEW=1 npm run dev  # open the Jarvis panel, deny then allow the microphone, barge in, and say Hey Jarvis",
    },
  );
}

async function storyWorkerAlerts() {
  let now = Date.parse("2026-12-29T16:00:00.000Z");
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({ store, flagEnabled: true, now: () => now });
  const actor = buildActorContext({
    userId: "user-a",
    authKind: "preview_fixture",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: ["project-a"],
  });
  const job = await runtime.jobs.enqueue({
    actor,
    runId: "run_qa_worker",
    type: "core.reconcile_credits",
    payload: {},
  });
  const claimed = await runtime.jobs.claim({ workerId: "worker-a", leaseMs: 1_000 });
  if (claimed?.jobId !== job.jobId) return storyFail("Worker did not claim the queued job");
  const blocked = await runtime.jobs.claim({ workerId: "worker-b", leaseMs: 1_000 });
  if (blocked) return storyFail("A second worker claimed a live lease");
  now += 1_500;
  const recovered = await runtime.jobs.recoverExpiredLeases();
  if (recovered.length !== 1 || recovered[0].status !== "queued") {
    return storyFail("Expired lease was not recovered");
  }
  const reclaimed = await runtime.jobs.claim({ workerId: "worker-b", leaseMs: 1_000 });
  if (reclaimed?.leaseOwner !== "worker-b") return storyFail("Recovered job was not reclaimed");
  const alert = executeAlertOrWatch("alerts.create", { surface: "markets" });
  const watch = executeAlertOrWatch("watch.create", { surface: "markets" });
  if (alert.status !== "unavailable" || watch.status !== "unavailable") {
    return storyFail("Alert or watch create did not stay unavailable");
  }
  return pending(
    "Worker lease recovery ran locally. Exactly-once alert and watch create stay unavailable because the product has no durable alert editor.",
    {
      storyEvidence: true,
      command: "JARVIS_CORE_STORE=memory npm run jarvis:worker",
      local: { alertStatus: alert.status, watchStatus: watch.status, reclaimedBy: reclaimed.leaseOwner },
    },
  );
}

async function storyMeteringSecurity() {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({ store, flagEnabled: true });
  const actor = buildActorContext({
    userId: "user-a",
    authKind: "preview_fixture",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: ["project-a"],
  });
  await store.putAccount("user-a", {
    userId: "user-a",
    balance: 3,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const reserved = await runtime.credits.reserve({
    actor,
    operationId: "op-qa-credit",
    idempotencyKey: "idem-qa-credit",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 3,
  });
  if (!reserved.ok) return storyFail("Credit reserve failed on an available balance");
  const exhausted = await runtime.credits.reserve({
    actor,
    operationId: "op-qa-credit-2",
    idempotencyKey: "idem-qa-credit-2",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 1,
  });
  if (exhausted.ok || exhausted.code !== "CREDITS_EXHAUSTED") {
    return storyFail("Credits overdrew the reserved balance");
  }
  const security = await evaluateSecurityCases();
  const failedSecurity = [...security.contract, ...security.runtime].filter((row) => row.status !== "pass");
  if (failedSecurity.length) {
    return storyFail(`Security cases did not pass: ${failedSecurity.map((row) => row.id).join(", ")}`);
  }
  const product = evaluateProductRegressions();
  const signedOut = product.find((row) => row.id === "product.mcp-signed-out-denied");
  const csv = product.find((row) => row.id === "product.csv-formula-escape-observation");
  if (signedOut?.status !== "pass") return storyFail("Signed-out MCP denial did not hold");
  if (csv?.status !== "pass") return storyFail(csv?.reason || "CSV formula escaping is not in place");
  const body = sheetCsvBody(["note"], [["=1+1"], ["-1.5"]]);
  if (!body.includes("'=1+1") || body.includes("'-1.5")) {
    return storyFail("Sheet CSV body did not escape the formula cell or it prefixed a number");
  }
  return storyPass("Metering refused an overdraw, runtime security denials held, signed-out access stayed denied, and CSV formula cells were neutralized");
}

async function storyPublishExport() {
  const actor = qaActor("fixture-user-1");
  const store = createMemoryWorkspaceStore();
  const seeded = await seedSheet(
    store,
    actor,
    "fixture-project-1",
    "Publish fixture",
    [
      { id: "category", title: "Category", width: 120, type: "text" },
      { id: "close", title: "Close", width: 120, type: "number" },
    ],
    [{ category: "Alpha", close: 11 }],
  );
  const preview = await workspaceRun(
    store,
    actor,
    "publish.preview",
    { title: "QA preview" },
    { projectId: "fixture-project-1" },
  );
  if (preview.status !== "success") return storyFail(`Publish preview failed: ${preview.explanation}`);
  const refused = await workspaceRun(
    store,
    actor,
    "publish.publish",
    { title: "QA publish" },
    { projectId: "fixture-project-1" },
  );
  if (refused.status !== "needs_confirmation") return storyFail("Publish without confirmation was not refused");
  const published = await workspaceRun(
    store,
    actor,
    "publish.publish",
    { title: "QA publish" },
    { projectId: "fixture-project-1", confirmationToken: "confirm-qa-publish" },
  );
  if (published.status !== "success") return storyFail(`Confirmed publish failed: ${published.explanation}`);
  const unpublished = await workspaceRun(
    store,
    actor,
    "publish.unpublish",
    {},
    { projectId: "fixture-project-1", confirmationToken: "confirm-qa-unpublish" },
  );
  if (unpublished.status !== "success") return storyFail(`Unpublish failed: ${unpublished.explanation}`);
  const exportPreview = await workspaceRun(
    store,
    actor,
    "exports.preview",
    { sheetId: seeded.sheetId, format: "csv" },
    { projectId: "fixture-project-1" },
  );
  const created = await workspaceRun(
    store,
    actor,
    "exports.create",
    { sheetId: seeded.sheetId, format: "csv" },
    { projectId: "fixture-project-1", expectedRevision: await latestRevision(store, "fixture-project-1") },
  );
  if (exportPreview.status !== "success" || created.status !== "success") {
    return storyFail("Export preview or create failed");
  }
  const domain = await workspaceRun(
    store,
    actor,
    "publish.configure_domain",
    { host: "example.com" },
    { projectId: "fixture-project-1" },
  );
  if (domain.status !== "unavailable") return storyFail("Custom domain publish did not stay unavailable");
  const product = evaluateProductRegressions();
  const paused = product.find((row) => row.id === "product.x-replies-paused");
  if (paused?.status !== "pass") return storyFail("X Jarvis auto-replies were not paused");
  return storyPass("Publish preview, confirmation, unpublish, and export ran on the memory store; no live public publish was attempted");
}

async function storyEndToEnd(prior) {
  const unfinished = prior.filter((gate) => gate.status !== "pass");
  const failed = prior.filter((gate) => gate.status === "fail");
  if (failed.length) {
    return storyFail(`End-to-end audit found failed gates: ${failed.map((gate) => gate.id).join(", ")}`);
  }
  if (unfinished.length) {
    return pending(
      `Family stories are not complete while these gates remain pending: ${unfinished.map((gate) => `${gate.gate}`).join(", ")}`,
      {
        storyEvidence: true,
        command: "npm run test:jarvis-qa",
        omittedCapabilities: familyCapabilityIds().length,
        pendingGates: unfinished.map((gate) => gate.id),
      },
    );
  }
  return storyPass("Every section 13 gate executed and no family story was marked complete without evidence");
}
