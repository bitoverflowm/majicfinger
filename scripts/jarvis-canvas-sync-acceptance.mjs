#!/usr/bin/env node
/**
 * Bounded signed-in canvas sync acceptance (dev Mongo only).
 * Simulates an open dashboard client host and verifies visible readback, not tool receipts alone.
 */
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { mongoDatabaseTarget, resolveAppMongoUri } from "../src/lib/resolveMongoUri.js";
import { executeDataCapability } from "../src/lib/jarvis/data/execute.js";
import { resetSharedDatasetStore } from "../src/lib/jarvis/data/datasetStore.js";
import { createMemoryWorkspaceStore } from "../src/lib/jarvis/workspace/store.js";
import { fixtureActor, latestRevision, run } from "../src/lib/jarvis/workspace/testHelpers.js";
import { applyPersistedWorkspaceMutationState } from "../src/components/dashboardComposer/persistedWorkspaceMutation.js";
import {
  applyBrowserIntent,
  registerWorkspaceClientHost,
  resetWorkspaceClientHosts,
} from "../src/lib/jarvis/ui/applyBrowserIntent.js";
import {
  acknowledgeClientIntent,
  listPendingClientIntents,
  resetClientIntentBus,
} from "../src/lib/jarvis/ui/clientIntentBus.js";
import { noteLiveClient, putClientContext, resetClientContextStore } from "../src/lib/jarvis/ui/clientContextStore.js";
import { executeWorkspaceCommand } from "../src/lib/jarvis/workspace/executor.js";
import { JARVIS_CONTRACT_VERSION } from "../src/lib/jarvis/contract/version.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local"), quiet: true });
dotenv.config({ path: path.join(root, ".env"), quiet: true });

if (mongoDatabaseTarget() !== "dev") {
  console.error("Refusing acceptance: USE_PRODUCTION_DB or production NODE_ENV would use production Mongo.");
  process.exit(1);
}

let memoryServer = null;
async function ensureDevMongo() {
  const uri = resolveAppMongoUri();
  if (uri) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
      await mongoose.connection.db.admin().command({ ping: 1 });
      return { uri, started: false };
    } catch {
      await mongoose.disconnect().catch(() => {});
    }
  }
  memoryServer = await MongoMemoryServer.create();
  const nextUri = memoryServer.getUri("production");
  process.env.MONGODB_URI_DEV = nextUri;
  await mongoose.connect(nextUri);
  return { uri: nextUri, started: true };
}

const mongo = await ensureDevMongo();
resetSharedDatasetStore();

const actor = fixtureActor({
  userId: "canvas-sync-acceptance",
  clientId: "cli-canvas-accept",
  timezone: "Asia/Kathmandu",
});
const clientId = actor.clientId;
const projectId = "acceptance-dashboard-1";

resetClientContextStore();
resetClientIntentBus();
resetWorkspaceClientHosts();

let revision = 1;
const blocksByPage = { "welcome:welcome": [] };
const tabs = [{ id: "welcome", name: "Welcome" }];

registerWorkspaceClientHost({
  clientId,
  read: () => ({ projectId, tabId: "welcome:welcome", revision, dirty: false }),
  applyChart: () => ({ ok: true }),
  applyWorkspaceMutation: ({ mutation, expectedRevision }) => {
    const applied = applyPersistedWorkspaceMutationState(
      { pageId: "welcome:welcome", revision, dirty: false, cleanBefore: true, blocksByPage, tabs },
      mutation,
      expectedRevision,
    );
    if (!applied.ok) return applied;
    Object.assign(blocksByPage, applied.state.blocksByPage);
    revision = applied.state.revision;
    return applied;
  },
});

noteLiveClient({ userId: actor.userId, clientId });
putClientContext({
  userId: actor.userId,
  clientId,
  context: { clientId, projectId, tabId: "welcome", revision },
});

async function drainClientIntents() {
  const queued = listPendingClientIntents({ userId: actor.userId, clientId });
  for (const intent of queued) {
    const result = await applyBrowserIntent(intent, { clientId });
    acknowledgeClientIntent({
      userId: actor.userId,
      clientId,
      operationId: intent.operationId,
      applied: result.applied,
      readback: result.readback,
    });
  }
}

let draining = true;
const pump = (async () => {
  while (draining) {
    await drainClientIntents();
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
})();

const report = {
  at: new Date().toISOString(),
  mongoTarget: mongoDatabaseTarget(),
  mongoStartedInProcess: mongo.started,
  steps: [],
};

const sixHour = await executeDataCapability({
  actor,
  capabilityId: "research.rank_markets",
  commandId: "accept-rank-6h",
  args: { venue: "both", windowHours: 6, limit: 5, timeZone: "Asia/Kathmandu" },
});
report.steps.push({
  step: "six_hour_rank",
  status: sixHour.status,
  errorCode: sixHour.errorCode || null,
  limitations: sixHour.data?.limitations?.length || 0,
});

const kalshiFixturePage = {
  markets: [
    { ticker: "KXTEST1", yes_sub_title: "Kalshi acceptance A", volume_24h_fp: "12500", volume_fp: "25000", status: "open" },
    { ticker: "KXTEST2", yes_sub_title: "Kalshi acceptance B", volume_24h_fp: "9900", volume_fp: "18000", status: "open" },
    { ticker: "KXTEST3", yes_sub_title: "Kalshi acceptance C", volume_24h_fp: "8700", volume_fp: "16000", status: "open" },
    { ticker: "KXTEST4", yes_sub_title: "Kalshi acceptance D", volume_24h_fp: "7600", volume_fp: "15000", status: "open" },
    { ticker: "KXTEST5", yes_sub_title: "Kalshi acceptance E", volume_24h_fp: "6500", volume_fp: "14000", status: "open" },
  ],
  cursor: "",
};

const venues = [];
for (const venue of ["polymarket", "kalshi"]) {
  let ranked = await executeDataCapability({
    actor,
    capabilityId: "research.rank_markets",
    commandId: `accept-rank-24h-${venue}`,
    args: { venue, windowHours: 24, limit: 5, timeZone: "Asia/Kathmandu" },
  });
  if (venue === "kalshi" && ranked.status === "error") {
    report.steps.push({
      step: "kalshi_live_rate_limited",
      status: ranked.status,
      warnings: ranked.data?.warnings || [],
    });
    ranked = await executeDataCapability(
      {
        actor,
        capabilityId: "research.rank_markets",
        commandId: `accept-rank-24h-${venue}-fixture`,
        args: { venue, windowHours: 24, limit: 5, timeZone: "Asia/Kathmandu" },
      },
      { fetchJson: async () => kalshiFixturePage },
    );
    report.steps.push({ step: "kalshi_fixture_fallback", status: ranked.status, usedFixture: true });
  }
  const block = [...(ranked.data?.exact || []), ...(ranked.data?.qualifiedAlternatives || [])][0];
  if (block) venues.push(block);
  report.steps.push({
    step: `twenty_four_hour_rank_${venue}`,
    status: ranked.status,
    venue: block
      ? {
          venue: block.venue,
          datasetId: block.datasetId || null,
          rowCount: block.rowCount || block.rows?.length || 0,
          unit: block.unit,
          qualified: Boolean(block.qualified),
          coverage: block.coverage?.note || "",
        }
      : null,
  });
}

const workspace = createMemoryWorkspaceStore();
const created = await run(workspace, "workspace.create", { name: "Acceptance board", projectId }, {
  actor,
  projectId,
});
revision = created.revision || revision;
putClientContext({
  userId: actor.userId,
  clientId,
  context: { clientId, projectId, tabId: "welcome", revision },
});

const sheetResults = [];
for (const venueBlock of venues.slice(0, 2)) {
  if (!venueBlock?.datasetId) continue;
  const sheet = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: `accept-sheet-${venueBlock.venue}`,
      idempotencyKey: `accept-sheet-${venueBlock.venue}`,
      capabilityId: "sheets.create",
      actor,
      target: { kind: "workspace", projectId },
      expectedRevision: await latestRevision(workspace, projectId),
      args: {
        title: venueBlock.venue === "kalshi" ? "Kalshi 24h volume (contracts)" : "Polymarket 24h volume (USD)",
        datasetId: venueBlock.datasetId,
      },
    },
    workspace,
  );
  sheetResults.push({
    venue: venueBlock.venue,
    status: sheet.status,
    rowCount: sheet.data?.rowCount,
    clientApplied: sheet.data?.clientApplied,
    clientReadback: sheet.data?.clientReadback,
  });
  if (sheet.revision) revision = sheet.revision;
  await drainClientIntents();
}

const chartResults = [];
for (const sheet of sheetResults) {
  const saved = await workspace.get(projectId);
  const block = Object.values(saved.document.blocks)
    .flat()
    .find((row) => row.type === "sheet" && row.title?.toLowerCase().includes(sheet.venue));
  if (!block) continue;
  const chart = await executeWorkspaceCommand(
    {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      commandId: `accept-chart-${sheet.venue}`,
      idempotencyKey: `accept-chart-${sheet.venue}`,
      capabilityId: "charts.create",
      actor,
      target: { kind: "workspace", projectId },
      expectedRevision: await latestRevision(workspace, projectId),
      args: { type: "bar", sheetId: block.id, title: `${sheet.venue} top volume` },
    },
    workspace,
  );
  chartResults.push({
    venue: sheet.venue,
    status: chart.status,
    clientApplied: chart.data?.clientApplied,
  });
  await drainClientIntents();
}

draining = false;
await pump;

const visibleBlocks = blocksByPage["welcome:welcome"] || [];
report.steps.push({ step: "sheets", results: sheetResults });
report.steps.push({ step: "charts", results: chartResults });
report.visible = {
  blockCount: visibleBlocks.length,
  sheets: visibleBlocks.filter((b) => b.type === "sheet").map((b) => ({ id: b.id, title: b.title, rows: b.records?.length || 0 })),
  charts: visibleBlocks.filter((b) => b.type === "chart").map((b) => ({ id: b.id, title: b.title })),
  revision,
};
report.persisted = {
  projectId,
  revision: (await workspace.get(projectId))?.revision,
  blocks: Object.values((await workspace.get(projectId))?.document?.blocks || {}).flat().length,
};

const expectedSheets = Math.min(2, venues.filter((row) => row?.datasetId).length);
const ok =
  visibleBlocks.filter((b) => b.type === "sheet").length >= expectedSheets &&
  expectedSheets >= 2 &&
  visibleBlocks.every((b) => (b.type !== "sheet" || (b.records?.length || 0) > 0)) &&
  sheetResults.every((row) => row.status === "success" && row.clientApplied && row.rowCount > 0);

report.pass = ok;
const outPath = process.env.CANVAS_SYNC_ACCEPTANCE_JSON || "";
if (outPath) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(outPath, JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report, null, 2));
await mongoose.disconnect().catch(() => {});
if (memoryServer) await memoryServer.stop();
process.exit(ok ? 0 : 1);