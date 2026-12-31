import assert from "node:assert/strict";
import test from "node:test";
import { createCreditService } from "./credits.js";
import { createMemoryStore } from "./stores/memory.js";
import { buildActorContext } from "./actor.js";
import { explicitTerminalSurface, terminalRequestIsMutation } from "./planner.js";
import { resolvePublicationView, publishedContent } from "../../server/workspacePublication.js";
import { applyBrowserIntent, registerWorkspaceClientHost, resetWorkspaceClientHosts } from "../ui/applyBrowserIntent.js";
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
