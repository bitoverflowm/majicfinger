/**
 * In-memory canonical workspace store. Test double only.
 * Production mutations use the Mongo store with the same revision contract.
 */

import { emptyWorkspaceDashboard, sanitizeWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";
import { cloneJson, newWorkspaceId } from "./ids.js";

export function createMemoryWorkspaceStore() {
  const projects = new Map();
  const publications = new Map();
  const idempotency = new Map();
  const exportsById = new Map();
  const chartDashboards = new Map();

  function owned(actor, projectId) {
    if (!actor?.userId) return false;
    const row = projects.get(String(projectId));
    if (!row) return false;
    if (actor.isOwner) return true;
    return row.userId === actor.userId;
  }

  function get(projectId) {
    const row = projects.get(String(projectId));
    return row ? { ...row, document: cloneJson(row.document) } : null;
  }

  function list(actor) {
    return [...projects.values()]
      .filter((row) => row.userId === actor.userId || actor.isOwner)
      .map((row) => ({
        projectId: row.projectId,
        name: row.document.name,
        revision: row.revision,
        userId: row.userId,
      }));
  }

  function insert({ actor, document, projectId, kind = "dashboard" }) {
    const id = String(projectId || newWorkspaceId("proj"));
    const clean = sanitizeWorkspaceDashboard(document || emptyWorkspaceDashboard());
    const row = {
      projectId: id,
      userId: actor.userId,
      kind,
      revision: 1,
      document: clean,
      undo: [],
      redo: [],
    };
    projects.set(id, row);
    return get(id);
  }

  function replace(projectId, expectedRevision, nextDocument, meta = {}) {
    const row = projects.get(String(projectId));
    if (!row) {
      const error = new Error("Project not found");
      error.code = "NOT_FOUND";
      throw error;
    }
    if (expectedRevision != null && Number(expectedRevision) !== row.revision) {
      const error = new Error("Workspace revision conflict");
      error.code = "REVISION_CONFLICT";
      error.currentRevision = row.revision;
      error.expectedRevision = Number(expectedRevision);
      throw error;
    }
    const snapshot = {
      document: cloneJson(row.document),
      revision: row.revision,
      commandId: meta.commandId || "",
      capabilityId: meta.capabilityId || "",
    };
    row.undo.push(snapshot);
    if (row.undo.length > 50) row.undo.shift();
    row.redo = [];
    row.document = sanitizeWorkspaceDashboard(nextDocument);
    row.revision += 1;
    return get(projectId);
  }

  function undo(projectId, expectedRevision) {
    const row = projects.get(String(projectId));
    if (!row) {
      const error = new Error("Project not found");
      error.code = "NOT_FOUND";
      throw error;
    }
    if (expectedRevision != null && Number(expectedRevision) !== row.revision) {
      const error = new Error("Workspace revision conflict");
      error.code = "REVISION_CONFLICT";
      error.currentRevision = row.revision;
      throw error;
    }
    const previous = row.undo.pop();
    if (!previous) {
      const error = new Error("Nothing to undo");
      error.code = "NOTHING_TO_UNDO";
      throw error;
    }
    row.redo.push({ document: cloneJson(row.document), revision: row.revision });
    row.document = sanitizeWorkspaceDashboard(previous.document);
    row.revision += 1;
    return get(projectId);
  }

  function rememberIdempotency(actor, key, result) {
    if (!key) return;
    idempotency.set(`${actor.userId}:${key}`, cloneJson(result));
  }

  function readIdempotency(actor, key) {
    if (!key) return null;
    const hit = idempotency.get(`${actor.userId}:${key}`);
    return hit ? cloneJson(hit) : null;
  }

  function getPublication(projectId) {
    const row = publications.get(String(projectId));
    return row ? cloneJson(row) : null;
  }

  function setPublication(projectId, publication) {
    publications.set(String(projectId), cloneJson(publication));
    return getPublication(projectId);
  }

  function saveExport(record) {
    exportsById.set(record.exportId, cloneJson(record));
    return cloneJson(record);
  }

  function getExport(exportId) {
    const row = exportsById.get(String(exportId));
    return row ? cloneJson(row) : null;
  }

  function chartRow(row) {
    return row
      ? {
          dashboardId: row.dashboardId,
          userId: row.userId,
          revision: row.revision,
          document: cloneJson(row.document),
        }
      : null;
  }

  function insertChartDashboard({ actor, document, dashboardId }) {
    const id = String(dashboardId || newWorkspaceId("dash"));
    const row = {
      dashboardId: id,
      userId: actor.userId,
      revision: 1,
      document: cloneJson(document || { layout: { version: 1, rows: [] } }),
    };
    chartDashboards.set(id, row);
    return chartRow(row);
  }

  function getChartDashboard(dashboardId) {
    return chartRow(chartDashboards.get(String(dashboardId)));
  }

  function saveChartDashboardLayout(dashboardId, expectedRevision, layout) {
    const row = chartDashboards.get(String(dashboardId));
    if (!row) {
      const error = new Error("Chart dashboard not found");
      error.code = "NOT_FOUND";
      throw error;
    }
    const expected = expectedRevision == null ? row.revision : Number(expectedRevision);
    if (expected !== row.revision) {
      const error = new Error("Chart dashboard revision conflict");
      error.code = "REVISION_CONFLICT";
      error.currentRevision = row.revision;
      error.expectedRevision = expected;
      throw error;
    }
    row.document = { ...cloneJson(row.document), layout: cloneJson(layout) };
    row.revision += 1;
    return chartRow(row);
  }

  return {
    durable: false,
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
    insertChartDashboard,
    getChartDashboard,
    saveChartDashboardLayout,
  };
}
