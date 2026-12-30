import test, { after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createJarvisRuntime } from "./runtime.js";
import { createMemoryStore } from "./stores/memory.js";
import { buildActorContext } from "./actor.js";
import { createStrictMockProvider } from "./strictMockProvider.js";
import { parseToolArguments, toOpenAiTools } from "./openaiAdapter.js";
import { createLiveRegistry } from "./registry.js";
import { quoteCapabilityCredits } from "./priceSchedule.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { createDatasetStore, resetSharedDatasetStore } from "../data/datasetStore.js";
import dbConnect from "@/lib/dbConnect";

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

async function seededRuntime({ provider, balance = 40 } = {}) {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: true,
    provider:
      provider ||
      createStrictMockProvider({
        script: [{ text: "Ready.", toolCalls: [] }],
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
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  runtime.registry.register(
    {
      id: "data.read_preview",
      family: "data",
      description: "Preview fixture rows from an owned dataset.",
      examples: ["Preview this dataset"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: { datasetId: { type: "string", maxLength: 80 } },
        required: ["datasetId"],
      },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["data.read"],
      availability: "jarvis_wired",
      usageCategory: "sample",
      sideEffect: "read",
      idempotent: true,
      retrySafe: true,
      requiresConfirmation: false,
      executor: "test#data.read_preview",
      sourceFiles: ["src/lib/jarvis/core/p0.test.js"],
      tests: ["src/lib/jarvis/core/p0.test.js"],
    },
    async ({ args }) => ({
      status: "success",
      explanation: "Previewed fixture dataset.",
      data: {
        datasetId: args.datasetId,
        preview: [{ market: "bills", price: 0.61, volume: 1200 }],
        meanPrice: 0.61,
      },
      counts: { rows: 1, returned: 1 },
    }),
  );
  runtime.registry.register(
    {
      id: "charts.update_text",
      family: "charts",
      description: "Update chart title text.",
      examples: ["Make this chart title 24px"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          projectId: { type: "string" },
          chartId: { type: "string" },
          role: { type: "string" },
          text: { type: "string" },
        },
      },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["workspace.write"],
      availability: "jarvis_wired",
      usageCategory: "compose",
      sideEffect: "workspace",
      idempotent: false,
      retrySafe: false,
      requiresConfirmation: false,
      executor: "test#charts.update_text",
      sourceFiles: ["src/lib/jarvis/core/p0.test.js"],
      tests: ["src/lib/jarvis/core/p0.test.js"],
    },
    async ({ args }) => ({
      status: "success",
      explanation: "Updated chart title.",
      data: { chartId: args.chartId, title: args.text },
      revision: 2,
    }),
  );
  runtime.registry.register(
    {
      id: "publish.publish",
      family: "publish",
      description: "Publish a project after confirmation.",
      examples: ["Publish this dashboard"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: { projectId: { type: "string" } },
      },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["workspace.write"],
      availability: "jarvis_wired",
      usageCategory: "publish",
      sideEffect: "public",
      idempotent: false,
      retrySafe: false,
      requiresConfirmation: true,
      executor: "test#publish.publish",
      sourceFiles: ["src/lib/jarvis/core/p0.test.js"],
      tests: ["src/lib/jarvis/core/p0.test.js"],
    },
    async ({ args }) => ({
      status: "success",
      explanation: "Published fixture project.",
      data: { projectId: args.projectId, published: true },
    }),
  );
  return runtime;
}

test("live registry advertises strict provider schemas, not OPEN_ARGS", () => {
  const registry = createLiveRegistry();
  const tools = registry.modelTools();
  assert.ok(tools.length > 10);
  for (const tool of tools) {
    assert.equal(tool.parameters.additionalProperties, false, tool.capabilityId);
    assert.notEqual(tool.description.startsWith("Execute "), true, tool.capabilityId);
  }
  const openaiTools = toOpenAiTools(tools);
  for (const tool of openaiTools) {
    assert.equal(tool.function.strict, true);
    assert.equal(tool.function.parameters.additionalProperties, false);
    assert.deepEqual(tool.function.parameters.required, Object.keys(tool.function.parameters.properties));
  }
});

test("malformed tool arguments are rejected instead of becoming {}", () => {
  assert.equal(parseToolArguments("{").ok, false);
  assert.equal(parseToolArguments("[]").ok, false);
  assert.deepEqual(parseToolArguments("{\"family\":\"charts\"}").args, { family: "charts" });
});

test("planner keeps assistant tool_calls and linked results across a research conversation", async () => {
  const provider = createStrictMockProvider({
    handler: async ({ messages, index }) => {
      if (index === 0) {
        return {
          text: "I'll inspect the dataset first.",
          toolCalls: [
            {
              id: "call-preview",
              name: "data_read_preview",
              capabilityId: "data.read_preview",
              args: { datasetId: "ds_fixture_1" },
            },
          ],
        };
      }
      if (index === 1) {
        const tool = messages.find((row) => row.role === "tool" && row.tool_call_id === "call-preview");
        assert.ok(tool, "second completion must include the preview tool result");
        const payload = JSON.parse(tool.content);
        assert.equal(payload.data.meanPrice, 0.61);
        return {
          text: "Mean price is 0.61 from the executed preview. I can restyle the chart next.",
          toolCalls: [],
        };
      }
      if (index === 2) {
        assert.equal(messages.filter((row) => row.role === "user").length >= 2, true);
        return {
          text: "Updating the title.",
          toolCalls: [
            {
              id: "call-title",
              name: "charts_update_text",
              capabilityId: "charts.update_text",
              args: { projectId: "project-a", chartId: "chart-1", role: "title", text: "Bills 24px" },
            },
          ],
        };
      }
      return { text: "Title is now Bills 24px.", toolCalls: [] };
    },
  });
  const runtime = await seededRuntime({ provider });
  const created = await runtime.sessions.create({ actor: actor() });
  const firstRun = await runtime.runs.create({
    actor: actor(),
    sessionId: created.session.sessionId,
    conversationId: created.conversation.conversationId,
    goal: "Analyze this dataset",
  });
  const first = await runtime.planner.executeTurn({
    actor: actor(),
    run: firstRun,
    userText: "Analyze this dataset",
    conversationId: created.conversation.conversationId,
  });
  assert.equal(first.status, "completed");
  assert.match(first.text, /0\.61/);
  assert.ok(first.receipts.some((row) => row.capabilityId === "data.read_preview" && row.data.meanPrice === 0.61));

  const secondRun = await runtime.runs.create({
    actor: actor(),
    sessionId: created.session.sessionId,
    conversationId: created.conversation.conversationId,
    goal: "Make this chart title 24px",
  });
  const second = await runtime.planner.executeTurn({
    actor: actor(),
    run: secondRun,
    userText: "Make this chart title 24px",
    conversationId: created.conversation.conversationId,
  });
  assert.equal(second.status, "completed");
  const restored = await runtime.sessions.restore({
    actor: actor(),
    conversationId: created.conversation.conversationId,
  });
  assert.equal(restored.conversation.conversationId, created.conversation.conversationId);
  assert.ok(restored.messages.length >= 4);
  assert.equal(restored.workingContext.datasets[0].datasetId, "ds_fixture_1");
  await assert.rejects(
    () => runtime.sessions.getConversation({ actor: actor({ userId: "user-b" }), conversationId: created.conversation.conversationId }),
    (err) => err.code === "TENANT_DENIED",
  );
});

test("direct mode still stops for confirmation and does not execute denied actions", async () => {
  const provider = createStrictMockProvider({
    script: [
      {
        text: "Publishing needs approval.",
        toolCalls: [
          {
            id: "call-publish",
            name: "publish_publish",
            capabilityId: "publish.publish",
            args: { projectId: "project-a" },
          },
        ],
      },
    ],
  });
  const runtime = await seededRuntime({ provider });
  const created = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({
    actor: actor(),
    sessionId: created.session.sessionId,
    conversationId: created.conversation.conversationId,
    goal: "Just do it, don't ask me questions. Publish this dashboard.",
  });
  const turn = await runtime.planner.executeTurn({
    actor: actor(),
    run,
    userText: "Just do it, don't ask me questions. Publish this dashboard.",
    conversationId: created.conversation.conversationId,
  });
  assert.equal(turn.status, "needs_confirmation");
  const token = turn.receipts.find((row) => row.status === "needs_confirmation").data.confirmationToken;
  await assert.rejects(
    () => runtime.confirmations.resolve({ token, actorUserId: "user-b", approve: true }),
    (err) => err.code === "CONFIRMATION_NOT_FOUND",
  );
  const denied = await runtime.confirmations.resolve({ token, actorUserId: "user-a", approve: false });
  assert.equal(denied.status, "denied");
  const replay = await runtime.executor.execute(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-publish-deny",
      idempotencyKey: "idem-publish-deny",
      capabilityId: "publish.publish",
      args: { projectId: "project-a" },
      confirmationToken: token,
    },
    actor(),
  );
  assert.equal(replay.status, "needs_confirmation");
});

test("malformed planner args produce a linked tool error and do not execute", async () => {
  let executed = 0;
  const provider = createStrictMockProvider({
    script: [
      {
        text: "",
        toolCalls: [
          {
            id: "call-bad",
            name: "data_read_preview",
            capabilityId: "data.read_preview",
            args: null,
            parseError: "Tool arguments were not valid JSON.",
            rawArguments: "{",
          },
        ],
      },
      { text: "I could not read that dataset because the arguments were invalid.", toolCalls: [] },
    ],
  });
  const runtime = await seededRuntime({ provider });
  runtime.registry.register(
    {
      id: "data.read_schema",
      family: "data",
      description: "unused",
      inputSchema: { type: "object", additionalProperties: false, properties: {} },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["data.read"],
      availability: "jarvis_wired",
      usageCategory: "sample",
      sideEffect: "read",
      idempotent: true,
      retrySafe: true,
      requiresConfirmation: false,
      executor: "test#noop",
      sourceFiles: ["src/lib/jarvis/core/p0.test.js"],
      tests: ["src/lib/jarvis/core/p0.test.js"],
    },
    async () => {
      executed += 1;
      return { status: "success", explanation: "should not run" };
    },
  );
  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({ actor: actor(), sessionId: session.sessionId, goal: "preview" });
  const turn = await runtime.planner.executeTurn({ actor: actor(), run, userText: "preview" });
  assert.equal(turn.status, "completed");
  assert.equal(executed, 0);
  assert.equal(turn.receipts[0].errorCode, "MALFORMED_ARGS");
});

test("model reservation denial prevents the provider call", async () => {
  let calls = 0;
  const provider = createStrictMockProvider({
    handler: async () => {
      calls += 1;
      return { text: "should not run", toolCalls: [] };
    },
  });
  const runtime = await seededRuntime({ provider, balance: 0 });
  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({ actor: actor(), sessionId: session.sessionId, goal: "hello" });
  const turn = await runtime.planner.executeTurn({ actor: actor(), run, userText: "hello" });
  assert.equal(turn.status, "budget_exhausted");
  assert.equal(calls, 0);
});

test("provider failure with usage still settles the reserved model call", async () => {
  const provider = createStrictMockProvider({
    script: [
      {
        throw: { message: "upstream failed", code: "MODEL_UNAVAILABLE" },
        usage: { inputTokens: 20, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0 },
      },
    ],
  });
  const runtime = await seededRuntime({ provider, balance: 10 });
  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({ actor: actor(), sessionId: session.sessionId, goal: "hello" });
  const turn = await runtime.planner.executeTurn({ actor: actor(), run, userText: "hello" });
  assert.equal(turn.status, "failed");
  const reservation = await runtime.store.getReservation(`user-a:${run.runId}:model:0`);
  assert.equal(reservation.status, "settled");
});

test("parallel reserve, settle, and MCP spend cannot overdraw or double-refund", async () => {
  const runtime = await seededRuntime({ balance: 5 });
  const first = runtime.credits.reserve({
    actor: actor(),
    operationId: "op-parallel-a",
    idempotencyKey: "idem-parallel-a",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  const second = runtime.credits.reserve({
    actor: actor(),
    operationId: "op-parallel-b",
    idempotencyKey: "idem-parallel-b",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  const results = await Promise.all([first, second]);
  const accepted = results.filter((row) => row.ok && !row.replay);
  const rejected = results.filter((row) => !row.ok);
  assert.equal(accepted.length, 1);
  assert.equal(rejected.length, 1);
  const account = await runtime.store.getAccount("user-a");
  assert.ok(account.balance >= 0);

  const op = accepted[0].reservation.operationId;
  const settled = await Promise.all([
    runtime.credits.settle({ actor: actor(), operationId: op, actualCredits: 3 }),
    runtime.credits.settle({ actor: actor(), operationId: op, actualCredits: 3 }),
  ]);
  assert.equal(settled.filter((row) => row.replay).length, 1);
  const after = await runtime.store.getAccount("user-a");
  assert.equal(after.lifetimeSpent, 3);

  await runtime.store.putAccount("user-a", {
    userId: "user-a",
    balance: 4,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const jarvisHold = runtime.credits.reserve({
    actor: actor(),
    operationId: "op-mcp-race",
    idempotencyKey: "idem-mcp-race",
    capability: { id: "workspace.read", usageCategory: "compose" },
    estimatedCredits: 4,
  });
  const memorySpend = runtime.store.updateAccount("user-a", (current) => {
    if (current.balance < 4) {
      const err = new Error("exhausted");
      err.code = "CREDITS_EXHAUSTED";
      throw err;
    }
    return { ...current, balance: current.balance - 4 };
  });
  const raced = await Promise.allSettled([jarvisHold, memorySpend]);
  const latest = await runtime.store.getAccount("user-a");
  assert.ok(latest.balance >= 0);
  assert.equal(raced.filter((row) => row.status === "fulfilled").length >= 1, true);
});

test("duplicate run execution does not repeat a completed turn", async () => {
  let calls = 0;
  const provider = createStrictMockProvider({
    handler: async () => {
      calls += 1;
      return { text: "Once.", toolCalls: [] };
    },
  });
  const runtime = await seededRuntime({ provider });
  const { session, conversation } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({
    actor: actor(),
    sessionId: session.sessionId,
    conversationId: conversation.conversationId,
    goal: "hello",
    userText: "hello",
  });
  const worker = runtime.makeWorker("worker-p0");
  const first = await worker.tick();
  assert.equal(first.claimed, true);
  const replay = await runtime.planner.executeTurn({
    actor: actor(),
    run: await runtime.store.getRun(run.runId),
    userText: "hello",
    conversationId: conversation.conversationId,
    skipUserAppend: true,
  });
  assert.equal(replay.replay, true);
  assert.equal(calls, 1);
});

test("cancel before provider drops the turn and cancel during a tool reports committed work honestly", async () => {
  const provider = createStrictMockProvider({
    handler: async ({ signal }) => {
      if (signal?.aborted) {
        const err = new Error("aborted");
        err.code = "ABORTED";
        throw err;
      }
      return {
        text: "Working",
        toolCalls: [
          {
            id: "call-preview-cancel",
            name: "data_read_preview",
            capabilityId: "data.read_preview",
            args: { datasetId: "ds_fixture_1" },
          },
        ],
      };
    },
  });
  const runtime = await seededRuntime({ provider });
  const { session } = await runtime.sessions.create({ actor: actor() });
  const queued = await runtime.runs.create({ actor: actor(), sessionId: session.sessionId, goal: "preview" });
  await runtime.runs.cancel({ actor: actor(), runId: queued.runId });
  const canceled = await runtime.planner.executeTurn({
    actor: actor(),
    run: await runtime.runs.get({ actor: actor(), runId: queued.runId }),
    userText: "preview",
  });
  assert.equal(canceled.status, "canceled");

  const live = await runtime.runs.create({ actor: actor(), sessionId: session.sessionId, goal: "preview" });
  const controller = new AbortController();
  const pending = runtime.planner.executeTurn({
    actor: actor(),
    run: live,
    userText: "preview",
    signal: controller.signal,
  });
  controller.abort();
  await runtime.runs.cancel({ actor: actor(), runId: live.runId });
  const during = await pending;
  assert.equal(["canceled", "completed"].includes(during.status), true);
});

test("zero-price discovery remains zero", () => {
  assert.equal(quoteCapabilityCredits({ id: "tool.discover", usageCategory: "orient" }), 0);
  assert.equal(quoteCapabilityCredits({ id: "catalog.list", usageCategory: "orient" }), 0);
});

test("dataset put refuses to overwrite another actor and checks revision before blob write", async () => {
  await dbConnect();
  resetSharedDatasetStore();
  const store = createDatasetStore();
  const owned = await store.put({
    userId: "user-a",
    catalogId: "fixture",
    revision: 1,
    rows: [{ id: 1, price: 0.4 }],
  });
  await assert.rejects(
    () =>
      store.put({
        datasetId: owned.datasetId,
        userId: "user-b",
        catalogId: "fixture",
        revision: 2,
        rows: [{ id: 2, price: 0.9 }],
      }),
    (err) => err.code === "DATASET_DENIED",
  );
  const still = await store.requireOwned({ userId: "user-a" }, owned.datasetId);
  assert.equal(still.ok, true);
  const rows = await store.readRows(owned.datasetId);
  assert.equal(rows[0].price, 0.4);
  await assert.rejects(
    () =>
      store.put({
        datasetId: owned.datasetId,
        userId: "user-a",
        expectedRevision: 99,
        revision: 2,
        rows: [{ id: 3, price: 0.1 }],
      }),
    (err) => err.code === "REVISION_CONFLICT",
  );
});

after(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});
