import assert from "node:assert/strict";
import test from "node:test";
import { createCreditService } from "./credits.js";
import { createMemoryStore } from "./stores/memory.js";
import { buildActorContext } from "./actor.js";
import { explicitTerminalSurface, terminalRequestIsMutation } from "./planner.js";
import { resolvePublicationView, publishedContent } from "../../server/workspacePublication.js";
import { applyBrowserIntent, registerWorkspaceClientHost, resetWorkspaceClientHosts } from "../ui/applyBrowserIntent.js";
import { applyPersistedChartPatchState } from "../../../components/dashboardComposer/persistedChartPatch.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createVoiceClient } from "../ui/voiceClient.js";
import { createPlannerClient } from "../ui/plannerClient.js";
import { createFixturePlannerPort } from "../ui/fixtureTransport.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";

function actor(userId = "user-meter") {
  return buildActorContext({
    userId,
    authKind: "preview_fixture",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover"],
    locale: "en-US",
    timezone: "UTC",
    authorizedProjectIds: [],
  });
}

test("terminal intent refuses negation and lets a named surface win", () => {
  assert.equal(terminalRequestIsMutation("Do not filter to Crypto"), false);
  assert.equal(terminalRequestIsMutation("Can you explain how I would filter to Crypto without making changes?"), false);
  assert.equal(terminalRequestIsMutation("Filter Markets to Crypto"), true);
  assert.equal(explicitTerminalSurface("Read holders"), "holders");
  assert.equal(explicitTerminalSurface("Read holders while markets is open"), "");
  assert.equal(explicitTerminalSurface("Read markets and holders"), "");
});

test("live publication refreshes approved feeds and snapshot stays frozen", () => {
  const publication = {
    mode: "live",
    tabs: ["welcome"],
    published_at: "2026-01-01T00:00:00.000Z",
    snapshot_at: "2026-01-01T00:00:00.000Z",
  };
  const pinned = publishedContent(
    {
      name: "Public",
      document_revision: 3,
      active_tab_id: "welcome",
      tabs: [{ id: "welcome", name: "Welcome" }, { id: "secret", name: "Secret" }],
      blocks: {
        welcome: [{ id: "feed", type: "sheet", integrationId: "poly-live", tableId: "tbl", records: [{ price: 1 }] }],
        secret: [{ id: "hidden", type: "text", body: "secretNote" }],
      },
      tables: [{ id: "tbl", integrationId: "poly-live", rows: [[1]] }],
    },
    ["welcome"],
  );
  const project = {
    name: "Public",
    document_revision: 4,
    active_tab_id: "welcome",
    updatedAt: "2026-01-02T00:00:00.000Z",
    tabs: [{ id: "welcome", name: "Welcome" }, { id: "secret", name: "Secret" }],
    blocks: {
      welcome: [
        { id: "feed", type: "sheet", integrationId: "poly-live", tableId: "tbl", records: [{ price: 9 }] },
        { id: "private-edit", type: "text", body: "later private note" },
      ],
      secret: [{ id: "hidden", type: "text", body: "secretNote" }],
    },
    tables: [{ id: "tbl", integrationId: "poly-live", rows: [[9]] }],
  };
  const live = resolvePublicationView({ publication, snapshot: pinned, project });
  assert.equal(live.blocks.secret, undefined);
  assert.equal(JSON.stringify(live).includes("secretNote"), false);
  assert.equal(JSON.stringify(live).includes("later private note"), false);
  assert.equal(live.blocks.welcome[0].records[0].price, 9);
  assert.deepEqual(live.tables[0].rows, [[9]]);

  const frozen = resolvePublicationView({
    publication: { ...publication, mode: "snapshot" },
    snapshot: pinned,
    project,
  });
  assert.equal(frozen.blocks.welcome[0].records[0].price, 1);
  assert.deepEqual(frozen.tables[0].rows, [[1]]);

  const legacy = resolvePublicationView({
    publication: { ...publication, mode: "live" },
    snapshot: null,
    project,
  });
  assert.equal(legacy.tabs.some((tab) => tab.id === "secret"), false);
  assert.equal(JSON.stringify(legacy).includes("secretNote"), false);
  assert.ok(legacy.blocks.welcome.length >= 1);

  const republished = publishedContent(project, ["welcome"]);
  const after = resolvePublicationView({ publication, snapshot: republished, project });
  assert.equal(JSON.stringify(after).includes("later private note"), true);
});

test("live publication refreshes the same approved feed and denies a rebound dataset", () => {
  const publication = { mode: "live", tabs: ["welcome"], published_at: "2026-01-01T00:00:00.000Z" };
  const pinned = publishedContent(
    {
      name: "Public",
      document_revision: 3,
      active_tab_id: "welcome",
      tabs: [{ id: "welcome", name: "Welcome" }],
      blocks: {
        welcome: [
          {
            id: "sheet-1",
            type: "sheet",
            tableId: "sheet-1",
            datasetId: "dataset-a",
            integrationId: "kalshi",
            source: "integration-run",
            pull: { lake: "kalshi", table: "trades", ticker: "MARKET-A" },
            records: [{ price: 1 }],
            cells: { "0,0": "approved-cell" },
          },
        ],
      },
      tables: [{ id: "sheet-1", integrationId: "kalshi", datasetId: "dataset-a", rows: [[1]] }],
    },
    ["welcome"],
  );
  const sameFeed = {
    name: "Public",
    document_revision: 4,
    active_tab_id: "welcome",
    tabs: [{ id: "welcome", name: "Welcome" }],
    blocks: {
      welcome: [
        {
          id: "sheet-1",
          type: "sheet",
          tableId: "sheet-1",
          datasetId: "dataset-a",
          integrationId: "kalshi",
          source: "integration-run",
          pull: { lake: "kalshi", table: "trades", ticker: "MARKET-A" },
          records: [{ price: 9 }],
          cells: { "0,0": "private-cell" },
        },
      ],
    },
    tables: [{ id: "sheet-1", integrationId: "kalshi", datasetId: "dataset-a", rows: [[9]] }],
  };
  const refreshed = resolvePublicationView({ publication, snapshot: pinned, project: sameFeed });
  assert.equal(refreshed.blocks.welcome[0].datasetId, "dataset-a");
  assert.equal(refreshed.blocks.welcome[0].records[0].price, 9);
  assert.deepEqual(refreshed.tables[0].rows, [[9]]);
  assert.equal(refreshed.blocks.welcome[0].cells["0,0"], "approved-cell");
  assert.equal(JSON.stringify(refreshed).includes("private-cell"), false);

  const rebound = {
    ...sameFeed,
    document_revision: 5,
    blocks: {
      welcome: [
        {
          id: "sheet-1",
          type: "sheet",
          tableId: "sheet-1",
          datasetId: "dataset-b",
          integrationId: "kalshi",
          source: "integration-run",
          pull: { lake: "kalshi", table: "trades", ticker: "MARKET-B" },
          records: [{ price: 77 }],
          cells: { "0,0": "rebound-cell" },
        },
      ],
    },
    tables: [{ id: "sheet-1", integrationId: "kalshi", datasetId: "dataset-b", rows: [[77]] }],
  };
  const denied = resolvePublicationView({ publication, snapshot: pinned, project: rebound });
  assert.equal(denied.blocks.welcome[0].datasetId, "dataset-a");
  assert.equal(denied.blocks.welcome[0].records[0].price, 1);
  assert.deepEqual(denied.tables[0].rows, [[1]]);
  assert.equal(JSON.stringify(denied).includes("77"), false);
  assert.equal(JSON.stringify(denied).includes("rebound-cell"), false);
  assert.equal(JSON.stringify(denied).includes("MARKET-B"), false);

  const older = resolvePublicationView({
    publication,
    snapshot: pinned,
    project: { ...sameFeed, document_revision: 2 },
  });
  assert.equal(older.blocks.welcome[0].records[0].price, 1);
});

test("canvas chart callback rejects revision 5 after revision 6 without changing either chart", () => {
  const canvasPath = join(dirname(fileURLToPath(import.meta.url)), "../../../components/dashboardComposer/workspaceCanvas.jsx");
  const source = readFileSync(canvasPath, "utf8");
  const start = source.indexOf("const applyPersistedChartPatch = useCallback");
  const body = source.slice(start, source.indexOf("const reportRun", start));
  const guard = body.indexOf("if (!applied.ok) return");
  const mutate = body.indexOf("liveRef.current =");
  assert.ok(body.includes("applyPersistedChartPatchState"), "canvas callback must use the shared revision check");
  assert.ok(guard >= 0 && mutate > guard, "canvas callback must reject a stale revision before mutating live state");

  const state = {
    pageId: "welcome",
    revision: 6,
    dirty: true,
    cleanBefore: false,
    blocksByPage: {
      welcome: [
        { id: "chart-a", type: "chart", chartDesign: { options: { title: "A dirty", color: "#111111" } } },
        { id: "chart-b", type: "chart", chartDesign: { options: { title: "B dirty", color: "#222222" } } },
      ],
    },
  };
  const before = structuredClone(state);
  const stale = applyPersistedChartPatchState(
    state,
    "chart-b",
    { chartDesign: { options: { title: "B older", color: "#abcdef" } } },
    5,
  );
  assert.equal(stale.ok, false);
  assert.equal(stale.error, "stale_revision");
  assert.deepEqual(stale.state, before);
  assert.deepEqual(state, before);
  assert.equal(stale.state.blocksByPage.welcome[0].chartDesign.options.title, "A dirty");
  assert.equal(stale.state.blocksByPage.welcome[1].chartDesign.options.color, "#222222");
  assert.equal(stale.state.revision, 6);
  assert.equal(stale.state.dirty, true);

  const fresh = applyPersistedChartPatchState(
    state,
    "chart-b",
    { chartDesign: { options: { title: "B saved", color: "#333333" } } },
    7,
  );
  assert.equal(fresh.ok, true);
  assert.equal(fresh.state.blocksByPage.welcome[0].chartDesign.options.title, "A dirty");
  assert.equal(fresh.state.blocksByPage.welcome[1].chartDesign.options.title, "B saved");
  assert.equal(state.blocksByPage.welcome[1].chartDesign.options.title, "B dirty");
});

test("a chart patch uses the target chart design when another chart is selected", async () => {
  resetWorkspaceClientHosts();
  const charts = {
    "chart-a": { options: { title: "A dirty", color: "#111111" } },
    "chart-b": { options: { title: "B dirty", color: "#222222" } },
  };
  let revision = 6;
  const canvasState = () => ({
    pageId: "welcome",
    revision,
    dirty: true,
    cleanBefore: false,
    blocksByPage: {
      welcome: [
        { id: "chart-a", type: "chart", chartDesign: charts["chart-a"] },
        { id: "chart-b", type: "chart", chartDesign: charts["chart-b"] },
      ],
    },
  });
  registerWorkspaceClientHost({
    clientId: "cli-two",
    read: () => ({ chartId: "chart-a", chartDesign: charts["chart-a"], revision, dirty: true }),
    readTarget: (chartId) => ({ chartId, chartDesign: charts[chartId], revision, dirty: true }),
    applyChart: ({ chartId, chartDesign, expectedRevision }) => {
      const applied = applyPersistedChartPatchState(canvasState(), chartId, { chartDesign }, expectedRevision);
      if (!applied.ok) return applied;
      charts[chartId] = chartDesign;
      revision = applied.state.revision;
      return { ok: true };
    },
  });
  const stale = await applyBrowserIntent(
    {
      clientId: "cli-two",
      kind: "chart.patch",
      target: { chartId: "chart-b" },
      expectedRevision: 5,
      payload: {
        chartId: "chart-b",
        chartDesign: { options: { title: "B older", color: "#abcdef" } },
        changedOptions: ["color"],
      },
    },
    { clientId: "cli-two" },
  );
  assert.equal(stale.applied, false);
  assert.equal(stale.error, "stale_revision");
  assert.equal(charts["chart-a"].options.color, "#111111");
  assert.equal(charts["chart-b"].options.color, "#222222");
  assert.equal(revision, 6);

  const applied = await applyBrowserIntent(
    {
      clientId: "cli-two",
      kind: "chart.patch",
      target: { chartId: "chart-b" },
      expectedRevision: 6,
      payload: {
        chartId: "chart-b",
        chartDesign: { options: { title: "B dirty", color: "#2563eb" } },
        changedOptions: ["color"],
      },
    },
    { clientId: "cli-two" },
  );
  assert.equal(applied.applied, true, applied.error);
  assert.equal(applied.readback.chartId, "chart-b");
  assert.equal(charts["chart-b"].options.color, "#2563eb");
  assert.equal(charts["chart-a"].options.color, "#111111");
  assert.equal(charts["chart-a"].options.title, "A dirty");
  resetWorkspaceClientHosts();
});

test("same funded operation charges once and a changed payload is rejected", async () => {
  const store = createMemoryStore();
  const credits = createCreditService({ store });
  const other = createCreditService({ store });
  await store.putAccount("user-meter", { userId: "user-meter", balance: 10, reserved: 0, unlimited: false, lifetimeSpent: 0 });
  const request = {
    actor: actor(),
    operationId: "op-same-0001",
    idempotencyKey: "idem-same-0001",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 3,
  };
  let providerCalls = 0;
  const run = async (service) => {
    const reserved = await service.reserve(request);
    if (!reserved.ok) return reserved;
    const execution = await service.claimExecution({ actor: request.actor, operationId: request.operationId, leaseOwner: "test" });
    if (execution.claimed) {
      providerCalls += 1;
      await service.settle({ actor: request.actor, operationId: request.operationId, actualCredits: 3 });
    }
    return reserved;
  };
  const [first, second] = await Promise.all([run(credits), run(other)]);
  assert.equal(first.ok || second.ok, true);
  assert.equal(providerCalls, 1);
  const account = await store.getAccount("user-meter");
  assert.equal(account.lifetimeSpent, 3);
  assert.equal(account.balance, 7);

  const mismatch = await credits.reserve({ ...request, idempotencyKey: "idem-changed-0001" });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, "IDEMPOTENCY_PAYLOAD_MISMATCH");

  await store.putAccount("user-empty", { userId: "user-empty", balance: 0, reserved: 0, unlimited: false, lifetimeSpent: 0 });
  let emptyCalls = 0;
  const emptyReq = { ...request, actor: actor("user-empty"), operationId: "op-empty-0001", idempotencyKey: "idem-empty-0001" };
  const emptyResults = await Promise.all([credits.reserve(emptyReq), other.reserve(emptyReq)]);
  for (const row of emptyResults) {
    if (row.ok) emptyCalls += 1;
  }
  assert.equal(emptyCalls, 0);
  assert.equal(emptyResults.every((row) => row.ok === false), true);

  const cancel = await credits.reserve({
    actor: actor(),
    operationId: "op-cancel-0001",
    idempotencyKey: "idem-cancel-0001",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 2,
  });
  assert.equal(cancel.ok, true);
  const released = await credits.release({ actor: actor(), operationId: "op-cancel-0001", reason: "canceled" });
  assert.equal(released.reservation.status, "released");
  const afterCancel = await store.getAccount("user-meter");
  assert.equal(afterCancel.balance, 7);

  await store.putReservation("user-meter:op-crash-0001", {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    reservationId: "rsv_crashrecovery01",
    actorUserId: "user-meter",
    operationId: "op-crash-0001",
    idempotencyKey: "idem-crash-0001",
    capabilityId: "workspace.read",
    usageCategory: "compose",
    estimatedCredits: 1,
    reservedCredits: 1,
    status: "quoted",
    priceScheduleVersion: cancel.reservation.priceScheduleVersion,
    createdAt: new Date().toISOString(),
  });
  const recovered = await other.reserve({
    actor: actor(),
    operationId: "op-crash-0001",
    idempotencyKey: "idem-crash-0001",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 1,
  });
  assert.equal(recovered.ok, true, recovered.message);
  assert.equal(recovered.reservation.status, "reserved");
});

test("a delayed older chart revision does not roll the chart back", async () => {
  resetWorkspaceClientHosts();
  let revision = 6;
  let title = "Newer";
  registerWorkspaceClientHost({
    clientId: "cli-chart",
    read: () => ({ chartId: "chart-b", chartDesign: { options: { title } }, revision, dirty: false }),
    applyChart: ({ chartDesign, expectedRevision }) => {
      title = chartDesign.options.title;
      if (expectedRevision != null) revision = expectedRevision;
      return { ok: true };
    },
  });
  const stale = await applyBrowserIntent(
    {
      clientId: "cli-chart",
      kind: "chart.patch",
      target: { chartId: "chart-b" },
      expectedRevision: 5,
      payload: { chartId: "chart-b", chartDesign: { options: { title: "Older" } } },
    },
    { clientId: "cli-chart" },
  );
  assert.equal(stale.applied, false);
  assert.equal(stale.error, "stale_revision");
  assert.equal(title, "Newer");
  assert.equal(revision, 6);
  resetWorkspaceClientHosts();
});

test("mint success with a failed realtime connection reports capture fallback", async () => {
  const port = createFixturePlannerPort();
  const planner = createPlannerClient({ transport: port });
  const voice = createVoiceClient({
    mediaDevices: {
      async getUserMedia() {
        return {
          getTracks: () => [{ stop() {}, addEventListener() {} }],
          getAudioTracks: () => [{ enabled: true, stop() {} }],
        };
      },
    },
    planner,
    mintSession: async () => ({ available: true, clientSecret: "secret" }),
    connectRealtime: async () => {
      throw new Error("realtime_connect_failed");
    },
    transcribeAudio: async () => ({ text: "read the chart", segmentId: "seg-fallback" }),
  });
  const started = await voice.start({ conversationId: "conv-fallback" });
  assert.equal(started.ok, true);
  assert.equal(started.mode, "streaming_transcribe");
  assert.equal(started.realtimeConnected, false);
  await voice.dispose();
});
