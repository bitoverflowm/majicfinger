import { readDocumentRevision } from "../../lib/workspaceRevision.js";
import { pageIdForTab, tabIdFromPage } from "@/lib/workspaceDashboardDocument";

function blockRowCount(block) {
  if (!block) return 0;
  if (Array.isArray(block.records)) return block.records.length;
  if (Number(block.rowCount) > 0) return Number(block.rowCount);
  return 0;
}

/**
 * Merge server-persisted blocks into the open dashboard without discarding unrelated dirty edits.
 */
export function applyPersistedWorkspaceMutationState(state, mutation, revision) {
  if (!mutation || !Array.isArray(mutation.tabPatches)) {
    return { ok: false, error: "invalid_mutation", state };
  }
  if (revision != null && revision !== "") {
    const incoming = readDocumentRevision({ document_revision: revision });
    if (incoming < Number(state?.revision || 0)) {
      return { ok: false, error: "stale_revision", state };
    }
  }

  const blocksByPage = { ...(state?.blocksByPage || {}) };
  const touched = [];
  for (const patch of mutation.tabPatches) {
    const tabId = String(patch.tabId || "");
    if (!tabId) continue;
    const page = pageIdForTab(tabId);
    const list = Array.isArray(blocksByPage[page]) ? [...blocksByPage[page]] : [];
    for (const block of patch.upsertBlocks || []) {
      if (!block?.id) continue;
      const index = list.findIndex((row) => row.id === block.id);
      if (index >= 0) list[index] = { ...list[index], ...block };
      else list.push(block);
      touched.push({
        tabId,
        blockId: block.id,
        blockType: block.type,
        title: block.title || "",
        rowCount: blockRowCount(block),
        datasetId: block.datasetId || "",
      });
    }
    blocksByPage[page] = list;
  }

  let tabs = state?.tabs;
  if (Array.isArray(mutation.tabs)) {
    tabs = mutation.tabs.map((tab) => ({ ...tab }));
  }

  let nextPageId = state?.pageId || pageIdForTab("welcome");
  if (mutation.activeTabId) {
    nextPageId = pageIdForTab(mutation.activeTabId);
  }

  let nextRevision = state?.revision;
  let dirty = Boolean(state?.dirty);
  let adoptClean = false;
  if (revision != null && revision !== "") {
    nextRevision = readDocumentRevision({ document_revision: revision });
    if (!state?.dirty || state?.cleanBefore) {
      adoptClean = true;
      dirty = false;
    }
  }

  return {
    ok: true,
    state: {
      ...state,
      blocksByPage,
      tabs,
      pageId: nextPageId,
      revision: nextRevision,
      dirty,
      adoptClean,
    },
    readback: {
      revision: nextRevision,
      activeTabId: mutation.activeTabId || tabIdFromPage(nextPageId),
      blocks: touched,
    },
  };
}