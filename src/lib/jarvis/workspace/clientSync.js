import { deliverClientIntent, expireClientIntent, nextClientOperationId } from "../ui/clientIntentBus.js";
import { findBlock, storedTabId } from "./document.js";
import { pageIdForTab } from "@/lib/workspaceDashboardDocument";

const SYNC_CAPABILITIES = new Set([
  "tabs.create",
  "tabs.rename",
  "tabs.reorder",
  "tabs.remove",
  "sheets.create",
  "sheets.mutate",
  "sheets.sort",
  "sheets.filter",
  "sheets.bucket",
  "sheets.derive",
  "sheets.formula",
  "charts.create",
  "charts.update_config",
  "charts.update_style",
  "charts.update_mapping",
  "charts.update_text",
  "charts.change_type",
  "charts.resize",
  "charts.move",
  "text.create",
  "text.update",
  "text.style",
  "blocks.move",
  "blocks.copy",
  "blocks.resize",
  "blocks.delete",
  "layout.set_margins",
]);

export function workspaceMutationWarrantsClientSync(capabilityId) {
  return SYNC_CAPABILITIES.has(capabilityId);
}

export function buildWorkspaceMutationPayload(document, { projectId, tabId, blockIds = [], removeBlockIds = [], activeTabId, tabs }) {
  const storedTab = storedTabId(document, tabId || document.active_tab_id);
  const upsertBlocks = blockIds
    .map((id) => findBlock(document, id, storedTab)?.block)
    .filter(Boolean);
  const removed = (removeBlockIds || []).map(String).filter(Boolean);
  let tabPatches = upsertBlocks.length || removed.length
    ? [{ tabId: storedTab || document.active_tab_id, upsertBlocks, ...(removed.length ? { removeBlockIds: removed } : {}) }]
    : tabs
      ? (tabs || []).map((tab) => ({ tabId: tab.id, upsertBlocks: document.blocks?.[tab.id] || [] }))
      : [];
  if (!tabPatches.length && activeTabId) {
    tabPatches = [{ tabId: activeTabId, upsertBlocks: document.blocks?.[activeTabId] || [] }];
  }
  if (!tabPatches.length && !tabs && !activeTabId) return null;
  const focusTab = activeTabId || tabId || document.active_tab_id;
  return {
    projectId,
    activeTabId: focusTab || undefined,
    tabs: tabs || undefined,
    tabPatches,
  };
}

/**
 * Push a saved workspace mutation to the open dashboard client and require readback.
 */
export async function deliverWorkspaceMutation(command, savedRow, details = {}) {
  const clientId = command.actor?.clientId;
  const userId = command.actor?.userId;
  if (!clientId || !userId || !savedRow?.document) {
    return { ok: false, reason: "no_client", required: false };
  }
  const mutation = buildWorkspaceMutationPayload(savedRow.document, {
    projectId: savedRow.projectId,
    tabId: details.tabId,
    blockIds: details.blockIds || [],
    removeBlockIds: details.removeBlockIds || [],
    activeTabId: details.activeTabId,
    tabs: details.tabs,
  });
  if (!mutation) {
    return { ok: false, reason: "empty_mutation", required: false };
  }
  const tabId = storedTabId(savedRow.document, details.tabId || savedRow.document.active_tab_id);
  const operationId = details.operationId || `ws-${command.commandId || nextClientOperationId()}`;
  const intentPayload = {
    userId,
    clientId,
    kind: "workspace.mutation",
    operationId,
    target: {
      projectId: savedRow.projectId,
      tabId,
      pageId: pageIdForTab(tabId),
    },
    expectedRevision: savedRow.revision,
    payload: mutation,
  };
  const deliverOpts = { requireLive: true, timeoutMs: details.timeoutMs || 45000, liveStaleMs: 60000 };
  let delivered = await deliverClientIntent(intentPayload, deliverOpts);
  if (!delivered.ok && delivered.reason === "ack_timeout") {
    delivered = await deliverClientIntent(
      { ...intentPayload, operationId: `${operationId}-r2` },
      { ...deliverOpts, timeoutMs: 30000 },
    );
  }
  if (!delivered.ok && delivered.reason === "ack_timeout") {
    delivered = await deliverClientIntent(
      { ...intentPayload, operationId: `${operationId}-r3` },
      { ...deliverOpts, timeoutMs: 20000 },
    );
  }
  if (!delivered.ok) {
    for (const id of [operationId, `${operationId}-r2`, `${operationId}-r3`]) expireClientIntent(id);
  }
  const readback = delivered.readback || delivered.intent?.ack?.readback || null;
  const confirmed = readbackConfirmsWorkspaceMutation(readback, details);
  return {
    ok: Boolean(delivered.ok) && confirmed,
    required: true,
    reason: confirmed ? delivered.reason : delivered.ok ? "readback_mismatch" : delivered.reason,
    readback,
    intent: delivered.intent || null,
  };
}

function readbackConfirmsWorkspaceMutation(readback, details = {}) {
  if (!readback || typeof readback !== "object") return false;
  const blockIds = Array.isArray(details.blockIds) ? details.blockIds.map(String).filter(Boolean) : [];
  const removed = Array.isArray(details.removeBlockIds) ? details.removeBlockIds.map(String).filter(Boolean) : [];
  const touched = Array.isArray(readback.blocks) ? readback.blocks : [];
  const removedReadback = Array.isArray(readback.removed) ? readback.removed.map(String) : [];
  if (removed.length && !removed.every((id) => removedReadback.includes(id))) return false;
  if (blockIds.length) {
    return blockIds.every((id) => touched.some((row) => String(row.blockId || row.id || "") === id));
  }
  if (removed.length) return true;
  if (details.tabId && touched.length) return true;
  if (readback.revision != null && (touched.length > 0 || details.activeTabId || details.tabId)) return true;
  return false;
}

export async function attachWorkspaceClientSync(command, savedRow, result, details) {
  if (!workspaceMutationWarrantsClientSync(command.capabilityId)) return result;
  const sync = await deliverWorkspaceMutation(command, savedRow, details);
  const data = { ...(result.data || {}), clientApplied: Boolean(sync.ok), clientReadback: sync.readback };
  if (!sync.ok && sync.required) {
    return {
      ...result,
      status: "partial",
      explanation: `${result.explanation} The change is saved on the project, but the open dashboard has not confirmed the blocks yet.`,
      followUp: sync.reason === "client_unavailable"
        ? "Keep this dashboard open. Jarvis will retry applying the saved revision."
        : "Keep this dashboard open so the saved revision can be applied. Do not discard unsaved edits.",
      data,
    };
  }
  return { ...result, data };
}