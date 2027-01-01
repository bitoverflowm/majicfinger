import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { createMemoryWorkspaceStore } from "./store.js";
import { executeWorkspaceCommand } from "./executor.js";

export function fixtureActor(overrides = {}) {
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    userId: "fixture-user-1",
    authKind: "preview_fixture",
    sessionId: "fixture-session-1",
    runId: "fixture-run-1",
    isOwner: false,
    hasMembership: true,
    membershipTier: "lite",
    scopes: ["workspace.read", "workspace.write"],
    locale: "en-US",
    timezone: "America/New_York",
    authorizedProjectIds: ["fixture-project-1"],
    ...overrides,
  };
}

let n = 0;
export function run(store, capabilityId, args = {}, extra = {}) {
  n += 1;
  const actor = extra.actor || fixtureActor();
  return executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: extra.commandId || `cmd-workspace-${n.toString().padStart(4, "0")}`,
      idempotencyKey: extra.idempotencyKey || `idem-workspace-${n.toString().padStart(4, "0")}`,
      capabilityId,
      actor,
      target: extra.target || (extra.projectId ? { kind: "workspace", projectId: extra.projectId } : undefined),
      expectedRevision: extra.expectedRevision,
      args,
      confirmationToken: extra.confirmationToken,
    },
    store,
  );
}

export const FIXTURE_COLUMNS = [
  { id: "date", title: "Date", width: 120, type: "date" },
  { id: "category", title: "Category", width: 120, type: "text" },
  { id: "open", title: "Open", width: 120, type: "number" },
  { id: "high", title: "High", width: 120, type: "number" },
  { id: "low", title: "Low", width: 120, type: "number" },
  { id: "close", title: "Close", width: 120, type: "number" },
  { id: "volume", title: "Volume", width: 120, type: "number" },
  { id: "price", title: "Price", width: 120, type: "number" },
  { id: "size", title: "Size", width: 120, type: "number" },
  { id: "side", title: "Side", width: 120, type: "text" },
  { id: "compare", title: "Compare", width: 120, type: "number" },
  { id: "portfolio", title: "Portfolio value", width: 120, type: "number" },
  { id: "basis", title: "Cost basis", width: 120, type: "number" },
  { id: "change", title: "Change", width: 120, type: "number" },
  { id: "group", title: "Group", width: 120, type: "text" },
  { id: "target", title: "Target", width: 120, type: "number" },
  { id: "retention", title: "Retention", width: 120, type: "number" },
  { id: "cohort", title: "Cohort", width: 120, type: "text" },
  { id: "period", title: "Period", width: 120, type: "text" },
];

export const FIXTURE_RECORDS = [
  {
    date: "2026-01-01", category: "Alpha", open: 10, high: 12, low: 9, close: 11, volume: 100,
    price: 11, size: 5, side: "Bid", compare: 10, portfolio: 1000, basis: 900, change: 1,
    group: "A", target: 12, retention: 0.8, cohort: "Jan", period: "Month",
  },
  {
    date: "2026-01-02", category: "Beta", open: 11, high: 13, low: 10, close: 12, volume: 140,
    price: 12, size: 7, side: "Ask", compare: 11, portfolio: 1100, basis: 900, change: 2,
    group: "B", target: 12, retention: 0.7, cohort: "Jan", period: "Month",
  },
  {
    date: "2026-01-03", category: "Alpha", open: 12, high: 14, low: 11, close: 13, volume: 90,
    price: 13, size: 4, side: "Bid", compare: 12, portfolio: 1200, basis: 950, change: -1,
    group: "A", target: 14, retention: 0.6, cohort: "Feb", period: "Month",
  },
];

export async function seedWorkspace(store = createMemoryWorkspaceStore(), actor = fixtureActor()) {
  const created = await run(store, "workspace.create", { name: "Research", projectId: "fixture-project-1" }, { projectId: "fixture-project-1", actor });
  if (created.status !== "success") throw new Error(created.explanation);
  const sheet = await run(
    store,
    "sheets.create",
    { title: "Fixture trades", columns: FIXTURE_COLUMNS, records: FIXTURE_RECORDS, datasetId: "ds-fixture-1" },
    { projectId: "fixture-project-1", expectedRevision: created.revision, actor },
  );
  if (sheet.status !== "success") throw new Error(sheet.explanation);
  return { store, created, sheet, projectId: "fixture-project-1", sheetId: sheet.data.sheetId, revision: sheet.revision };
}

export async function latestRevision(store, projectId = "fixture-project-1") {
  return (await store.get(projectId)).revision;
}
