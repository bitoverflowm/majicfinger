import test from "node:test";
import assert from "node:assert/strict";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { createJarvisRuntime } from "./runtime.js";
import { createMemoryStore } from "./stores/memory.js";
import { buildActorContext } from "./actor.js";
import { createFixtureProvider } from "./provider.js";

function actor() {
  return buildActorContext({
    userId: "user-recovery",
    authKind: "preview_fixture",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    locale: "en-US",
    timezone: "Asia/Kathmandu",
    authorizedProjectIds: [],
  });
}

test("needs_clarification is not charged and does not end collaborative research", async () => {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({
    store,
    flagEnabled: true,
    provider: createFixtureProvider({
      script: [
        {
          text: "",
          toolCalls: [
            {
              id: "call-empty-search",
              name: "research_search_markets",
              capabilityId: "research.search_markets",
              args: {},
            },
          ],
        },
        {
          text: "",
          toolCalls: [
            {
              id: "call-empty-search-again",
              name: "research_search_markets",
              capabilityId: "research.search_markets",
              args: {},
            },
          ],
        },
        { text: "Keyword search was the wrong operation for a ranking.", toolCalls: [] },
      ],
    }),
  });
  await store.putAccount("user-recovery", {
    userId: "user-recovery",
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const { session } = await runtime.sessions.create({ actor: actor() });
  const run = await runtime.runs.create({
    actor: actor(),
    sessionId: session.sessionId,
    goal: "rank markets",
  });
  const turn = await runtime.planner.executeTurn({
    actor: actor(),
    run,
    userText: "Show the highest volume markets.",
  });
  assert.equal(turn.status, "completed");
  assert.match(turn.text, /wrong operation/);
  const clarifications = turn.receipts.filter((row) => row.status === "needs_clarification");
  assert.equal(clarifications.length, 1);
  assert.equal(clarifications[0].cost.chargedCredits, 0);
  assert.ok(turn.receipts.some((row) => row.errorCode === "DUPLICATE_FAILED_CALL"));
  const duplicate = turn.receipts.find((row) => row.errorCode === "DUPLICATE_FAILED_CALL");
  assert.equal(duplicate.cost.chargedCredits, 0);
});

test("invalid schema arguments are rejected before a reservation", async () => {
  const store = createMemoryStore();
  const runtime = createJarvisRuntime({ store, flagEnabled: true });
  await store.putAccount("user-recovery", {
    userId: "user-recovery",
    balance: 40,
    reserved: 0,
    unlimited: false,
    lifetimeSpent: 0,
  });
  const result = await runtime.executor.execute(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: "cmd-invalid-args",
      idempotencyKey: "idem-invalid-args",
      capabilityId: "research.rank_markets",
      args: { windowHours: 6, unexpected: true },
    },
    actor(),
  );
  assert.equal(result.status, "error");
  assert.equal(result.errorCode, "SCHEMA_INVALID");
  const reservation = await store.getReservation("user-recovery:cmd-invalid-args");
  assert.equal(reservation, null);
});
