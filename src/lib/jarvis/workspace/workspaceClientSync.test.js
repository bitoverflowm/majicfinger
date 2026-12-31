import test from "node:test";
import assert from "node:assert/strict";
import { applyPersistedWorkspaceMutationState } from "@/components/dashboardComposer/persistedWorkspaceMutation";
import {
  applyBrowserIntent,
  registerWorkspaceClientHost,
  resetWorkspaceClientHosts,
} from "../ui/applyBrowserIntent.js";
import { noteLiveClient, putClientContext } from "../ui/clientContextStore.js";
import { deliverClientIntent, listPendingClientIntents, acknowledgeClientIntent } from "../ui/clientIntentBus.js";
import { createMemoryWorkspaceStore } from "./store.js";
import { fixtureActor, latestRevision, run } from "./testHelpers.js";
import { executeDataCapability } from "../data/execute.js";

function memoryDatasetStore() {
  const rowsById = new Map();
  const records = new Map();
  return {
    async put(record) {
      const saved = { ...record, revision: 1, rowCount: record.rows.length };
      records.set(saved.datasetId, saved);
      rowsById.set(saved.datasetId, record.rows);
      return saved;
    },
    async requireOwned(actor, datasetId) {
      const record = records.get(datasetId);
      if (!record) return { ok: false };
      if (String(record.userId) !== String(actor?.userId)) return { ok: false };
      return { ok: true, record };
    },
    async readRows(datasetId) {
      return rowsById.get(datasetId) || [];
    },
  };
}

test("workspace mutation merges blocks without dropping unrelated blocks", () => {
  const state = {
    pageId: "welcome:welcome",
    revision: 4,
    dirty: true,
    cleanBefore: false,
    blocksByPage: {
      "welcome:welcome": [
        { id: "sheet-a", type: "sheet", title: "Local", records: [{ x: 1 }] },
        { id: "text-1", type: "text", body: "notes" },
      ],
    },
  };
  const applied = applyPersistedWorkspaceMutationState(
    state,
    {
      tabPatches: [
        {
          tabId: "welcome",
          upsertBlocks: [{ id: "sheet-b", type: "sheet", title: "Ranked", records: [{ rank: 1 }], datasetId: "ds-1" }],
        },
      ],
    },
    5,
  );
  assert.equal(applied.ok, true);
  const list = applied.state.blocksByPage["welcome:welcome"];
  assert.equal(list.length, 3);
  assert.equal(list.find((block) => block.id === "text-1")?.body, "notes");
  assert.equal(list.find((block) => block.id === "sheet-b")?.records.length, 1);
  assert.equal(applied.readback.blocks[0].rowCount, 1);
});

test("workspace intent applies through the registered client host", async () => {
  resetWorkspaceClientHosts();
  let revision = 2;
  const blocksByPage = { "welcome:welcome": [] };
  registerWorkspaceClientHost({
    clientId: "cli-ws",
    read: () => ({ revision, dirty: false }),
    applyChart: () => ({ ok: true }),
    applyWorkspaceMutation: ({ mutation, expectedRevision }) => {
      const applied = applyPersistedWorkspaceMutationState(
        { pageId: "welcome:welcome", revision, dirty: false, cleanBefore: true, blocksByPage },
        mutation,
        expectedRevision,
      );
      if (!applied.ok) return applied;
      Object.assign(blocksByPage, applied.state.blocksByPage);
      revision = applied.state.revision;
      return applied;
    },
  });
  noteLiveClient({ userId: "user-ws", clientId: "cli-ws" });
  const pending = deliverClientIntent({
    userId: "user-ws",
    clientId: "cli-ws",
    kind: "workspace.mutation",
    expectedRevision: 3,
    payload: {
      tabPatches: [
        {
          tabId: "welcome",
          upsertBlocks: [{ id: "sheet-live", type: "sheet", title: "Live", records: [{ price: 2 }] }],
        },
      ],
    },
  });
  const queued = listPendingClientIntents({ userId: "user-ws", clientId: "cli-ws" });
  assert.equal(queued.length, 1);
  const applied = await applyBrowserIntent(queued[0], { clientId: "cli-ws" });
  assert.equal(applied.applied, true, applied.error);
  acknowledgeClientIntent({
    userId: "user-ws",
    clientId: "cli-ws",
    operationId: queued[0].operationId,
    applied: true,
    readback: applied.readback,
  });
  const done = await pending;
  assert.equal(done.ok, true);
  assert.equal(blocksByPage["welcome:welcome"].length, 1);
  assert.equal(done.readback.blocks[0].rowCount, 1);
  resetWorkspaceClientHosts();
});

test("rank_markets persists owned dataset ids for each venue block", async () => {
  const store = memoryDatasetStore();
  const actor = { userId: "fixture-user-1", timezone: "UTC" };
  const ranked = await executeDataCapability(
    {
      actor,
      capabilityId: "research.rank_markets",
      commandId: "rank-persist",
      args: { venue: "polymarket", windowHours: 24, limit: 2, includeQualifiedAlternative: false },
    },
    {
      store,
      fetchJson: async () => [
        { id: "1", conditionId: "0xabc", question: "Market A", volume24hr: 100, closed: false },
        { id: "2", conditionId: "0xdef", question: "Market B", volume24hr: 50, closed: false },
      ],
    },
  );
  const poly = ranked.data.exact?.[0];
  assert.ok(poly?.datasetId, ranked.explanation);
  assert.equal(poly.rowCount, 2);
  const owned = await store.requireOwned(actor, poly.datasetId);
  assert.equal(owned.ok, true);
  assert.equal((await store.readRows(poly.datasetId)).length, 2);
});

test("sheets.create reports rowCount and applies workspace mutation on the client", async () => {
  const workspace = createMemoryWorkspaceStore();
  const chartActor = fixtureActor({ clientId: "cli-rank" });
  const created = await run(workspace, "workspace.create", { name: "Rank test", projectId: "fixture-project-1" }, {
    actor: chartActor,
    projectId: "fixture-project-1",
  });
  assert.equal(created.status, "success");
  noteLiveClient({ userId: chartActor.userId, clientId: "cli-rank" });
  putClientContext({
    userId: chartActor.userId,
    clientId: "cli-rank",
    context: { clientId: "cli-rank", projectId: "fixture-project-1", tabId: "welcome" },
  });
  let revision = await latestRevision(workspace, "fixture-project-1");
  const blocksByPage = { "welcome:welcome": [] };
  registerWorkspaceClientHost({
    clientId: "cli-rank",
    read: () => ({ revision, dirty: false }),
    applyChart: () => ({ ok: true }),
    applyWorkspaceMutation: ({ mutation, expectedRevision }) => {
      const applied = applyPersistedWorkspaceMutationState(
        { pageId: "welcome:welcome", revision, dirty: false, cleanBefore: true, blocksByPage },
        mutation,
        expectedRevision,
      );
      if (!applied.ok) return applied;
      Object.assign(blocksByPage, applied.state.blocksByPage);
      revision = applied.state.revision;
      return applied;
    },
  });
  let draining = true;
  const pump = (async () => {
    while (draining) {
      const queued = listPendingClientIntents({ userId: chartActor.userId, clientId: "cli-rank" });
      for (const intent of queued) {
        const applied = await applyBrowserIntent(intent, { clientId: "cli-rank" });
        acknowledgeClientIntent({
          userId: chartActor.userId,
          clientId: "cli-rank",
          operationId: intent.operationId,
          applied: applied.applied,
          readback: applied.readback,
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  })();
  const sheet = await run(
    workspace,
    "sheets.create",
    {
      title: "Poly 24h",
      columns: [{ id: "rank", title: "Rank", type: "number" }],
      records: [{ rank: 1 }, { rank: 2 }],
    },
    { actor: chartActor, projectId: "fixture-project-1", expectedRevision: revision },
  );
  draining = false;
  await pump;
  assert.equal(sheet.status, "success", sheet.explanation);
  assert.equal(sheet.data.rowCount, 2);
  assert.equal(sheet.data.clientApplied, true);
  assert.equal(blocksByPage["welcome:welcome"].length, 1);
  resetWorkspaceClientHosts();
});