import test from "node:test";
import assert from "node:assert/strict";
import { latestRevision, run, seedWorkspace } from "../workspace/testHelpers.js";
import { createMemoryWorkspaceStore } from "../workspace/store.js";
import { executeWorkspaceCommand } from "../workspace/executor.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { fixtureActor } from "../workspace/testHelpers.js";
import {
  emptyClientContext,
  publicContextChips,
  sanitizeClientContext,
} from "./clientContext.js";
import { getClientContext, putClientContext, resetClientContextStore } from "./clientContextStore.js";
import {
  acknowledgeClientIntent,
  deliverClientIntent,
  enqueueClientIntent,
  listPendingClientIntents,
  resetClientIntentBus,
} from "./clientIntentBus.js";
import { applyBrowserIntent, registerWorkspaceClientHost, resetWorkspaceClientHosts } from "./applyBrowserIntent.js";
import {
  expandChartSpeechArgs,
  resolveChartTarget,
  resolveProjectTarget,
  seriesColorField,
} from "./referenceResolve.js";
import {
  DEFAULT_VOICE_SHORTCUT,
  matchesVoiceShortcut,
  shouldIgnoreVoiceShortcut,
  shortcutMicAction,
} from "./voiceShortcut.js";
import { createWakeTabLock, createMemoryTabStorage } from "./wakeWordTabs.js";
import { createPlannerClient } from "./plannerClient.js";
import { createFixturePlannerPort } from "./fixtureTransport.js";
import { createVoiceClient } from "./voiceClient.js";
import {
  checkVoiceRateLimit,
  reconcileAbsentVoiceReceipts,
  reserveVoiceUsage,
  resetVoiceMeter,
  settleVoiceUsage,
  validateVoiceInput,
} from "./voiceMeter.js";
import {
  bindRealtimeCallId,
  enforceRealtimeCallLimits,
  reserveRealtimeCall,
  resetRealtimeCalls,
} from "./realtimeCalls.js";
import { createCreditService } from "../core/credits.js";
import { createMemoryStore } from "../core/stores/memory.js";
import { executeJarvisCapability } from "../platform/execute.js";
import { createMemoryTerminalHost, resetTerminalViewStore } from "../terminals/viewStateStore.js";
import { noteLiveClient } from "./clientContextStore.js";

test.beforeEach(() => {
  resetClientContextStore();
  resetClientIntentBus();
  resetWorkspaceClientHosts();
  resetVoiceMeter();
  resetRealtimeCalls();
  resetTerminalViewStore();
});

test("client context keeps ids and drops raw rows", () => {
  const clean = sanitizeClientContext({
    clientId: "tab-1",
    projectId: "proj-1",
    chartId: "chart-1",
    revision: 4,
    dirty: true,
    rows: [{ price: 12 }],
    seriesValues: [1, 2, 3],
    terminal: { surface: "war-room", categoryId: "weather", extraRaw: [1, 2] },
  });
  assert.equal(clean.projectId, "proj-1");
  assert.equal(clean.chartId, "chart-1");
  assert.equal(clean.revision, 4);
  assert.equal(clean.dirty, true);
  assert.equal(clean.rows, undefined);
  assert.equal(clean.seriesValues, undefined);
  assert.equal(clean.terminal.categoryId, "weather");
  assert.equal(clean.terminal.extraRaw, undefined);
  assert.equal(emptyClientContext("tab-1").clientId, "tab-1");
  assert.ok(publicContextChips(clean).some((chip) => chip.id === "chart"));
});

test("ambiguous mutations do not fall back to the first authorized project", async () => {
  const store = createMemoryWorkspaceStore();
  const { projectId, sheetId } = await seedWorkspace(store);
  const created = await run(store, "charts.create", { type: "line", sheetId }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  const actor = fixtureActor({ authorizedProjectIds: [projectId, "other-project"] });
  const missing = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-no-project-01",
      idempotencyKey: "idem-no-project-01",
      capabilityId: "charts.update_text",
      actor,
      args: { chartId: created.data.chartId, role: "title", text: "Nope" },
    },
    store,
  );
  assert.equal(missing.status, "needs_clarification");
  assert.match(missing.explanation, /will not guess/i);
  const resolved = resolveProjectTarget({
    command: { capabilityId: "charts.update_text", actor, args: {} },
    context: { projectId },
    mutation: true,
  });
  assert.equal(resolved.projectId, projectId);
});

test("this chart and the second series resolve from the active selection", async () => {
  const store = createMemoryWorkspaceStore();
  const { projectId, sheetId } = await seedWorkspace(store);
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Tape" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  const chartId = created.data.chartId;
  putClientContext({
    userId: "fixture-user-1",
    clientId: "fixture-client-1",
    context: { projectId, chartId, tabId: created.data?.tabId, revision: await latestRevision(store, projectId) },
  });
  assert.equal(getClientContext("fixture-user-1", "fixture-client-1").chartId, chartId);

  const smaller = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-title-smaller",
      idempotencyKey: "idem-title-smaller",
      capabilityId: "charts.update_text",
      actor: fixtureActor({ clientId: "fixture-client-1" }),
      args: { relativeSize: "smaller", role: "title" },
    },
    store,
  );
  assert.equal(smaller.status, "partial", smaller.explanation);
  assert.match(String(smaller.data.chartDesign.options.titleFormat), /14/);

  const second = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-series-red",
      idempotencyKey: "idem-series-red",
      capabilityId: "charts.update_config",
      actor: fixtureActor({ clientId: "fixture-client-1" }),
      args: { series: "second", color: "red" },
    },
    store,
  );
  assert.equal(second.status, "partial", second.explanation);
  assert.equal(second.data.chartDesign.options.color2, "#ef4444");
  assert.equal(seriesColorField(1), "color2");

  const grid = await run(
    store,
    "charts.update_config",
    { field: "grid", value: false },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(grid.status, "success", grid.explanation);
  assert.equal(grid.data.chartDesign.options.grid, false);

  const log = await run(
    store,
    "charts.update_config",
    { chartId, field: "yScale", value: "log" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(log.status, "success", log.explanation);
  assert.equal(log.data.chartDesign.options.yScale, "log");

  const cited = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-cite-01",
      idempotencyKey: "idem-cite-01",
      capabilityId: "charts.update_text",
      actor: fixtureActor({ clientId: "fixture-client-1" }),
      target: { kind: "workspace", projectId },
      args: {
        chartId,
        citation: { role: "title", quote: "Tape", name: "Fixture trades" },
      },
    },
    store,
  );
  assert.equal(cited.status, "partial", cited.explanation);
  assert.equal(cited.data.chartDesign.options.citations[0].name, "Fixture trades");

  const beforeType = cited.data.chartDesign;
  const typed = await run(
    store,
    "charts.change_type",
    { chartId, type: "bar" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(typed.status, "success", typed.explanation);
  assert.equal(typed.data.chartDesign.type, "bar");
  assert.equal(typed.data.chartDesign.options.title, beforeType.options.title);
  assert.equal(typed.data.chartDesign.options.color2, "#ef4444");
  assert.deepEqual(typed.data.chartDesign.mapping, {});

  const undone = await run(store, "workspace.undo", {}, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(undone.status, "success", undone.explanation);

  const many = resolveChartTarget({ args: { reference: "this chart" }, charts: [{ id: "a" }, { id: "b" }] });
  assert.equal(many.ok, false);
  const spoken = expandChartSpeechArgs({ args: { seriesIndex: 1, color: "#ff0000" }, design: { options: {} } });
  assert.equal(spoken.field, "color2");
});

test("chart intent ACK requires the active client readback", async () => {
  let design = { type: "line", style: "default", mapping: {}, options: { title: "A", grid: true } };
  let revision = 3;
  let dirty = false;
  registerWorkspaceClientHost({
    clientId: "cli-live",
    read: () => ({ chartId: "chart-1", chartDesign: design, revision, dirty }),
    applyChart: ({ chartDesign, expectedRevision }) => {
      design = chartDesign;
      if (expectedRevision != null) revision = expectedRevision;
      dirty = false;
      return { ok: true };
    },
  });
  noteLiveClient({ userId: "user-1", clientId: "cli-live" });
  const pending = deliverClientIntent({
    userId: "user-1",
    clientId: "cli-live",
    kind: "chart.patch",
    target: { chartId: "chart-1" },
    expectedRevision: 4,
    payload: { chartId: "chart-1", chartDesign: { ...design, options: { ...design.options, grid: false } } },
  });
  const queued = listPendingClientIntents({ userId: "user-1", clientId: "cli-live" });
  assert.equal(queued.length, 1);
  const applied = await applyBrowserIntent(queued[0], { clientId: "cli-live" });
  assert.equal(applied.applied, true);
  acknowledgeClientIntent({
    userId: "user-1",
    clientId: "cli-live",
    operationId: queued[0].operationId,
    applied: true,
    readback: applied.readback,
  });
  const delivered = await pending;
  assert.equal(delivered.ok, true);
  assert.equal(delivered.readback.chartDesign.options.grid, false);
  assert.equal(delivered.readback.revision, 4);
  assert.equal(delivered.readback.dirty, false);

  design = { type: "line", style: "default", mapping: {}, options: { title: "Local title", grid: true, subtitle: "keep me" } };
  registerWorkspaceClientHost({
    clientId: "cli-live",
    read: () => ({ chartId: "chart-1", chartDesign: design, revision: 3, dirty: true }),
    applyChart: ({ chartDesign }) => {
      design = chartDesign;
      return { ok: true };
    },
  });
  const dirtyApplied = await applyBrowserIntent(
    {
      clientId: "cli-live",
      kind: "chart.patch",
      target: { chartId: "chart-1" },
      payload: {
        chartId: "chart-1",
        changedOptions: ["grid"],
        chartDesign: { type: "line", style: "default", mapping: {}, options: { title: "Server title", grid: false } },
      },
    },
    { clientId: "cli-live" },
  );
  assert.equal(dirtyApplied.applied, true);
  assert.equal(dirtyApplied.readback.chartDesign.options.grid, false);
  assert.equal(dirtyApplied.readback.chartDesign.options.title, "Local title");
  assert.equal(dirtyApplied.readback.chartDesign.options.subtitle, "keep me");

  const foreign = acknowledgeClientIntent({
    userId: "user-2",
    clientId: "cli-live",
    operationId: queued[0].operationId,
    applied: true,
    readback: {},
  });
  assert.equal(foreign.ok, false);
});

test("queued terminal work is not success until the active client ACKs", async () => {
  const host = createMemoryTerminalHost("war-room", { clientId: "cli-term" });
  noteLiveClient({ userId: "user-term", clientId: "cli-term" });
  const command = {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    commandId: "cmd-map-2d-01",
    idempotencyKey: "idem-map-2d-01",
    capabilityId: "map.set_projection",
    actor: fixtureActor({ userId: "user-term", clientId: "cli-term" }),
    args: { surface: "war-room", projection: "2d" },
  };
  // Memory host is in-process, so this path can succeed with local readback.
  const local = await executeJarvisCapability(command);
  assert.equal(local.status, "success", local.explanation);
  assert.equal(host.read().projection, "mercator");

  host.unregister();
  resetTerminalViewStore();
  noteLiveClient({ userId: "user-term", clientId: "cli-term" });
  const waiting = executeJarvisCapability({
    ...command,
    commandId: "cmd-map-2d-02",
    idempotencyKey: "idem-map-2d-02",
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const pending = listPendingClientIntents({ userId: "user-term", clientId: "cli-term" });
  assert.equal(pending.length, 1);
  const remote = createMemoryTerminalHost("war-room", { clientId: "cli-term" });
  const applied = await applyBrowserIntent(pending[0], { clientId: "cli-term" });
  acknowledgeClientIntent({
    userId: "user-term",
    clientId: "cli-term",
    operationId: pending[0].operationId,
    applied: applied.applied,
    readback: applied.readback,
  });
  const acked = await waiting;
  assert.equal(acked.status, "success", acked.explanation);
  assert.equal(acked.data.clientApplied, true);
  assert.equal(remote.read().projection, "mercator");
  remote.unregister();
});

test("Shift+J is ignored while typing and starts or finalizes otherwise", () => {
  const shortcut = { ...DEFAULT_VOICE_SHORTCUT };
  const event = {
    key: "J",
    shiftKey: true,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    repeat: false,
    defaultPrevented: false,
    target: { tagName: "DIV", closest: () => null },
  };
  assert.equal(matchesVoiceShortcut(event, shortcut), true);
  assert.equal(shouldIgnoreVoiceShortcut(event, { enabled: true, featureEnabled: true, activeTab: true }), false);
  assert.equal(
    shouldIgnoreVoiceShortcut(
      { ...event, target: { tagName: "TEXTAREA", closest: () => ({}) } },
      { enabled: true, featureEnabled: true, activeTab: true },
    ),
    true,
  );
  assert.equal(shouldIgnoreVoiceShortcut({ ...event, metaKey: true }, { enabled: true, featureEnabled: true, activeTab: true }), true);
  assert.equal(shouldIgnoreVoiceShortcut({ ...event, repeat: true }, { enabled: true, featureEnabled: true, activeTab: true }), true);
  assert.equal(shouldIgnoreVoiceShortcut({ ...event, isComposing: true }, { enabled: true, featureEnabled: true, activeTab: true }), true);
  assert.equal(shortcutMicAction("idle"), "start");
  assert.equal(shortcutMicAction("listening"), "finalize");
  assert.equal(shortcutMicAction("connecting"), "suppress");
});

test("wake ownership survives more than 60 seconds when the lease is renewed", () => {
  const storage = createMemoryTabStorage();
  let now = 1_000;
  const lock = createWakeTabLock({ tabId: "tab-a", storage, now: () => now, ttlMs: 4000 });
  assert.equal(lock.claim().ok, true);
  now = 1_000 + 61_000;
  assert.equal(lock.isOwner(), false);
  now = 1_000;
  lock.claim();
  for (let elapsed = 0; elapsed <= 61_000; elapsed += 1500) {
    now = 1_000 + elapsed;
    lock.heartbeat();
  }
  assert.equal(lock.isOwner(), true);
  const other = createWakeTabLock({ tabId: "tab-b", storage, now: () => now, ttlMs: 4000 });
  assert.equal(other.claim().ok, false);
});

test("preferCapture does not mint a realtime secret and identical commands use unique turns", async () => {
  let minted = 0;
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
    mintSession: async () => {
      minted += 1;
      return { available: true, clientSecret: "secret" };
    },
    transcribeAudio: async () => ({ text: "make this title smaller", segmentId: `seg-${minted}-${Math.random()}` }),
  });
  const started = await voice.start({ conversationId: "conv-1", preferCapture: true });
  assert.equal(started.ok, true);
  assert.equal(minted, 0);
  await voice.dispose();

  const first = await planner.submitTurn({
    text: "make this title smaller",
    conversationId: "conv-1",
    source: "voice",
    turnId: "turn-a",
    segmentId: "seg-a",
  });
  const repeat = await planner.submitTurn({
    text: "make this title smaller",
    conversationId: "conv-1",
    source: "voice",
    turnId: "turn-b",
    segmentId: "seg-b",
  });
  const retry = await planner.submitTurn({
    text: "make this title smaller",
    conversationId: "conv-1",
    source: "voice",
    turnId: "turn-a",
    segmentId: "seg-a",
  });
  assert.equal(first.duplicate, false);
  assert.equal(repeat.duplicate, false);
  assert.equal(retry.skipped, true);
  assert.equal(port.submitCount(), 2);
});

test("voice endpoints enforce size, rate, credits, and receipts", async () => {
  assert.equal(validateVoiceInput({ kind: "transcribe", bytes: 0 }).ok, false);
  assert.equal(validateVoiceInput({ kind: "speak", text: "" }).ok, false);
  assert.equal(validateVoiceInput({ kind: "transcribe", bytes: 100, durationMs: 120_000 }).ok, false);

  const store = createMemoryStore();
  const credits = createCreditService({ store });
  await store.putAccount("voice-user", { userId: "voice-user", balance: 3, reserved: 0, unlimited: false, lifetimeSpent: 0 });
  const actor = { userId: "voice-user", isOwner: false };
  const reserved = await reserveVoiceUsage({
    actor,
    kind: "speak",
    operationId: "op-speak-1",
    credits,
  });
  assert.equal(reserved.ok, true);
  const settled = await settleVoiceUsage({ actor, operationId: "op-speak-1", actualCredits: 3, credits });
  assert.equal(settled.receipt.status, "settled");
  const denied = await reserveVoiceUsage({
    actor,
    kind: "transcribe",
    operationId: "op-tr-1",
    credits,
  });
  assert.equal(denied.ok, false);

  for (let i = 0; i < 20; i += 1) {
    assert.equal(checkVoiceRateLimit("rate-user", { kind: "session", now: 10_000 + i }).ok, true);
  }
  assert.equal(checkVoiceRateLimit("rate-user", { kind: "session", now: 10_100 }).ok, false);

  await store.putAccount("voice-owner", { userId: "voice-owner", balance: 0, reserved: 0, unlimited: true, lifetimeSpent: 0 });
  const orphan = await reserveVoiceUsage({
    actor: { userId: "voice-owner", isOwner: true },
    kind: "session",
    operationId: "op-orphan",
    credits,
  });
  assert.equal(orphan.ok, true);
  const reconciled = await reconcileAbsentVoiceReceipts({
    actor: { userId: "voice-owner", isOwner: true },
    credits,
    operationIds: ["op-orphan"],
  });
  assert.deepEqual(reconciled, ["op-orphan"]);
});

test("realtime reservations hang up expired or orphan calls", async () => {
  const reserved = reserveRealtimeCall({ userId: "u1", operationId: "call-op-1", now: 1_000, maxMs: 5_000, idleMs: 2_000 });
  assert.equal(reserved.ok, true);
  const second = reserveRealtimeCall({ userId: "u1", operationId: "call-op-2", now: 1_100 });
  assert.equal(second.ok, false);
  assert.equal(bindRealtimeCallId({ operationId: "call-op-1", callId: "rtc_1", userId: "u1", now: 1_200 }).ok, true);
  const hung = [];
  const enforced = await enforceRealtimeCallLimits({
    now: 8_000,
    apiKey: "test",
    hangup: async ({ callId }) => {
      hung.push(callId);
      return { ok: true };
    },
  });
  assert.deepEqual(hung, ["rtc_1"]);
  assert.deepEqual(enforced.expired, ["call-op-1"]);
});

test("panel consumes owned conversation, confirm, and event contracts", async () => {
  const { createPlannerClient } = await import("./plannerClient.js");
  const { reduceJarvisEvents } = await import("./eventReduce.js");
  const {
    conversationCacheKey,
    ownedEventsUrl,
    restoredConversationFromServer,
    userScopedConversationStorage,
  } = await import("./runStreamClient.js");

  const planner = createPlannerClient({
    transport: {
      async resolveApproval(input) {
        return input;
      },
    },
  });
  const missing = await planner.resolveApproval({ runId: "run-1", decision: "approved" });
  assert.equal(missing.reason, "confirmation_required");
  const approved = await planner.resolveApproval({
    runId: "run-1",
    confirmationId: "cfm-1",
    decision: "approved",
  });
  assert.equal(approved.confirmationId, "cfm-1");

  const reduced = reduceJarvisEvents(
    { id: "cnv-1", messages: [] },
    [
      {
        schemaVersion: "1.0.0",
        eventId: "evt-confirm-1",
        type: "confirmation.requested",
        occurredAt: new Date().toISOString(),
        actorUserId: "user-1",
        runId: "run-1",
        payload: { title: "Publish?" },
      },
    ],
  );
  assert.equal(reduced.pendingApproval, null);

  const restored = restoredConversationFromServer({
    conversation: { conversationId: "cnv-owned", title: "Tape" },
    messages: [{ messageId: "msg-1", role: "user", text: "make this title smaller" }],
  });
  assert.equal(restored.id, "cnv-owned");
  assert.equal(restored.messages[0].content, "make this title smaller");

  const eventsUrl = ownedEventsUrl({ runId: "run-9", cursor: "cur-2" });
  assert.equal(eventsUrl.pathname, "/api/jarvis/ui/events");
  assert.equal(eventsUrl.searchParams.get("runId"), "run-9");
  assert.equal(eventsUrl.searchParams.get("cursor"), "cur-2");
  const streamed = ownedEventsUrl({ streamUrl: "/api/jarvis/ui/events?runId=run-9" });
  assert.equal(streamed.searchParams.get("runId"), "run-9");

  const memory = {
    data: {},
    getItem(key) {
      return this.data[key] || null;
    },
    setItem(key, value) {
      this.data[key] = String(value);
    },
    removeItem(key) {
      delete this.data[key];
    },
  };
  const scoped = userScopedConversationStorage(memory, "user-a");
  scoped.setItem("lychee:jarvis:conversations", "{\"ok\":true}");
  assert.equal(memory.getItem(conversationCacheKey("user-a")), "{\"ok\":true}");
  assert.equal(memory.getItem("lychee:jarvis:conversations"), null);
});

test("a finished run settles its progress step and a reused turn does not duplicate lines", async () => {
  const { appendTurnUserMessage, reduceJarvisEvents } = await import("./eventReduce.js");
  const started = reduceJarvisEvents(
    { id: "cnv-reuse", messages: [{ id: "msg-old", role: "user", content: "Earlier line" }, { id: "msg-old-a", role: "assistant", content: "Earlier reply" }], steps: [] },
    [
      {
        schemaVersion: "1.0.0",
        eventId: "evt-progress-1",
        type: "run.progress",
        occurredAt: new Date().toISOString(),
        actorUserId: "user-1",
        runId: "run-2",
        payload: { publicSummary: "Planning the next research step.", status: "running" },
      },
      {
        schemaVersion: "1.0.0",
        eventId: "evt-done-1",
        type: "run.completed",
        occurredAt: new Date().toISOString(),
        actorUserId: "user-1",
        runId: "run-2",
        payload: { text: "Done." },
      },
    ],
  );
  assert.equal(started.steps[0].status, "completed");
  assert.equal(started.messages.filter((message) => message.content === "Earlier line").length, 1);

  const withUser = appendTurnUserMessage(started, "Second line");
  const finished = reduceJarvisEvents(withUser, [
    {
      schemaVersion: "1.0.0",
      eventId: "evt-done-2",
      type: "run.completed",
      occurredAt: new Date().toISOString(),
      actorUserId: "user-1",
      runId: "run-3",
      payload: { text: "Done." },
    },
  ]);
  const replayed = appendTurnUserMessage(finished, "Second line");
  const again = reduceJarvisEvents(replayed, [
    {
      schemaVersion: "1.0.0",
      eventId: "evt-done-2b",
      type: "run.completed",
      occurredAt: new Date().toISOString(),
      actorUserId: "user-1",
      runId: "run-3",
      payload: { text: "Done." },
    },
  ]);
  assert.equal(again.messages.filter((message) => message.content === "Earlier line").length, 1);
  assert.equal(again.messages.filter((message) => message.content === "Second line").length, 1);
  assert.deepEqual(
    again.messages.map((message) => message.content),
    ["Earlier line", "Earlier reply", "Done.", "Second line", "Done."],
  );
});

test("planner messages include the selected chart id from the active client", async () => {
  const { createJarvisRuntime } = await import("../core/runtime.js");
  const { createMemoryStore } = await import("../core/stores/memory.js");
  const { buildActorContext } = await import("../core/actor.js");
  const chartId = "block-myagcaac-mtth4";
  const projectId = "6b353b73727a66898a811507";
  const tabId = "welcome:welcome";
  let seen = [];
  const store = createMemoryStore();
  const actor = buildActorContext({
    userId: "user-chart-context",
    authKind: "session",
    clientId: "cli-chart-context",
    isOwner: false,
    hasMembership: true,
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    authorizedProjectIds: [projectId, "other-project"],
  });
  await store.putAccount(actor.userId, {
    userId: actor.userId,
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: false,
    provider: {
      id: "fixture",
      model: "fixture-deterministic",
      async complete({ messages }) {
        seen = messages;
        return {
          text: "The selected chart is already named.",
          toolCalls: [],
          usage: { inputTokens: 8, outputTokens: 8, cachedTokens: 0 },
        };
      },
    },
  });
  const created = await runtime.sessions.create({ actor });
  await runtime.sessions.saveWorkingContext({
    actor,
    conversationId: created.conversation.conversationId,
    workingContext: {
      clientContext: {
        clientId: actor.clientId,
        projectId,
        tabId,
        chartId,
        blockId: chartId,
        revision: 36,
        dirty: false,
      },
    },
  });
  const run = await runtime.runs.create({
    actor,
    sessionId: created.session.sessionId,
    conversationId: created.conversation.conversationId,
    goal: "Make this chart title smaller",
  });
  const turn = await runtime.planner.executeTurn({
    actor,
    run,
    userText: "Make this chart title smaller",
    conversationId: created.conversation.conversationId,
  });
  assert.equal(turn.status, "completed");
  const modelText = seen.map((message) => String(message.content || "")).join("\n");
  assert.match(modelText, new RegExp(chartId));
  assert.match(modelText, new RegExp(projectId));
  assert.match(modelText, /welcome:welcome/);
  assert.match(modelText, /Do not use the first authorized project/);
  const saved = await runtime.sessions.getConversation({
    actor,
    conversationId: created.conversation.conversationId,
  });
  assert.equal(saved.workingContext.clientContext.chartId, chartId);
});

test("signed-in job actor keeps schemaVersion and the real membership tier", async () => {
  const { createJarvisRuntime } = await import("../core/runtime.js");
  const { createMemoryStore } = await import("../core/stores/memory.js");
  const { actorFromResolvedSession, actorFromJobCheckpoint } = await import("../core/actor.js");
  const { actorContextSchema } = await import("../contract/actor.js");
  const { setPlatformWorkspaceStore, resetPlatformWorkspaceStore } = await import("../platform/stores.js");
  assert.equal(String(process.env.JARVIS_FULL_PLATFORM_ENABLED || ""), "");

  const actor = actorFromResolvedSession({
    session: { userId: "user-chart-job", sessionId: "sess-chart-job" },
    user: {
      _id: "user-chart-job",
      hasMembership: true,
      subscriptionTier: "researcher",
    },
    projectIds: ["fixture-project-1"],
    clientId: "cli-chart-job",
  });
  assert.equal(actor.schemaVersion, "1.0.0");
  assert.equal(actor.membershipTier, "researcher");

  const store = createMemoryStore();
  await store.putAccount(actor.userId, {
    userId: actor.userId,
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const workspace = createMemoryWorkspaceStore();
  const chartActor = fixtureActor({
    userId: actor.userId,
    clientId: actor.clientId,
    authorizedProjectIds: ["fixture-project-1"],
    membershipTier: "researcher",
  });
  const createdProject = await run(
    workspace,
    "workspace.create",
    { name: "Proof", projectId: "fixture-project-1" },
    { actor: chartActor, projectId: "fixture-project-1" },
  );
  assert.equal(createdProject.status, "success", createdProject.explanation);
  const sheet = await run(
    workspace,
    "sheets.create",
    { title: "Fixture trades", columns: [{ id: "price", title: "Price", width: 120, type: "number" }], records: [{ price: 11 }] },
    { actor: chartActor, projectId: "fixture-project-1", expectedRevision: await latestRevision(workspace) },
  );
  assert.ok(sheet.status === "success" || sheet.status === "partial", sheet.explanation);
  assert.ok(sheet.data?.sheetId);
  const seeded = { projectId: "fixture-project-1", sheetId: sheet.data.sheetId };
  const chart = await run(
    workspace,
    "charts.create",
    { type: "line", sheetId: seeded.sheetId, title: "Proof chart" },
    {
      actor: chartActor,
      projectId: seeded.projectId,
      expectedRevision: await latestRevision(workspace, seeded.projectId),
    },
  );
  assert.ok(chart.status === "success" || chart.status === "partial", chart.explanation);
  assert.ok(chart.data?.chartId);
  setPlatformWorkspaceStore(workspace);

  const seenResults = [];
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: true,
    provider: {
      id: "fixture",
      model: "fixture-deterministic",
      async complete({ messages }) {
        const tool = messages.find((row) => row.role === "tool");
        if (tool) {
          seenResults.push(JSON.parse(tool.content));
          return { text: "Updated the title.", toolCalls: [], usage: { inputTokens: 4, outputTokens: 4, cachedTokens: 0 } };
        }
        return {
          text: "",
          toolCalls: [
            {
              id: "call-job-actor",
              name: "charts_update_text",
              capabilityId: "charts.update_text",
              args: {
                projectId: seeded.projectId,
                chartId: chart.data.chartId,
                role: "title",
                text: "Proof chart",
                format: { fontSize: 14 },
              },
            },
          ],
          usage: { inputTokens: 8, outputTokens: 8, cachedTokens: 0 },
        };
      },
    },
  });

  try {
    const created = await runtime.sessions.create({ actor });
    await runtime.sessions.saveWorkingContext({
      actor,
      conversationId: created.conversation.conversationId,
      workingContext: {
        clientContext: {
          clientId: actor.clientId,
          projectId: seeded.projectId,
          chartId: chart.data.chartId,
          blockId: chart.data.chartId,
          revision: await latestRevision(workspace, seeded.projectId),
          titleFontSize: 16,
        },
      },
    });
    const runRow = await runtime.runs.create({
      actor,
      sessionId: created.session.sessionId,
      conversationId: created.conversation.conversationId,
      goal: "Make this chart title smaller",
    });
    const jobs = await store.listJobs({ runId: runRow.runId });
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].checkpoint.actor.schemaVersion, "1.0.0");
    assert.equal(jobs[0].checkpoint.actor.membershipTier, "researcher");
    actorContextSchema.parse(jobs[0].checkpoint.actor);

    const broken = {
      ...jobs[0].checkpoint.actor,
      membershipTier: null,
    };
    delete broken.schemaVersion;
    assert.throws(() => actorContextSchema.parse(broken));
    const rebuilt = actorFromJobCheckpoint(broken, { runId: runRow.runId, sessionId: created.session.sessionId });
    assert.equal(rebuilt.schemaVersion, "1.0.0");
    assert.equal(rebuilt.membershipTier, undefined);
    jobs[0].checkpoint = { ...jobs[0].checkpoint, actor: broken };
    await store.putJob(jobs[0]);

    const worker = runtime.makeWorker("worker-chart-job");
    const tick = await worker.tick();
    assert.equal(tick.status, "completed", tick.error);
    assert.equal(seenResults[0]?.errorCode || undefined, undefined, seenResults[0]?.explanation);
    assert.notEqual(seenResults[0]?.status, "error");
  } finally {
    resetPlatformWorkspaceStore();
  }
});

test("malformed chart args are rejected and do not change the chart", async () => {
  const { createJarvisRuntime } = await import("../core/runtime.js");
  const { createMemoryStore } = await import("../core/stores/memory.js");
  const { buildActorContext } = await import("../core/actor.js");
  const { setPlatformWorkspaceStore, resetPlatformWorkspaceStore } = await import("../platform/stores.js");

  const actor = buildActorContext({
    userId: "user-chart-args",
    authKind: "session",
    clientId: "cli-chart-args",
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    authorizedProjectIds: ["fixture-project-1"],
  });
  const store = createMemoryStore();
  await store.putAccount(actor.userId, {
    userId: actor.userId,
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const workspace = createMemoryWorkspaceStore();
  const chartActor = fixtureActor({
    userId: actor.userId,
    clientId: actor.clientId,
    authorizedProjectIds: ["fixture-project-1"],
  });
  const createdProject = await run(
    workspace,
    "workspace.create",
    { name: "Proof", projectId: "fixture-project-1" },
    { actor: chartActor, projectId: "fixture-project-1" },
  );
  assert.equal(createdProject.status, "success", createdProject.explanation);
  const sheet = await run(
    workspace,
    "sheets.create",
    { title: "Fixture trades", columns: [{ id: "price", title: "Price", width: 120, type: "number" }], records: [{ price: 11 }] },
    { actor: chartActor, projectId: "fixture-project-1", expectedRevision: await latestRevision(workspace) },
  );
  assert.ok(sheet.status === "success" || sheet.status === "partial", sheet.explanation);
  assert.ok(sheet.data?.sheetId);
  const seeded = { projectId: "fixture-project-1", sheetId: sheet.data.sheetId };
  const chart = await run(
    workspace,
    "charts.create",
    { type: "line", sheetId: seeded.sheetId, title: "Proof chart" },
    { actor: chartActor, projectId: seeded.projectId, expectedRevision: await latestRevision(workspace, seeded.projectId) },
  );
  assert.ok(chart.status === "success" || chart.status === "partial", chart.explanation);
  assert.ok(chart.data?.chartId);
  const before = await latestRevision(workspace, seeded.projectId);
  setPlatformWorkspaceStore(workspace);

  let toolResult = null;
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: true,
    provider: {
      id: "fixture",
      model: "fixture-deterministic",
      async complete({ messages }) {
        const tool = messages.find((row) => row.role === "tool");
        if (tool) {
          toolResult = JSON.parse(tool.content);
          return { text: "Those chart arguments were rejected.", toolCalls: [], usage: { inputTokens: 4, outputTokens: 4, cachedTokens: 0 } };
        }
        return {
          text: "",
          toolCalls: [
            {
              id: "call-bad-args",
              name: "charts_update_text",
              capabilityId: "charts.update_text",
              args: {
                projectId: seeded.projectId,
                chartId: chart.data.chartId,
                role: "title",
                format: { fontSize: 14, fontWeight: null, extra: true },
              },
            },
          ],
          usage: { inputTokens: 8, outputTokens: 8, cachedTokens: 0 },
        };
      },
    },
  });

  try {
    const created = await runtime.sessions.create({ actor });
    const runRow = await runtime.runs.create({
      actor,
      sessionId: created.session.sessionId,
      conversationId: created.conversation.conversationId,
      goal: "Make this chart title smaller",
    });
    const tick = await runtime.makeWorker("worker-chart-args").tick();
    assert.equal(tick.status, "completed", tick.error);
    assert.equal(toolResult.status, "error");
    assert.equal(toolResult.errorCode, "SCHEMA_INVALID");
    assert.equal(await latestRevision(workspace, seeded.projectId), before);
    const saved = await workspace.get(seeded.projectId);
    const block = Object.values(saved.document.blocks).flat().find((row) => row.id === chart.data.chartId);
    assert.equal(block.chartDesign.options.title, "Proof chart");
    assert.equal(block.chartDesign.options.titleFormat, undefined);
    assert.equal(runRow.runId.length > 0, true);
  } finally {
    resetPlatformWorkspaceStore();
  }
});

test("a smaller title command uses a size below the selected chart title", async () => {
  const { createJarvisRuntime } = await import("../core/runtime.js");
  const { createMemoryStore } = await import("../core/stores/memory.js");
  const { buildActorContext } = await import("../core/actor.js");
  const { setPlatformWorkspaceStore, resetPlatformWorkspaceStore } = await import("../platform/stores.js");
  const { readTextFormat } = await import("@/components/dashboardComposer/chartDesign/chartLabelFormat");

  const actor = buildActorContext({
    userId: "user-chart-smaller",
    authKind: "session",
    clientId: "cli-chart-smaller",
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    authorizedProjectIds: ["fixture-project-1"],
  });
  const store = createMemoryStore();
  await store.putAccount(actor.userId, {
    userId: actor.userId,
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const workspace = createMemoryWorkspaceStore();
  const chartActor = fixtureActor({
    userId: actor.userId,
    clientId: actor.clientId,
    authorizedProjectIds: ["fixture-project-1"],
  });
  const createdProject = await run(
    workspace,
    "workspace.create",
    { name: "Proof", projectId: "fixture-project-1" },
    { actor: chartActor, projectId: "fixture-project-1" },
  );
  assert.equal(createdProject.status, "success", createdProject.explanation);
  const sheet = await run(
    workspace,
    "sheets.create",
    { title: "Fixture trades", columns: [{ id: "price", title: "Price", width: 120, type: "number" }], records: [{ price: 11 }] },
    { actor: chartActor, projectId: "fixture-project-1", expectedRevision: await latestRevision(workspace) },
  );
  assert.ok(sheet.status === "success" || sheet.status === "partial", sheet.explanation);
  assert.ok(sheet.data?.sheetId);
  const seeded = { projectId: "fixture-project-1", sheetId: sheet.data.sheetId };
  const chart = await run(
    workspace,
    "charts.create",
    { type: "line", sheetId: seeded.sheetId, title: "Proof chart" },
    { actor: chartActor, projectId: seeded.projectId, expectedRevision: await latestRevision(workspace, seeded.projectId) },
  );
  assert.ok(chart.status === "success" || chart.status === "partial", chart.explanation);
  assert.ok(chart.data?.chartId);
  const currentSize = readTextFormat(chart.data.chartDesign?.options || {}, "title").fontSize;
  assert.equal(currentSize, 16);
  setPlatformWorkspaceStore(workspace);

  let modelText = "";
  let chosenSize = null;
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: true,
    provider: {
      id: "fixture",
      model: "fixture-deterministic",
      async complete({ messages }) {
        const tool = messages.find((row) => row.role === "tool");
        if (tool) {
          return { text: "The title is smaller.", toolCalls: [], usage: { inputTokens: 4, outputTokens: 4, cachedTokens: 0 } };
        }
        modelText = messages.map((message) => String(message.content || "")).join("\n");
        const match = modelText.match(/selected chart title size is (\d+)px/);
        assert.ok(match, "planner messages must include the selected chart title size");
        const current = Number(match[1]);
        chosenSize = current - 2;
        assert.ok(chosenSize < current);
        return {
          text: "",
          toolCalls: [
            {
              id: "call-smaller",
              name: "charts_update_text",
              capabilityId: "charts.update_text",
              args: {
                projectId: seeded.projectId,
                chartId: chart.data.chartId,
                role: "title",
                text: "Proof chart",
                format: { fontSize: chosenSize },
              },
            },
          ],
          usage: { inputTokens: 8, outputTokens: 8, cachedTokens: 0 },
        };
      },
    },
  });

  try {
    const created = await runtime.sessions.create({ actor });
    await runtime.sessions.saveWorkingContext({
      actor,
      conversationId: created.conversation.conversationId,
      workingContext: {
        clientContext: {
          clientId: actor.clientId,
          projectId: seeded.projectId,
          chartId: chart.data.chartId,
          blockId: chart.data.chartId,
          titleFontSize: currentSize,
          revision: await latestRevision(workspace, seeded.projectId),
        },
      },
    });
    await runtime.runs.create({
      actor,
      sessionId: created.session.sessionId,
      conversationId: created.conversation.conversationId,
      goal: "Make this chart title smaller",
    });
    const tick = await runtime.makeWorker("worker-chart-smaller").tick();
    assert.equal(tick.status, "completed", tick.error);
    assert.match(modelText, /16px/);
    assert.match(modelText, /size below 16px/);
    const saved = await workspace.get(seeded.projectId);
    const block = Object.values(saved.document.blocks).flat().find((row) => row.id === chart.data.chartId);
    const nextSize = readTextFormat(block.chartDesign.options, "title").fontSize;
    assert.equal(nextSize, chosenSize);
    assert.ok(nextSize < currentSize);
  } finally {
    resetPlatformWorkspaceStore();
  }
});

test("client tab welcome:welcome finds the chart stored under welcome", async () => {
  const store = createMemoryWorkspaceStore();
  const { projectId, sheetId } = await seedWorkspace(store);
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Proof chart" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const savedBefore = await store.get(projectId);
  assert.equal(savedBefore.document.active_tab_id, "welcome");
  assert.ok(savedBefore.document.blocks.welcome.some((block) => block.id === chartId));
  assert.equal(savedBefore.document.blocks["welcome:welcome"], undefined);

  const other = await run(
    store,
    "tabs.create",
    { name: "Other", tabId: "other-tab" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(other.status, "success", other.explanation);
  const otherSheet = await run(
    store,
    "sheets.create",
    {
      title: "Other trades",
      tabId: "other-tab",
      columns: [{ id: "price", title: "Price", width: 120, type: "number" }],
      records: [{ price: 9 }],
    },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(otherSheet.status, "success", otherSheet.explanation);
  const otherChart = await run(
    store,
    "charts.create",
    { type: "bar", sheetId: otherSheet.data.sheetId, title: "Other chart", tabId: "other-tab" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(otherChart.status, "success", otherChart.explanation);

  putClientContext({
    userId: "fixture-user-1",
    clientId: "fixture-client-1",
    context: {
      projectId,
      chartId,
      tabId: "welcome:welcome",
      titleFontSize: 16,
      revision: await latestRevision(store, projectId),
    },
  });

  const smaller = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-welcome-page-tab",
      idempotencyKey: "idem-welcome-page-tab",
      capabilityId: "charts.update_text",
      actor: fixtureActor({ clientId: "fixture-client-1" }),
      args: {
        projectId,
        chartId,
        role: "title",
        text: "Proof chart",
        format: { fontSize: 14 },
      },
    },
    store,
  );
  assert.equal(smaller.status, "partial", smaller.explanation);
  assert.notEqual(smaller.errorCode, "CHART_NOT_FOUND");
  const saved = await store.get(projectId);
  const block = saved.document.blocks.welcome.find((row) => row.id === chartId);
  assert.match(String(block.chartDesign.options.titleFormat), /14/);
  const untouched = saved.document.blocks["other-tab"].find((row) => row.id === otherChart.data.chartId);
  assert.equal(untouched.chartDesign.options.title, "Other chart");
  assert.equal(untouched.chartDesign.options.titleFormat, undefined);

  putClientContext({
    userId: "fixture-user-1",
    clientId: "fixture-client-1",
    context: {
      projectId,
      chartId: otherChart.data.chartId,
      tabId: "welcome:welcome",
      revision: await latestRevision(store, projectId),
    },
  });
  const wrongTab = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-welcome-wrong-tab",
      idempotencyKey: "idem-welcome-wrong-tab",
      capabilityId: "charts.update_text",
      actor: fixtureActor({ clientId: "fixture-client-1" }),
      args: {
        projectId,
        chartId: otherChart.data.chartId,
        role: "title",
        format: { fontSize: 14 },
      },
    },
    store,
  );
  assert.equal(wrongTab.status, "error");
  assert.equal(wrongTab.errorCode, "CHART_NOT_FOUND");
  const afterMiss = await store.get(projectId);
  const stillOther = afterMiss.document.blocks["other-tab"].find((row) => row.id === otherChart.data.chartId);
  assert.equal(stillOther.chartDesign.options.titleFormat, undefined);
});
