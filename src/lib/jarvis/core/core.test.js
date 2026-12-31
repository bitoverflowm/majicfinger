import test from "node:test";
import assert from "node:assert/strict";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { createJarvisRuntime } from "./runtime.js";
import { createMemoryStore } from "./stores/memory.js";
import { buildActorContext } from "./actor.js";
import { isJarvisFullPlatformEnabled } from "./flag.js";
import { JARVIS_CORE_LIMITS } from "./limits.js";
import { createFixtureProvider } from "./provider.js";

function actor(overrides = {}) {
  return buildActorContext({
    userId: "user-a",
    authKind: "preview_fixture",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: ["project-a"],
    ...overrides,
  });
}

function command(overrides = {}) {
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    commandId: "cmd-core-0001",
    idempotencyKey: "idem-core-0001",
    capabilityId: "tool.discover",
    args: {},
    ...overrides,
  };
}

async function seededRuntime({ flagEnabled = true, balance = 20, provider } = {}) {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({
    store,
    flagEnabled,
    provider:
      provider ||
      createFixtureProvider({
        script: [
          {
            text: "Checking capabilities.",
            toolCalls: [{ id: "call-1", name: "tool_discover", capabilityId: "tool.discover", args: {} }],
          },
          { text: "Discovery complete.", toolCalls: [] },
        ],
      }),
  });
  await store.putAccount("user-a", {
    userId: "user-a",
    balance,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  await store.putAccount("user-b", {
    userId: "user-b",
    balance: 20,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  runtime.registry.register(
    {
      id: "workspace.read",
      family: "workspace",
      description: "Read a workspace document for core metering tests.",
      examples: ["Open this project"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: { projectId: { type: "string", maxLength: 80 } },
      },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["workspace.read"],
      availability: "jarvis_wired",
      usageCategory: "compose",
      sideEffect: "read",
      idempotent: true,
      retrySafe: true,
      requiresConfirmation: false,
      executor: "test#workspace.read",
      sourceFiles: ["src/lib/jarvis/core/core.test.js"],
      tests: ["src/lib/jarvis/core/core.test.js"],
    },
    async ({ args }) => ({
      status: "success",
      explanation: "Workspace read fixture.",
      data: { projectId: args.projectId || "project-a" },
    }),
  );
  return runtime;
}

test("feature flag defaults on", () => {
  assert.equal(isJarvisFullPlatformEnabled({}), true);
  assert.equal(isJarvisFullPlatformEnabled({ JARVIS_FULL_PLATFORM_ENABLED: "1" }), true);
  assert.equal(isJarvisFullPlatformEnabled({ JARVIS_FULL_PLATFORM_ENABLED: "0" }), false);
});

test("idempotency: retrying the same actor key does not re-execute or re-charge", async () => {
  const runtime = await seededRuntime();
  let calls = 0;
  runtime.registry.register(
    {
      id: "workspace.list",
      family: "workspace",
      description: "List workspaces for idempotency tests.",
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
      sourceFiles: ["src/lib/jarvis/core/core.test.js"],
      tests: ["src/lib/jarvis/core/core.test.js"],
    },
    async () => {
      calls += 1;
      return { status: "success", explanation: "Listed workspaces.", data: { calls } };
    },
  );

  const first = await runtime.executor.execute(
    command({
      commandId: "cmd-idem-0001",
      idempotencyKey: "idem-list-0001",
      capabilityId: "workspace.list",
    }),
    actor(),
  );
  const second = await runtime.executor.execute(
    command({
      commandId: "cmd-idem-0002",
      idempotencyKey: "idem-list-0001",
      capabilityId: "workspace.list",
    }),
    actor(),
  );

  assert.equal(first.status, "success");
  assert.equal(second.status, "success");
  assert.equal(calls, 1);
  assert.deepEqual(second.data, first.data);
  const account = await runtime.store.getAccount("user-a");
  assert.equal(account.lifetimeSpent, 4);
  const ledger = await runtime.store.listLedger("user-a");
  const settles = ledger.filter((row) => row.reason === "jarvis_settle");
  assert.equal(settles.length, 1);
});

test("auth denial: signed-out, mismatched identity, foreign project, and foreign run", async () => {
  const runtime = await seededRuntime();

  const signedOut = await runtime.executor.execute(command(), null);
  assert.equal(signedOut.status, "permission_required");
  assert.equal(signedOut.errorCode, "SIGNED_OUT");

  const mismatch = await runtime.executor.execute(
    command({ actor: actor({ userId: "user-b" }) }),
    actor(),
  );
  assert.equal(mismatch.status, "permission_required");
  assert.equal(mismatch.errorCode, "ACTOR_MISMATCH");

  const foreignProject = await runtime.executor.execute(
    command({
      commandId: "cmd-auth-0003",
      idempotencyKey: "idem-auth-0003",
      capabilityId: "workspace.read",
      args: { projectId: "project-other" },
      target: { kind: "workspace", projectId: "project-other" },
    }),
    actor(),
  );
  assert.equal(foreignProject.status, "permission_required");
  assert.equal(foreignProject.errorCode, "PROJECT_DENIED");

  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({
    actor: actor(),
    sessionId: session.sessionId,
    goal: "private run",
  });
  await assert.rejects(
    () => runtime.runs.get({ actor: actor({ userId: "user-b" }), runId: run.runId }),
    (err) => err.code === "TENANT_DENIED",
  );
  await assert.rejects(
    () => runtime.events.listForActor({ actor: actor({ userId: "user-b" }), runId: run.runId }),
    (err) => err.code === "TENANT_DENIED",
  );
});

test("credit reserve and settle: quote, hold, settle once, reject exhausted, refund on failure", async () => {
  const runtime = await seededRuntime({ balance: 5 });

  const reserved = await runtime.credits.reserve({
    actor: actor(),
    operationId: "op-credit-0001",
    idempotencyKey: "idem-credit-0001",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  assert.equal(reserved.ok, true);
  assert.equal(reserved.reservation.status, "reserved");
  let account = await runtime.store.getAccount("user-a");
  assert.equal(account.balance, 1);

  const replay = await runtime.credits.reserve({
    actor: actor(),
    operationId: "op-credit-0001",
    idempotencyKey: "idem-credit-0001",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  assert.equal(replay.replay, true);
  account = await runtime.store.getAccount("user-a");
  assert.equal(account.balance, 1);

  const settled = await runtime.credits.settle({
    actor: actor(),
    operationId: "op-credit-0001",
    actualCredits: 3,
  });
  assert.equal(settled.replay, false);
  assert.equal(settled.charged, 3);
  assert.equal(settled.refund, 1);
  const settledAgain = await runtime.credits.settle({
    actor: actor(),
    operationId: "op-credit-0001",
    actualCredits: 3,
  });
  assert.equal(settledAgain.replay, true);
  account = await runtime.store.getAccount("user-a");
  assert.equal(account.balance, 2);
  assert.equal(account.lifetimeSpent, 3);

  const exhausted = await runtime.credits.reserve({
    actor: actor(),
    operationId: "op-credit-0002",
    idempotencyKey: "idem-credit-0002",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  assert.equal(exhausted.ok, false);
  assert.equal(exhausted.code, "CREDITS_EXHAUSTED");

  runtime.registry.register(
    {
      id: "workspace.rename",
      family: "workspace",
      description: "Rename fixture that fails after reserve.",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["workspace.write"],
      availability: "jarvis_wired",
      usageCategory: "compose",
      sideEffect: "workspace",
      idempotent: false,
      retrySafe: false,
      requiresConfirmation: false,
      executor: "test#workspace.rename",
      sourceFiles: ["src/lib/jarvis/core/core.test.js"],
      tests: ["src/lib/jarvis/core/core.test.js"],
    },
    async () => {
      throw new Error("simulated executor failure");
    },
  );
  await runtime.store.putAccount("user-a", {
    userId: "user-a",
    balance: 10,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const failed = await runtime.executor.execute(
    command({
      commandId: "cmd-credit-fail",
      idempotencyKey: "idem-credit-fail",
      capabilityId: "workspace.rename",
    }),
    actor(),
  );
  assert.equal(failed.status, "error");
  account = await runtime.store.getAccount("user-a");
  assert.equal(account.balance, 10);
  const reservation = await runtime.store.getReservation("user-a:cmd-credit-fail");
  assert.equal(reservation.status, "released");
});

test("worker lease recovery: expired lease returns to queued and a second worker can claim", async () => {
  let now = Date.parse("2026-12-29T16:00:00.000Z");
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: true,
    now: () => now,
  });
  const job = await runtime.jobs.enqueue({
    actor: actor(),
    runId: "run_fixture_0001",
    type: "core.reconcile_credits",
    payload: {},
  });

  const claimed = await runtime.jobs.claim({ workerId: "worker-a", leaseMs: 1_000 });
  assert.equal(claimed.jobId, job.jobId);
  assert.equal(claimed.status, "leased");
  assert.equal(claimed.leaseOwner, "worker-a");

  const blocked = await runtime.jobs.claim({ workerId: "worker-b", leaseMs: 1_000 });
  assert.equal(blocked, null);

  now += 1_500;
  const recovered = await runtime.jobs.recoverExpiredLeases();
  assert.equal(recovered.length, 1);
  assert.equal(recovered[0].status, "queued");
  assert.equal(recovered[0].leaseOwner, null);

  const reclaimed = await runtime.jobs.claim({ workerId: "worker-b", leaseMs: 1_000 });
  assert.equal(reclaimed.jobId, job.jobId);
  assert.equal(reclaimed.leaseOwner, "worker-b");
  assert.equal(reclaimed.attempts, 2);

  const worker = runtime.makeWorker("worker-b");
  const tick = await worker.tick();
  assert.equal(tick.claimed, false);
  await runtime.jobs.complete({ jobId: job.jobId, workerId: "worker-b" });
  const done = await store.getJob(job.jobId);
  assert.equal(done.status, "completed");
});

test("schema validation rejects unknown args and unsafe payloads", async () => {
  const runtime = await seededRuntime();
  const unknown = await runtime.executor.execute(
    command({ args: { family: "charts", extra: true } }),
    actor(),
  );
  assert.equal(unknown.status, "error");
  assert.equal(unknown.errorCode, "SCHEMA_INVALID");

  const url = await runtime.executor.execute(
    command({
      commandId: "cmd-unsafe-0002",
      idempotencyKey: "idem-unsafe-0002",
      args: { family: "https://example.com" },
    }),
    actor(),
  );
  assert.equal(url.status, "error");
  assert.equal(url.errorCode, "ARBITRARY_URL");
});

test("flag off blocks execution", async () => {
  const runtime = await seededRuntime({ flagEnabled: false });
  const result = await runtime.executor.execute(command(), actor());
  assert.equal(result.status, "unavailable");
  assert.equal(result.errorCode, "FLAG_OFF");
});

test("cancel drops later work and planner uses only registered tools", async () => {
  const runtime = await seededRuntime();
  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({
    actor: actor(),
    sessionId: session.sessionId,
    goal: "discover tools",
  });
  const canceled = await runtime.runs.cancel({ actor: actor(), runId: run.runId });
  assert.equal(canceled.status, "canceled");
  const late = await runtime.executor.execute(
    command({
      commandId: "cmd-late-0001",
      idempotencyKey: "idem-late-0001",
    }),
    actor(),
    { run: canceled },
  );
  assert.equal(late.errorCode, "RUN_CANCELED");

  const live = await runtime.runs.create({
    actor: actor(),
    sessionId: session.sessionId,
    goal: "discover tools",
  });
  const turn = await runtime.planner.executeTurn({
    actor: actor(),
    run: live,
    userText: "what can you do?",
  });
  assert.equal(turn.status, "completed");
  assert.ok(turn.receipts.some((row) => row.capabilityId === "tool.discover" && row.status === "success"));
});

test("zero-price discovery still writes a reservation receipt", async () => {
  const runtime = await seededRuntime();
  const result = await runtime.executor.execute(command(), actor());
  assert.equal(result.status, "success");
  assert.equal(result.cost.estimatedCredits, 0);
  assert.equal(result.cost.chargedCredits, 0);
  const reservation = await runtime.store.getReservation("user-a:cmd-core-0001");
  assert.equal(reservation.status, "settled");
});

test("lease constant stays bounded", () => {
  assert.ok(JARVIS_CORE_LIMITS.jobLeaseMs >= 1000);
});
