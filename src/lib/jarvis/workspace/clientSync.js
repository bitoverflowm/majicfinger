import { deliverClientIntent, nextClientOperationId } from "../ui/clientIntentBus.js";
import { findBlock, storedTabId } from "./document.js";
import { pageIdForTab } from "@/lib/workspaceDashboardDocument";

const SYNC_CAPABILITIES = new Set([
  "tabs.create",
  "sheets.create",
  "charts.create",
  "text.create",
  "blocks.delete",
  "layout.set_margins",
]);

export function workspaceMutationWarrantsClientSync(capabilityId) {
  return SYNC_CAPABILITIES.has(capabilityId);
}

export function buildWorkspaceMutationPayload(document, { projectId, tabId, blockIds = [], activeTabId, tabs }) {
  const storedTab = storedTabId(document, tabId || document.active_tab_id);
  const upsertBlocks = blockIds
    .map((id) => findBlock(document, id, storedTab)?.block)
    .filter(Boolean);
  let tabPatches = upsertBlocks.length
    ? [{ tabId: storedTab || document.active_tab_id, upsertBlocks }]
    : tabs
      ? (tabs || []).map((tab) => ({ tabId: tab.id, upsertBlocks: document.blocks?.[tab.id] || [] }))
      : [];
  if (!tabPatches.length && activeTabId) {
    tabPatches = [{ tabId: activeTabId, upsertBlocks: document.blocks?.[activeTabId] || [] }];
  }
  if (!tabPatches.length && !tabs && !activeTabId) return null;
  return {
    projectId,
    activeTabId: activeTabId || undefined,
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
  const deliverOpts = { requireLive: true, timeoutMs: details.timeoutMs || 30000, liveStaleMs: 45000 };
  let delivered = await deliverClientIntent(intentPayload, deliverOpts);
  if (!delivered.ok && delivered.reason === "ack_timeout") {
    delivered = await deliverClientIntent(
      { ...intentPayload, operationId: `${operationId}-retry` },
      { ...deliverOpts, timeoutMs: 20000 },
    );
  }
  return {
    ok: Boolean(delivered.ok),
    required: true,
    reason: delivered.reason,
    readback: delivered.readback || delivered.intent?.ack?.readback || null,
    intent: delivered.intent || null,
  };
}

export async function attachWorkspaceClientSync(command, savedRow, result, details) {
  if (!workspaceMutationWarrantsClientSync(command.capabilityId)) return result;
  const sync = await deliverWorkspaceMutation(command, savedRow, details);
  const data = { ...(result.data || {}), clientApplied: Boolean(sync.ok), clientReadback: sync.readback };
  if (!sync.ok && sync.required) {
    return {
      ...result,
      status: "partial",
      explanation: `${result.explanation} The change is saved on the project, but the open dashboard did not confirm it.`,
      followUp: sync.reason === "client_unavailable"
        ? "Keep the dashboard open and retry, or reload the project to see the saved blocks."
        : "Reload the dashboard if the saved blocks do not appear.",
      data,
    };
  }
  return { ...result, data };
}