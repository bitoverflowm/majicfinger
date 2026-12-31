import test, { after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { createJarvisRuntime } from "./runtime.js";
import { createMemoryStore } from "./stores/memory.js";
import { buildActorContext } from "./actor.js";
import { executeWorkspaceCommand } from "../workspace/executor.js";
import { publishedContent, publicationContent } from "../../server/workspacePublication.js";
import { reserveVoiceUsage, resetVoiceMeter } from "../ui/voiceMeter.js";
import { submitUiTurn, resetUiRuntimeForTests } from "../ui/serverPlanner.js";

function actor(overrides = {}) {
  return buildActorContext({
    userId: "user-a",
    authKind: "preview_fixture",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: ["project-a"],
    ...overrides,
  });
}

async function seededRuntime({ balance = 40 } = {}) {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({ store, flagEnabled: true });
  await store.putAccount("user-a", {
    userId: "user-a",
    balance,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  return runtime;
}

test("concurrent duplicate commands execute once and charge once", async () => {
  const runtime = await seededRuntime();
  let calls = 0;
  runtime.registry.register(
    {
      id: "workspace.list",
      family: "workspace",
      description: "List workspaces for concurrent idempotency.",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["workspace.read"],
      availability: "jarvis_wired",
      usageCategory: "compose",
      sideEffect: "read",
      idempotent: true,
      retrySafe: true,
      requiresConfirmation: false,
      executor: "test#workspace.list",
      sourceFiles: ["src/lib/jarvis/core/operatingLayer.test.js"],
      tests: ["src/lib/jarvis/core/operatingLayer.test.js"],
    },
    async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { status: "success", explanation: "Listed workspaces.", data: { calls } };
    },
  );
  const command = (commandId) => ({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    commandId,
    idempotencyKey: "idem-concurrent-list",
    capabilityId: "workspace.list",
    args: {},
  });
  const [first, second] = await Promise.all([
    runtime.executor.execute(command("cmd-concurrent-0001"), actor()),
    runtime.executor.execute(command("cmd-concurrent-0002"), actor()),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.status, "success");
  assert.equal(second.status, "success");
  const account = await runtime.store.getAccount("user-a");
  assert.equal(account.lifetimeSpent, 4);
  assert.equal(account.reserved, 0);
});

test("cancel releases credits reserved by that run", async () => {
  const runtime = await seededRuntime();
  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({ actor: actor(), sessionId: session.sessionId, goal: "hold" });
  const reserved = await runtime.credits.reserve({
    actor: actor(),
    operationId: "cmd-cancel-hold",
    idempotencyKey: `${run.runId}:call-1`,
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  assert.equal(reserved.ok, true);
  let account = await runtime.store.getAccount("user-a");
  assert.equal(account.reserved, 4);
  await runtime.runs.cancel({ actor: actor(), runId: run.runId });
  account = await runtime.store.getAccount("user-a");
  assert.equal(account.reserved, 0);
  assert.equal(account.balance, 40);
  const reservation = await runtime.store.getReservation("user-a:cmd-cancel-hold");
  assert.equal(reservation.status, "released");
});

test("a stale project grant cannot rename a project after ownership changes", async () => {
  const { createMongoWorkspaceStore } = await import("../workspace/mongoStore.js");
  const { default: dbConnect } = await import("@/lib/dbConnect");
  const { default: WorkspaceDashboard } = await import("@/models/WorkspaceDashboards");
  await dbConnect();
  const store = createMongoWorkspaceStore();
  const projectId = new mongoose.Types.ObjectId().toString();
  const owner = actor({ userId: "owner-a", authorizedProjectIds: [projectId] });
  const created = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-own-0001",
      idempotencyKey: `idem-own-${projectId}`,
      capabilityId: "workspace.create",
      actor: owner,
      args: { name: "Owned", projectId },
    },
    store,
  );
  assert.equal(created.status, "success", created.explanation);
  await WorkspaceDashboard.updateOne({ _id: projectId }, { $set: { user_id: "owner-b" } });
  const stale = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-own-0002",
      idempotencyKey: `idem-own-stale-${projectId}`,
      capabilityId: "workspace.rename",
      actor: owner,
      target: { kind: "workspace", projectId },
      args: { name: "Taken over", projectId },
    },
    store,
  );
  assert.equal(stale.status, "permission_required", stale.explanation);
  assert.equal((await store.get(projectId)).document.name, "Owned");
  assert.equal((await store.get(projectId)).userId, "owner-b");
  await WorkspaceDashboard.deleteOne({ _id: projectId });
});

test("worker resume reloads the current actor and refuses a missing user", async () => {
  const { default: dbConnect } = await import("@/lib/dbConnect");
  await dbConnect();
  const runtime = await seededRuntime();
  const userId = new mongoose.Types.ObjectId().toString();
  const jobActor = actor({ userId, authorizedProjectIds: ["revoked-project"] });
  const { session } = await runtime.sessions.create({ actor: jobActor });
  await runtime.runs.create({ actor: jobActor, sessionId: session.sessionId, goal: "resume", userText: "resume" });
  const worker = runtime.makeWorker("worker-revalidate");
  const tick = await worker.tick();
  assert.equal(tick.claimed, true);
  assert.equal(tick.status, "failed");
  assert.match(String(tick.error || ""), /job_actor_unauthorized/);
});

test("published content pins the approved revision and a missing snapshot is not the live document", async () => {
  const content = publishedContent(
    {
      name: "Public",
      document_revision: 7,
      active_tab_id: "welcome",
      tabs: [{ id: "welcome", name: "Welcome" }, { id: "secret", name: "Secret" }],
      blocks: { welcome: [{ id: "note", type: "text", body: "shown" }], secret: [{ id: "hidden", type: "text", body: "secretNote" }] },
      tables: [],
    },
    ["welcome"],
  );
  assert.equal(content.revision, 7);
  assert.equal(content.blocks.secret, undefined);
  assert.equal(JSON.stringify(content).includes("secretNote"), false);
  const missing = await publicationContent({ mode: "live", snapshot: null, project_id: "missing", user_id: "nobody" });
  assert.equal(missing, null);
});

test("voice receipt replay survives clearing the process-local receipt map", async () => {
  resetVoiceMeter();
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({ store, flagEnabled: true });
  await store.putAccount("voice-user", { userId: "voice-user", balance: 20, reserved: 0, unlimited: false, lifetimeSpent: 0 });
  const voiceActor = actor({ userId: "voice-user" });
  const first = await reserveVoiceUsage({
    actor: voiceActor,
    kind: "speak",
    operationId: "voice-op-1",
    credits: runtime.credits,
    store,
  });
  assert.equal(first.ok, true);
  assert.equal(first.replay, false);
  resetVoiceMeter();
  const replay = await reserveVoiceUsage({
    actor: voiceActor,
    kind: "speak",
    operationId: "voice-op-1",
    credits: runtime.credits,
    store,
  });
  assert.equal(replay.replay, true);
  const account = await store.getAccount("voice-user");
  assert.equal(account.reserved, first.receipt.estimatedCredits);
});

test("turn retry stays idempotent after the UI runtime is reset", async () => {
  if (!process.env.MONGODB_URI_DEV && !process.env.MONGODB_URI) {
    return;
  }
  process.env.JARVIS_UI_PREVIEW = "1";
  process.env.JARVIS_FIXTURE_MODE = "1";
  process.env.JARVIS_LLM_DISABLED = "1";
  delete process.env.JARVIS_CORE_STORE;
  resetUiRuntimeForTests();
  const turn = {
    actor: actor({ userId: "turn-retry-user" }),
    text: "List my projects",
    idempotencyKey: `turn-retry-${Date.now()}`,
    clientId: "cli-turn-retry",
    wait: true,
  };
  const first = await submitUiTurn(turn);
  assert.equal(first.duplicate, false, first.error || first.text);
  resetUiRuntimeForTests();
  const second = await submitUiTurn(turn);
  assert.equal(second.duplicate, true);
  assert.equal(second.runId, first.runId);
  resetUiRuntimeForTests();
});

after(() => {
  resetUiRuntimeForTests();
});
