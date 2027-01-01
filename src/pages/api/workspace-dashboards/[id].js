import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requirePaidMember } from "@/lib/requirePaidMember";
import WorkspaceDashboard from "@/models/WorkspaceDashboards";
import { sanitizeWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";
import { liveTabIds, PROJECT_KINDS, sessionUserId } from "@/lib/server/workspaceProjects";
import { editingRevisionConflict, expectedRevisionOf, nextDocumentRevision, readDocumentRevision, revisionFilter, withDocumentRevision } from "@/lib/workspaceRevision";

/** Starring, renaming, or retyping a project from the projects view. Starring is not an edit. */
function projectFields(body) {
  const input = body?.project && typeof body.project === "object" ? body.project : null;
  if (!input) return { $set: {}, edit: false };
  const $set = {};
  let edit = false;
  if (typeof input.starred === "boolean") $set.starred = input.starred;
  if (PROJECT_KINDS.includes(input.kind)) {
    $set.kind = input.kind;
    edit = true;
  }
  if (typeof input.name === "string" && input.name.trim()) {
    $set.name = input.name.trim().slice(0, 120);
    edit = true;
  }
  return { $set, edit };
}

/** Tab ids go into a Mongo field path, so dots and dollars must never reach it. */
const TAB_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_TABLES = 80;

export const config = {
  api: { bodyParser: { sizeLimit: "16mb" } },
};

/**
 * Applies only what changed: settings, the tabs whose blocks changed, deleted tabs, and changed tables.
 * A deleted tab takes its blocks and the tables behind its sheets with it.
 */
async function patchDashboard(req, res, id, userId) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const blocksIn = body.blocks && typeof body.blocks === "object" ? body.blocks : {};
  const setTabs = Object.keys(blocksIn).filter((tabId) => TAB_ID.test(tabId) && Array.isArray(blocksIn[tabId]));
  const removeTabs = (Array.isArray(body.remove_tabs) ? body.remove_tabs : [])
    .map((tabId) => String(tabId || "").trim())
    .filter((tabId) => TAB_ID.test(tabId) && !setTabs.includes(tabId));
  const tablesIn = body.tables && typeof body.tables === "object" ? body.tables : {};
  const upserts = Array.isArray(tablesIn.upsert) ? tablesIn.upsert : [];
  const removedTables = new Set((Array.isArray(tablesIn.remove) ? tablesIn.remove : []).map((tableId) => String(tableId || "")));
  const meta = body.meta && typeof body.meta === "object" ? body.meta : null;

  const clean = sanitizeWorkspaceDashboard({
    ...(meta || {}),
    blocks: Object.fromEntries(setTabs.map((tabId) => [tabId, blocksIn[tabId]])),
    tables: upserts,
  });

  const projection = { _id: 1, document_revision: 1 };
  if (upserts.length || removedTables.size || removeTabs.length) projection.tables = 1;
  if (setTabs.length || removeTabs.length) projection.live_tabs = 1;
  for (const tabId of [...setTabs, ...removeTabs]) projection[`blocks.${tabId}`] = 1;
  const current = await WorkspaceDashboard.findOne({ _id: id, user_id: userId }).select(projection).lean();
  if (!current) return res.status(404).json({ success: false, message: "Dashboard not found" });
  const currentRevision = readDocumentRevision(current);
  const expectedRevision = expectedRevisionOf(body);

  const $set = {};
  const $unset = {};
  if (meta) {
    $set.name = clean.name;
    $set.tabs = clean.tabs;
    $set.active_tab_id = clean.active_tab_id;
    $set.welcome_removed = clean.welcome_removed;
  }
  const knownBlocks = body.known_blocks && typeof body.known_blocks === "object" ? body.known_blocks : null;
  for (const tabId of setTabs) {
    const incoming = clean.blocks[tabId] || [];
    if (!knownBlocks) {
      $set[`blocks.${tabId}`] = incoming;
      continue;
    }
    const known = new Set((Array.isArray(knownBlocks[tabId]) ? knownBlocks[tabId] : []).map((id) => String(id || "")).filter(Boolean));
    const incomingIds = new Set(incoming.map((block) => String(block?.id || "")).filter(Boolean));
    const server = Array.isArray(current.blocks?.[tabId]) ? current.blocks[tabId] : [];
    const kept = server.filter((block) => block?.id && !incomingIds.has(String(block.id)) && !known.has(String(block.id)));
    $set[`blocks.${tabId}`] = [...kept, ...incoming];
  }
  for (const tabId of removeTabs) {
    const server = Array.isArray(current.blocks?.[tabId]) ? current.blocks[tabId] : [];
    const known = new Set((Array.isArray(knownBlocks?.[tabId]) ? knownBlocks[tabId] : []).map((id) => String(id || "")));
    const unknown = knownBlocks ? server.filter((block) => block?.id && !known.has(String(block.id))) : [];
    if (unknown.length) {
      $set[`blocks.${tabId}`] = unknown;
      continue;
    }
    $unset[`blocks.${tabId}`] = "";
    for (const block of current.blocks?.[tabId] || []) {
      if (block?.id) removedTables.add(String(block.id));
    }
  }
  if (removeTabs.length && removedTables.size) {
    const [kept] = await WorkspaceDashboard.aggregate([
      { $match: { _id: current._id } },
      {
        $project: {
          ids: {
            $reduce: {
              input: { $objectToArray: { $ifNull: ["$blocks", {}] } },
              initialValue: [],
              in: {
                $concatArrays: [
                  "$$value",
                  {
                    $cond: [
                      { $or: [{ $in: ["$$this.k", removeTabs] }, { $not: [{ $isArray: "$$this.v" }] }] },
                      [],
                      { $map: { input: "$$this.v", as: "block", in: "$$block.id" } },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    ]);
    for (const blockId of kept?.ids || []) removedTables.delete(String(blockId));
    for (const tabId of setTabs) {
      for (const block of clean.blocks[tabId] || []) removedTables.delete(String(block.id));
    }
  }
  const droppedTables = [];
  if (projection.tables) {
    const byId = new Map((Array.isArray(current.tables) ? current.tables : []).map((table) => [String(table?.id || ""), table]));
    for (const tableId of removedTables) {
      if (byId.delete(tableId)) droppedTables.push(tableId);
    }
    for (const table of clean.tables) byId.set(table.id, table);
    $set.tables = [...byId.values()].slice(0, MAX_TABLES);
  }

  // A project from before `live_tabs` gets the whole list from `backfillLiveTabs`, not a partial one here.
  if (projection.live_tabs && Array.isArray(current.live_tabs)) {
    const touched = new Set([...setTabs, ...removeTabs]);
    const live = liveTabIds(Object.fromEntries(setTabs.map((tabId) => [tabId, $set[`blocks.${tabId}`] || clean.blocks[tabId] || []])));
    const kept = (Array.isArray(current.live_tabs) ? current.live_tabs : []).filter((tabId) => !touched.has(tabId));
    $set.live_tabs = [...kept, ...live];
  }

  const project = projectFields(body);
  const editing = Object.keys($set).length || Object.keys($unset).length || project.edit;
  Object.assign($set, project.$set);

  const update = {};
  if (Object.keys($set).length) update.$set = $set;
  if (Object.keys($unset).length) update.$unset = $unset;
  if (!Object.keys(update).length) return res.status(200).json({ success: true, data: { _id: current._id, document_revision: currentRevision } });
  if (editingRevisionConflict(editing, expectedRevision, currentRevision)) {
    return res.status(409).json({
      success: false,
      message: "Workspace revision conflict",
      data: { document_revision: currentRevision },
    });
  }
  if (editing) {
    update.$set = { ...(update.$set || {}), document_revision: nextDocumentRevision(currentRevision) };
  }
  const written = await WorkspaceDashboard.updateOne(
    { _id: id, user_id: userId, ...(editing ? revisionFilter(currentRevision) : {}) },
    update,
    editing ? {} : { timestamps: false },
  );
  if (editing && !written.matchedCount) {
    const latest = await WorkspaceDashboard.findOne({ _id: id, user_id: userId }).select({ document_revision: 1 }).lean();
    return res.status(409).json({
      success: false,
      message: "Workspace revision conflict",
      data: { document_revision: readDocumentRevision(latest) },
    });
  }
  return res.status(200).json({
    success: true,
    data: {
      _id: current._id,
      saved_tabs: setTabs,
      removed_tabs: removeTabs,
      removed_tables: droppedTables,
      document_revision: editing ? nextDocumentRevision(currentRevision) : currentRevision,
    },
  });
}

export default async function handler(req, res) {
  if (!["GET", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    res.setHeader("Allow", "GET, PUT, PATCH, DELETE");
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  const userId = await sessionUserId(req);
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
  if (req.method !== "GET" && !(await requirePaidMember(req, res, { allowFreeRun: true }))) return;

  const id = String(req.query.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: "Invalid dashboard id" });
  }

  try {
    await dbConnect();
  } catch {
    return res.status(503).json({ success: false, message: "Dashboard storage is unavailable." });
  }

  if (req.method === "PATCH") {
    try {
      return await patchDashboard(req, res, id, userId);
    } catch (error) {
      return res.status(500).json({ success: false, message: error?.message || "Could not save the dashboard." });
    }
  }

  if (req.method === "DELETE") {
    const { deletedCount } = await WorkspaceDashboard.deleteOne({ _id: id, user_id: userId });
    if (!deletedCount) return res.status(404).json({ success: false, message: "Project not found" });
    return res.status(200).json({ success: true, data: { _id: id } });
  }

  const doc = await WorkspaceDashboard.findOne({ _id: id, user_id: userId });
  if (!doc) return res.status(404).json({ success: false, message: "Dashboard not found" });

  if (req.method === "GET") return res.status(200).json({ success: true, data: withDocumentRevision(doc.toObject()) });

  const loadedTabs = Array.isArray(req.body?.loaded_tabs)
    ? req.body.loaded_tabs.map((tabId) => String(tabId || "").trim()).filter(Boolean)
    : null;
  const next = sanitizeWorkspaceDashboard(req.body || {});
  if (loadedTabs) {
    const existing = doc.toObject().blocks || {};
    const merged = { ...existing };
    const incoming = next.blocks || {};
    for (const tabId of loadedTabs) {
      if (incoming[tabId]) merged[tabId] = incoming[tabId];
      else delete merged[tabId];
    }
    next.blocks = merged;
  }
  const currentRevision = readDocumentRevision(doc);
  const expectedRevision = expectedRevisionOf(req.body);
  if (editingRevisionConflict(true, expectedRevision, currentRevision)) {
    return res.status(409).json({
      success: false,
      message: "Workspace revision conflict",
      data: { document_revision: currentRevision },
    });
  }
  const saved = await WorkspaceDashboard.findOneAndUpdate(
    { _id: id, user_id: userId, ...revisionFilter(currentRevision) },
    { $set: { ...next, live_tabs: liveTabIds(next.blocks), document_revision: nextDocumentRevision(currentRevision) } },
    { new: true },
  );
  if (!saved) {
    const latest = await WorkspaceDashboard.findOne({ _id: id, user_id: userId }).select({ document_revision: 1 }).lean();
    return res.status(409).json({
      success: false,
      message: "Workspace revision conflict",
      data: { document_revision: readDocumentRevision(latest) },
    });
  }
  return res.status(200).json({ success: true, data: withDocumentRevision(saved.toObject()) });
}
