/**
 * Durable workspace store on the existing Mongo project document.
 * Mutations compare-and-swap `document_revision` so a stale command cannot
 * overwrite a newer save. The in-memory store remains the test double.
 */

import mongoose from "mongoose";
import { emptyWorkspaceDashboard, sanitizeWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";
import { liveTabIds } from "@/lib/server/workspaceProjects";
import { nextDocumentRevision, readDocumentRevision, revisionFilter } from "@/lib/workspaceRevision";
import { writeChartDashboard } from "@/lib/server/chartDashboardSave";
import { cloneJson } from "./ids.js";

function notFound() {
  const error = new Error("Project not found");
  error.code = "NOT_FOUND";
  return error;
}

function conflict(currentRevision, expectedRevision) {
  const error = new Error("Workspace revision conflict");
  error.code = "REVISION_CONFLICT";
  error.currentRevision = currentRevision;
  error.expectedRevision = expectedRevision;
  return error;
}

const UNDO_JSON_LIMIT = 8_000_000;

function trimUndoHistory(undo) {
  const list = Array.isArray(undo) ? undo : [];
  while (list.length > 24) list.shift();
  // Mongo documents cap at 16MB. JSON is smaller than BSON, so keep well under that cap.
  while (list.length > 1 && Buffer.byteLength(JSON.stringify({ undo: list })) > UNDO_JSON_LIMIT) list.shift();
  return list;
}

function documentFields(clean) {
  return {
    name: clean.name,
    active_tab_id: clean.active_tab_id,
    welcome_removed: clean.welcome_removed,
    tabs: clean.tabs,
    blocks: clean.blocks,
    tables: clean.tables,
    charts: clean.charts,
    live_tabs: liveTabIds(clean.blocks),
  };
}

function asObjectId(projectId) {
  const id = String(projectId || "");
  return mongoose.Types.ObjectId.isValid(id) ? id : "";
}

export function createMongoWorkspaceStore(options = {}) {
  const connect = options.connect || (async () => {
    const dbConnect = (await import("@/lib/dbConnect")).default;
    await dbConnect();
  });
  const Dashboard = options.Dashboard;
  const Publication = options.Publication;
  const CommandState = options.CommandState;
  const Idempotency = options.Idempotency;
  const ExportRecord = options.ExportRecord;
  const ChartDashboard = options.ChartDashboard;

  async function models() {
    await connect();
    return {
      Dashboard: Dashboard || (await import("@/models/WorkspaceDashboards")).default,
      Publication: Publication || (await import("@/models/WorkspacePublications")).default,
      CommandState: CommandState || (await import("@/models/WorkspaceCommandState")).WorkspaceCommandState,
      Idempotency: Idempotency || (await import("@/models/WorkspaceCommandState")).WorkspaceIdempotency,
      ExportRecord: ExportRecord || (await import("@/models/WorkspaceCommandState")).WorkspaceExportRecord,
      ChartDashboard: ChartDashboard || (await import("@/models/ChartDashboards")).default,
    };
  }

  function rowFromDoc(doc) {
    if (!doc) return null;
    const raw = typeof doc.toObject === "function" ? doc.toObject() : doc;
    return {
      projectId: String(raw._id),
      userId: String(raw.user_id),
      kind: raw.kind || "dashboard",
      revision: readDocumentRevision(raw),
      document: sanitizeWorkspaceDashboard(raw),
    };
  }

  async function owned(actor, projectId) {
    if (!actor?.userId) return false;
    const row = await get(projectId);
    if (!row) return false;
    return row.userId === actor.userId;
  }

  async function get(projectId) {
    const id = asObjectId(projectId);
    if (!id) return null;
    const { Dashboard: Model } = await models();
    const doc = await Model.findOne({ _id: id }).lean();
    return rowFromDoc(doc);
  }

  async function list(actor) {
    const { Dashboard: Model } = await models();
    // Auth polls this list on every Jarvis request. Load only the fields the
    // list returns so large saved dashboards are not read in full each time.
    const docs = await Model.find({ user_id: actor.userId })
      .select({ name: 1, document_revision: 1, user_id: 1, updatedAt: 1 })
      .sort({ updatedAt: -1 })
      .lean();
    return (docs || []).map((doc) => ({
      projectId: String(doc._id),
      name: doc.name,
      revision: readDocumentRevision(doc),
      userId: doc.user_id,
    }));
  }

  async function insert({ actor, document, projectId, kind = "dashboard" }) {
    const { Dashboard: Model } = await models();
    const clean = sanitizeWorkspaceDashboard(document || emptyWorkspaceDashboard());
    const _id = asObjectId(projectId) || new mongoose.Types.ObjectId();
    const created = await Model.create({
      ...documentFields(clean),
      _id,
      user_id: actor.userId,
      kind,
      local_scope: String(_id),
      document_revision: 1,
    });
    return rowFromDoc(created);
  }

  async function historyFor(projectId, userId) {
    const { CommandState: Model } = await models();
    const existing = await Model.findOne({ project_id: String(projectId) }).lean();
    if (existing) {
      const undo = Array.isArray(existing.undo) ? existing.undo : [];
      const trimmed = trimUndoHistory(undo.slice());
      if (trimmed.length !== undo.length) {
        await Model.updateOne({ project_id: String(projectId) }, { $set: { undo: trimmed, redo: [] } });
        return { ...existing, undo: trimmed, redo: [] };
      }
      return existing;
    }
    const created = await Model.create({ project_id: String(projectId), user_id: userId, undo: [], redo: [] });
    return typeof created.toObject === "function" ? created.toObject() : created;
  }

  async function replace(projectId, expectedRevision, nextDocument, meta = {}) {
    const current = await get(projectId);
    if (!current) throw notFound();
    const expected = expectedRevision == null ? current.revision : Number(expectedRevision);
    if (expected !== current.revision) throw conflict(current.revision, expected);

    const { Dashboard: Model, CommandState: History } = await models();
    const clean = sanitizeWorkspaceDashboard(nextDocument);
    const updated = await Model.findOneAndUpdate(
      { _id: asObjectId(projectId), user_id: current.userId, ...revisionFilter(expected) },
      { $set: { ...documentFields(clean), document_revision: nextDocumentRevision(expected) } },
      { new: true },
    );
    if (!updated) {
      const latest = await get(projectId);
      if (!latest) throw notFound();
      throw conflict(latest.revision, expected);
    }

    const history = await historyFor(projectId, current.userId);
    const undo = trimUndoHistory(Array.isArray(history.undo) ? history.undo.slice() : []);
    undo.push({
      document: cloneJson(current.document),
      revision: current.revision,
      commandId: meta.commandId || "",
      capabilityId: meta.capabilityId || "",
    });
    trimUndoHistory(undo);
    try {
      await History.updateOne(
        { project_id: String(projectId) },
        { $set: { undo, redo: [], user_id: current.userId } },
      );
    } catch (error) {
      const tooLarge = /larger than|BSONObj size|offset is out of range/i.test(String(error?.message || error));
      if (!tooLarge) throw error;
      await History.updateOne(
        { project_id: String(projectId) },
        { $set: { undo: [], redo: [], user_id: current.userId } },
      );
    }
    return rowFromDoc(updated);
  }

  async function undo(projectId, expectedRevision) {
    const current = await get(projectId);
    if (!current) throw notFound();
    const expected = expectedRevision == null ? current.revision : Number(expectedRevision);
    if (expected !== current.revision) throw conflict(current.revision, expected);

    const history = await historyFor(projectId, current.userId);
    const undoStack = Array.isArray(history.undo) ? history.undo.slice() : [];
    const previous = undoStack.pop();
    if (!previous) {
      const error = new Error("Nothing to undo");
      error.code = "NOTHING_TO_UNDO";
      throw error;
    }

    const { Dashboard: Model, CommandState: History } = await models();
    const clean = sanitizeWorkspaceDashboard(previous.document);
    const updated = await Model.findOneAndUpdate(
      { _id: asObjectId(projectId), user_id: current.userId, ...revisionFilter(expected) },
      { $set: { ...documentFields(clean), document_revision: nextDocumentRevision(expected) } },
      { new: true },
    );
    if (!updated) {
      const latest = await get(projectId);
      if (!latest) throw notFound();
      throw conflict(latest.revision, expected);
    }
    const redo = Array.isArray(history.redo) ? history.redo.slice() : [];
    redo.push({ document: cloneJson(current.document), revision: current.revision });
    await History.updateOne(
      { project_id: String(projectId) },
      { $set: { undo: undoStack, redo, user_id: current.userId } },
    );
    return rowFromDoc(updated);
  }

  async function rememberIdempotency(actor, key, result) {
    if (!key) return;
    const { Idempotency: Model } = await models();
    await Model.findOneAndUpdate(
      { user_id: actor.userId, key },
      { $set: { result: cloneJson(result), user_id: actor.userId, key } },
      { upsert: true },
    );
  }

  async function readIdempotency(actor, key) {
    if (!key) return null;
    const { Idempotency: Model } = await models();
    const hit = await Model.findOne({ user_id: actor.userId, key }).lean();
    return hit?.result ? cloneJson(hit.result) : null;
  }

  async function getPublication(projectId) {
    const { Publication: Model } = await models();
    const row = await Model.findOne({ project_id: String(projectId) }).select("+password_hash +og_image +og_auto +header_image +snapshot").lean();
    return row ? cloneJson(row) : null;
  }

  async function setPublication(projectId, publication) {
    const { Publication: Model } = await models();
    const current = await get(projectId);
    const saved = await Model.findOneAndUpdate(
      { project_id: String(projectId) },
      {
        $set: {
          ...publication,
          project_id: String(projectId),
          user_id: current?.userId || publication.user_id,
        },
      },
      { upsert: true, new: true },
    ).select("+password_hash");
    const raw = typeof saved.toObject === "function" ? saved.toObject() : saved;
    return cloneJson(raw);
  }

  async function saveExport(record) {
    const { ExportRecord: Model } = await models();
    await Model.findOneAndUpdate(
      { export_id: record.exportId },
      {
        $set: {
          export_id: record.exportId,
          user_id: record.userId,
          project_id: record.projectId,
          block_id: record.blockId,
          payload: record.payload,
        },
      },
      { upsert: true },
    );
    return cloneJson(record);
  }

  async function getExport(exportId) {
    const { ExportRecord: Model } = await models();
    const row = await Model.findOne({ export_id: String(exportId) }).lean();
    if (!row) return null;
    return {
      exportId: row.export_id,
      userId: row.user_id,
      projectId: row.project_id,
      blockId: row.block_id,
      createdAt: row.createdAt,
      payload: row.payload,
    };
  }

  function chartRowFromDoc(doc) {
    if (!doc) return null;
    const raw = typeof doc.toObject === "function" ? doc.toObject() : doc;
    return {
      dashboardId: String(raw._id),
      userId: String(raw.user_id),
      revision: readDocumentRevision(raw),
      document: raw,
    };
  }

  async function getChartDashboard(dashboardId) {
    const id = asObjectId(dashboardId);
    if (!id) return null;
    const { ChartDashboard: Model } = await models();
    const doc = await Model.findOne({ _id: id }).lean();
    return chartRowFromDoc(doc);
  }

  async function saveChartDashboardLayout(dashboardId, expectedRevision, layout) {
    const current = await getChartDashboard(dashboardId);
    if (!current) throw notFound();
    const expected = expectedRevision == null ? current.revision : Number(expectedRevision);
    if (expected !== current.revision) throw conflict(current.revision, expected);
    const { ChartDashboard: Model } = await models();
    const written = await writeChartDashboard(Model, {
      id: asObjectId(dashboardId),
      userId: current.userId,
      $set: { layout },
      expectedRevision: expected,
    });
    if (!written.ok && written.status === 409) throw conflict(written.document_revision, expected);
    if (!written.ok) throw notFound();
    return chartRowFromDoc(written.data);
  }

  return {
    durable: true,
    owned,
    get,
    list,
    insert,
    replace,
    undo,
    rememberIdempotency,
    readIdempotency,
    getPublication,
    setPublication,
    saveExport,
    getExport,
    getChartDashboard,
    saveChartDashboardLayout,
  };
}
