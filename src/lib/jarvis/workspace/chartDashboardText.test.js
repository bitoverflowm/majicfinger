import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createMemoryWorkspaceStore } from "./store.js";
import { createMongoWorkspaceStore } from "./mongoStore.js";
import { writeChartDashboard } from "@/lib/server/chartDashboardSave";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { run } from "./testHelpers.js";

function actorFor(dashboardId) {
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
    authorizedProjectIds: [dashboardId],
  };
}

test("chart dashboard text commands create, format, reload, and reject a stale revision", async () => {
  const store = createMemoryWorkspaceStore();
  const dashboardId = "chart-dash-1";
  store.insertChartDashboard({
    actor: actorFor(dashboardId),
    dashboardId,
    document: {
      dashboard_name: "Desk",
      layout: {
        version: 1,
        rows: [{ id: "cards-1", type: "cards", columns: [{ chart_id: "chart-keep" }] }],
      },
    },
  });

  const created = await run(
    store,
    "chart_dashboard.text_create",
    {
      dashboardId,
      textVariant: "heading",
      body: "Market notes",
      textTheme: { textAlign: "center", bold: true, fontFamily: "serif", color: "#112233", fontSize: "xl" },
    },
    { expectedRevision: 1, actor: actorFor(dashboardId) },
  );
  assert.equal(created.status, "success", created.explanation);
  assert.equal(created.data.textVariant, "heading");
  assert.equal(created.data.textTheme.textAlign, "center");
  assert.equal(created.data.textTheme.fontFamily, "serif");
  assert.equal(created.revision, 2);

  const updated = await run(
    store,
    "chart_dashboard.text_update",
    { dashboardId, rowId: created.data.rowId, body: "Updated notes" },
    { expectedRevision: created.revision, actor: actorFor(dashboardId) },
  );
  assert.equal(updated.status, "success", updated.explanation);
  assert.equal(updated.data.body, "Updated notes");

  const styled = await run(
    store,
    "chart_dashboard.text_style",
    { dashboardId, rowId: created.data.rowId, italic: true, underline: true, fontSize: "2xl" },
    { expectedRevision: updated.revision, actor: actorFor(dashboardId) },
  );
  assert.equal(styled.status, "success", styled.explanation);
  assert.equal(styled.data.textTheme.italic, true);
  assert.equal(styled.data.textTheme.underline, true);
  assert.equal(styled.data.textTheme.fontSize, "2xl");
  assert.equal(styled.data.textTheme.color, "#112233");

  const reloaded = store.getChartDashboard(dashboardId);
  const textRow = reloaded.document.layout.rows.find((row) => row.id === created.data.rowId);
  assert.equal(textRow.body, "Updated notes");
  assert.equal(textRow.textVariant, "heading");
  assert.equal(textRow.textTheme.italic, true);
  assert.equal(textRow.textTheme.fontFamily, "serif");
  assert.equal(reloaded.document.layout.rows[0].columns[0].chart_id, "chart-keep");
  assert.equal(reloaded.revision, styled.revision);

  const stale = await run(
    store,
    "chart_dashboard.text_update",
    { dashboardId, rowId: created.data.rowId, body: "Stale overwrite" },
    { expectedRevision: 1, actor: actorFor(dashboardId) },
  );
  assert.equal(stale.status, "error");
  assert.equal(stale.errorCode, "REVISION_CONFLICT");
  const kept = store.getChartDashboard(dashboardId);
  assert.equal(kept.document.layout.rows.find((row) => row.id === created.data.rowId).body, "Updated notes");
  assert.equal(kept.revision, styled.revision);
});

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function matches(doc, filter) {
  if (!doc) return false;
  if (filter._id && String(doc._id) !== String(filter._id)) return false;
  if (filter.user_id && String(doc.user_id) !== String(filter.user_id)) return false;
  if (Array.isArray(filter.$or) && !filter.$or.some((part) => matches(doc, { ...filter, $or: undefined, ...part }))) return false;
  if (filter.document_revision && typeof filter.document_revision === "object") {
    if (filter.document_revision.$exists === false) return doc.document_revision == null;
    return true;
  }
  if (filter.document_revision != null && doc.document_revision !== filter.document_revision) return false;
  return true;
}

function createFakeChartDashboard(rows = []) {
  const docs = rows;
  function query(result) {
    const api = {
      lean: async () => clone(result),
      then: (resolve, reject) => Promise.resolve(clone(result)).then(resolve, reject),
    };
    return api;
  }
  return {
    docs,
    findOne(filter) {
      return query(docs.find((doc) => matches(doc, filter)) || null);
    },
    async findOneAndUpdate(filter, update) {
      const doc = docs.find((item) => matches(item, filter));
      if (!doc) return null;
      Object.assign(doc, clone(update.$set || {}));
      if (update.$unset) {
        for (const key of Object.keys(update.$unset)) delete doc[key];
      }
      const copy = clone(doc);
      return { ...copy, toObject: () => clone(copy) };
    },
  };
}

test("chart dashboard save path reloads format and rejects a stale revision", async () => {
  const id = new mongoose.Types.ObjectId();
  const ChartDashboard = createFakeChartDashboard([{
    _id: id,
    user_id: "fixture-user-1",
    layout: { version: 1, rows: [] },
  }]);
  const store = createMongoWorkspaceStore({
    connect: async () => {},
    ChartDashboard,
    Dashboard: { findOne: () => ({ lean: async () => null }) },
    Publication: {},
    CommandState: {},
    Idempotency: { findOne: () => ({ lean: async () => null }), findOneAndUpdate: async () => null },
    ExportRecord: {},
  });
  const dashboardId = String(id);
  const created = await run(
    store,
    "chart_dashboard.text_create",
    { dashboardId, textVariant: "paragraph", body: "Reload me", textAlign: "right", fontFamily: "mono" },
    { expectedRevision: 1, actor: actorFor(dashboardId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const reloaded = await store.getChartDashboard(dashboardId);
  assert.equal(reloaded.revision, 2);
  assert.equal(reloaded.document.layout.rows[0].body, "Reload me");
  assert.equal(reloaded.document.layout.rows[0].textTheme.textAlign, "right");
  assert.equal(reloaded.document.layout.rows[0].textTheme.fontFamily, "mono");

  const staleWrite = await writeChartDashboard(ChartDashboard, {
    id,
    userId: "fixture-user-1",
    $set: { layout: { version: 1, rows: [{ id: "row-stale", type: "text", body: "nope" }] } },
    expectedRevision: 1,
  });
  assert.equal(staleWrite.ok, false);
  assert.equal(staleWrite.status, 409);
  assert.equal(ChartDashboard.docs[0].layout.rows[0].body, "Reload me");
  assert.equal(ChartDashboard.docs[0].document_revision, 2);
});
