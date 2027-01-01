import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createMongoWorkspaceStore } from "./mongoStore.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { latestRevision, run } from "./testHelpers.js";
import {
  applyBrowserIntent,
  registerWorkspaceClientHost,
  resetWorkspaceClientHosts,
} from "../ui/applyBrowserIntent.js";
import { noteLiveClient, putClientContext } from "../ui/clientContextStore.js";
import { acknowledgeClientIntent, listPendingClientIntents } from "../ui/clientIntentBus.js";
import { applyPersistedWorkspaceMutationState } from "@/components/dashboardComposer/persistedWorkspaceMutation";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function matches(doc, filter) {
  if (!doc) return false;
  if (filter._id && String(doc._id) !== String(filter._id)) return false;
  if (filter.user_id && doc.user_id !== filter.user_id) return false;
  if (filter.project_id && doc.project_id !== filter.project_id) return false;
  if (filter.export_id && doc.export_id !== filter.export_id) return false;
  if (filter.key && doc.key !== filter.key) return false;
  if (Array.isArray(filter.$or) && !filter.$or.some((part) => matches(doc, { ...filter, $or: undefined, ...part }))) return false;
  if (filter.document_revision && typeof filter.document_revision === "object") {
    if (filter.document_revision.$exists === false) return doc.document_revision == null;
    return true;
  }
  if (filter.document_revision != null && doc.document_revision !== filter.document_revision) return false;
  return true;
}

function createFakeModel(rows = []) {
  const docs = rows;
  function query(result) {
    const api = {
      lean: async () => clone(result),
      select: () => api,
      sort: () => api,
      then: (resolve, reject) => Promise.resolve(clone(result)).then(resolve, reject),
    };
    return api;
  }
  return {
    docs,
    findOne(filter) {
      return query(docs.find((doc) => matches(doc, filter)) || null);
    },
    find(filter) {
      return query(docs.filter((doc) => matches(doc, filter || {})));
    },
    async create(input) {
      const doc = { ...clone(input), _id: input._id || new mongoose.Types.ObjectId() };
      docs.push(doc);
      return { ...clone(doc), toObject: () => clone(doc) };
    },
    async findOneAndUpdate(filter, update, options = {}) {
      let doc = docs.find((item) => matches(item, filter));
      if (!doc && options.upsert) {
        doc = { _id: new mongoose.Types.ObjectId(), ...(filter.project_id ? { project_id: filter.project_id } : {}), ...(filter.user_id ? { user_id: filter.user_id } : {}), ...(filter.key ? { key: filter.key } : {}), ...(filter.export_id ? { export_id: filter.export_id } : {}) };
        docs.push(doc);
      }
      if (!doc) return null;
      Object.assign(doc, clone(update.$set || {}));
      const copy = clone(doc);
      return options.new === false ? copy : { ...copy, toObject: () => clone(copy) };
    },
    async updateOne(filter, update) {
      const doc = docs.find((item) => matches(item, filter));
      if (!doc) return { matchedCount: 0 };
      Object.assign(doc, clone(update.$set || {}));
      return { matchedCount: 1 };
    },
  };
}

function fakeStore() {
  const Dashboard = createFakeModel();
  const Publication = createFakeModel();
  const CommandState = createFakeModel();
  const Idempotency = createFakeModel();
  const ExportRecord = createFakeModel();
  const store = createMongoWorkspaceStore({
    connect: async () => {},
    Dashboard,
    Publication,
    CommandState,
    Idempotency,
    ExportRecord,
  });
  return { store, Dashboard };
}

test("mongo store compare-and-swap rejects a stale revision and keeps the newer document", async () => {
  const { store, Dashboard } = fakeStore();
  const projectId = String(new mongoose.Types.ObjectId());
  const client = startClient(projectId);
  const { sheetId } = await seedWorkspaceFor(store, projectId);
  const before = await store.get(projectId);
  const first = await run(
    store,
    "sheets.mutate",
    { sheetId, title: "Durable rename" },
    { projectId, expectedRevision: before.revision, actor: actorFor(projectId) },
  );
  assert.equal(first.status, "success", first.explanation);
  const conflict = await run(
    store,
    "sheets.mutate",
    { sheetId, title: "Stale mongo write" },
    { projectId, expectedRevision: before.revision, actor: actorFor(projectId) },
  );
  assert.equal(conflict.status, "error");
  assert.equal(conflict.errorCode, "REVISION_CONFLICT");
  const saved = Dashboard.docs.find((doc) => String(doc._id) === projectId);
  assert.equal(saved.document_revision, first.revision);
  const sheet = Object.values(saved.blocks).flat().find((block) => block.id === sheetId);
  assert.equal(sheet.title, "Durable rename");
  await client.stop();
});

test("mongo undo restores the previous persisted document", async () => {
  const { store } = fakeStore();
  const projectId = String(new mongoose.Types.ObjectId());
  const client = startClient(projectId);
  const { sheetId } = await seedWorkspaceFor(store, projectId);
  const original = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === sheetId).title;
  const renamed = await run(
    store,
    "sheets.mutate",
    { sheetId, title: "Temporary mongo title" },
    { projectId, expectedRevision: await latestRevision(store, projectId), actor: actorFor(projectId) },
  );
  assert.equal(renamed.status, "success", renamed.explanation);
  const undone = await run(
    store,
    "workspace.undo",
    {},
    { projectId, expectedRevision: await latestRevision(store, projectId), actor: actorFor(projectId) },
  );
  assert.equal(undone.status, "success", undone.explanation);
  const sheet = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === sheetId);
  assert.equal(sheet.title, original);
  await client.stop();
});

test("legacy mongo documents without document_revision accept the first compare-and-swap", async () => {
  const { store, Dashboard } = fakeStore();
  const projectId = String(new mongoose.Types.ObjectId());
  const client = startClient(projectId);
  await seedWorkspaceFor(store, projectId);
  const saved = Dashboard.docs.find((doc) => String(doc._id) === projectId);
  delete saved.document_revision;
  const loaded = await store.get(projectId);
  assert.equal(loaded.revision, 1);
  const renamed = await run(
    store,
    "workspace.rename",
    { name: "Legacy kept" },
    { projectId, expectedRevision: 1, actor: actorFor(projectId) },
  );
  assert.equal(renamed.status, "success", renamed.explanation);
  assert.equal(saved.document_revision, 2);
  assert.equal(saved.name, "Legacy kept");
  await client.stop();
});

function actorFor(projectId) {
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    userId: "fixture-user-1",
    authKind: "preview_fixture",
    sessionId: "fixture-session-1",
    runId: "fixture-run-1",
    clientId: "fixture-client-1",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["workspace.read", "workspace.write"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: [projectId],
  };
}

function startClient(projectId) {
  const actor = actorFor(projectId);
  noteLiveClient({ userId: actor.userId, clientId: actor.clientId });
  putClientContext({
    userId: actor.userId,
    clientId: actor.clientId,
    context: { clientId: actor.clientId, projectId, tabId: "welcome" },
  });
  let revision = 1;
  const blocksByPage = { "welcome:welcome": [] };
  registerWorkspaceClientHost({
    clientId: actor.clientId,
    read: () => ({ revision, dirty: false, chartProjectId: projectId }),
    applyChart: () => ({ ok: true }),
    applyWorkspaceMutation: ({ mutation, expectedRevision }) => {
      const applied = applyPersistedWorkspaceMutationState(
        { pageId: "welcome:welcome", revision, dirty: false, cleanBefore: true, blocksByPage },
        mutation,
        expectedRevision,
      );
      if (applied.ok) {
        Object.assign(blocksByPage, applied.state.blocksByPage);
        revision = applied.state.revision || revision;
      }
      return applied;
    },
  });
  let draining = true;
  const pump = (async () => {
    while (draining) {
      const queued = listPendingClientIntents({ userId: actor.userId, clientId: actor.clientId });
      for (const intent of queued) {
        const applied = await applyBrowserIntent(intent, { clientId: actor.clientId });
        acknowledgeClientIntent({
          userId: actor.userId,
          clientId: actor.clientId,
          operationId: intent.operationId,
          applied: applied.applied,
          readback: applied.readback,
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  })();
  return {
    async stop() {
      draining = false;
      await pump;
      resetWorkspaceClientHosts();
    },
  };
}

async function seedWorkspaceFor(store, projectId) {
  const { fixtureActor, FIXTURE_COLUMNS, FIXTURE_RECORDS } = await import("./testHelpers.js");
  void fixtureActor;
  const actor = actorFor(projectId);
  const created = await run(store, "workspace.create", { name: "Research", projectId }, { projectId, actor });
  if (created.status !== "success") throw new Error(created.explanation);
  const sheet = await run(
    store,
    "sheets.create",
    { title: "Fixture trades", columns: FIXTURE_COLUMNS, records: FIXTURE_RECORDS, datasetId: "ds-fixture-1" },
    { projectId, expectedRevision: created.revision, actor },
  );
  if (sheet.status !== "success") throw new Error(sheet.explanation);
  return { sheetId: sheet.data.sheetId };
}
