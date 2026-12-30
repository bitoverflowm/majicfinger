import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import User from "@/models/Users";
import { setLoginSession } from "@/lib/auth";
import turnsHandler from "@/pages/api/jarvis/ui/turns";
import confirmHandler from "@/pages/api/jarvis/ui/confirm";
import cancelHandler from "@/pages/api/jarvis/ui/cancel";
import eventsHandler from "@/pages/api/jarvis/ui/events";
import sessionHandler from "@/pages/api/jarvis/ui/session";
import { resetUiRuntimeForTests, getUiRuntimeForTests } from "./serverPlanner.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { buildActorContext } from "../core/actor.js";

process.env.JARVIS_UI_PREVIEW = "1";
process.env.JARVIS_CORE_STORE = "memory";
process.env.JARVIS_FIXTURE_MODE = "1";
process.env.JARVIS_LLM_DISABLED = "1";
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || "jarvis-p0-test-secret-jarvis-p0-test-secret";

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    writeHead(code, headers) {
      this.statusCode = code;
      this.headers = { ...this.headers, ...headers };
    },
    write() {},
    end(payload) {
      if (payload) this.body = payload;
    },
  };
}

async function cookieFor(user) {
  const headers = {};
  const res = {
    setHeader(key, value) {
      headers[key] = value;
    },
  };
  await setLoginSession(res, { userId: String(user._id) });
  const raw = String(headers["Set-Cookie"] || "");
  return raw.split(";")[0];
}

async function invoke(handler, { method = "POST", body = {}, query = {}, cookie } = {}) {
  const req = {
    method,
    body,
    query,
    headers: cookie ? { cookie } : {},
  };
  const res = mockRes();
  await handler(req, res);
  return res;
}

let userA;
let userB;
let cookieA;
let cookieB;

before(async () => {
  resetUiRuntimeForTests();
  await dbConnect();
  userA = await User.findOneAndUpdate(
    { email: "jarvis-p0-a@example.invalid" },
    {
      $set: {
        name: "Jarvis P0 A",
        email: "jarvis-p0-a@example.invalid",
        subscriptionTier: "lite",
        subscriptionStatus: "active",
      },
    },
    { upsert: true, new: true },
  );
  userB = await User.findOneAndUpdate(
    { email: "jarvis-p0-b@example.invalid" },
    {
      $set: {
        name: "Jarvis P0 B",
        email: "jarvis-p0-b@example.invalid",
        subscriptionTier: "lite",
        subscriptionStatus: "active",
      },
    },
    { upsert: true, new: true },
  );
  cookieA = await cookieFor(userA);
  cookieB = await cookieFor(userB);
});

after(async () => {
  resetUiRuntimeForTests();
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("signed-out HTTP routes reject Jarvis turns, events, and confirmations", async () => {
  const turn = await invoke(turnsHandler, { body: { text: "hello" } });
  assert.equal(turn.statusCode, 401);
  const events = await invoke(eventsHandler, { method: "GET", query: { runId: "run_missing" } });
  assert.equal(events.statusCode, 401);
  const confirm = await invoke(confirmHandler, { body: { runId: "run_missing", confirmationId: "cfm_missing", decision: "approved" } });
  assert.equal(confirm.statusCode, 401);
});

test("two signed-in accounts cannot read or confirm each other's runs", async () => {
  const first = await invoke(turnsHandler, {
    cookie: cookieA,
    body: { text: "What can you do?", conversationId: null, clientId: "client-a", idempotencyKey: "idem-http-a-1" },
  });
  assert.equal(first.statusCode, 200, JSON.stringify(first.body));
  assert.ok(first.body.runId);
  assert.ok(first.body.conversationId);
  const runId = first.body.runId;
  const conversationId = first.body.conversationId;

  const resume = await invoke(turnsHandler, {
    cookie: cookieA,
    body: {
      text: "Continue from the same conversation",
      conversationId,
      clientId: "client-a",
      idempotencyKey: "idem-http-a-2",
    },
  });
  assert.equal(resume.statusCode, 200, JSON.stringify(resume.body));
  assert.equal(resume.body.conversationId, conversationId);

  const foreignTurn = await invoke(turnsHandler, {
    cookie: cookieB,
    body: { text: "steal", conversationId, clientId: "client-b", idempotencyKey: "idem-http-b-1" },
  });
  assert.equal([403, 404].includes(foreignTurn.statusCode), true, JSON.stringify(foreignTurn.body));

  const foreignEvents = await invoke(eventsHandler, {
    method: "GET",
    cookie: cookieB,
    query: { runId },
  });
  assert.equal(foreignEvents.statusCode, 403);

  const foreignCancel = await invoke(cancelHandler, {
    cookie: cookieB,
    body: { runId },
  });
  assert.equal([403, 404].includes(foreignCancel.statusCode) || foreignCancel.body?.ok !== true, true);

  const sessionB = await invoke(sessionHandler, { method: "GET", cookie: cookieB, query: { conversationId } });
  assert.equal([200, 403, 404].includes(sessionB.statusCode), true, JSON.stringify(sessionB.body));
  assert.notEqual(sessionB.body?.conversation?.conversationId, conversationId);

  const runtime = await getUiRuntimeForTests();
  const actorA = buildActorContext({
    userId: String(userA._id),
    authKind: "session",
    isOwner: false,
    hasMembership: true,
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    locale: "en-US",
    timezone: "UTC",
    authorizedProjectIds: ["project-a"],
  });
  runtime.registry.register(
    {
      id: "blocks.delete",
      family: "blocks",
      description: "Delete a block after confirmation.",
      examples: ["Delete this block"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: { projectId: { type: "string" }, blockId: { type: "string" } },
      },
      outputSchema: { type: "object", additionalProperties: true },
      scopes: ["workspace.write"],
      availability: "jarvis_wired",
      usageCategory: "compose",
      sideEffect: "destructive",
      idempotent: false,
      retrySafe: false,
      requiresConfirmation: true,
      executor: "test#blocks.delete",
      sourceFiles: ["src/lib/jarvis/ui/http-auth.test.js"],
      tests: ["src/lib/jarvis/ui/http-auth.test.js"],
    },
    async ({ args }) => ({
      status: "success",
      explanation: "Deleted fixture block.",
      data: { blockId: args.blockId, deleted: true },
    }),
  );

  const pending = await runtime.executor.execute(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-http-delete-1",
      idempotencyKey: "idem-http-delete-1",
      capabilityId: "blocks.delete",
      args: { projectId: "project-a", blockId: "block-1" },
    },
    { ...actorA, runId },
  );
  assert.equal(pending.status, "needs_confirmation");
  const confirmationId = pending.data.confirmationId;

  const stolen = await invoke(confirmHandler, {
    cookie: cookieB,
    body: { runId, confirmationId, decision: "approved" },
  });
  assert.equal([403, 404].includes(stolen.statusCode), true, JSON.stringify(stolen.body));

  const missingId = await invoke(confirmHandler, {
    cookie: cookieA,
    body: { runId, decision: "approved" },
  });
  assert.equal(missingId.body.ok, false);
  assert.equal(missingId.body.reason, "confirmation_required");

  const denied = await invoke(confirmHandler, {
    cookie: cookieA,
    body: { runId, confirmationId, decision: "denied" },
  });
  assert.equal(denied.statusCode, 200, JSON.stringify(denied.body));
  const replay = await invoke(confirmHandler, {
    cookie: cookieA,
    body: { runId, confirmationId, decision: "approved" },
  });
  assert.equal(replay.body.ok, false);
});
