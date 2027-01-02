import { createHash } from "node:crypto";
import { emptyWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";
import { executeWorkspaceCommand } from "../workspace/executor.js";
import { getPlatformWorkspaceStore } from "../platform/stores.js";
import { getSharedDatasetStore, hashRows, newDatasetId } from "../data/datasetStore.js";
import { schemaFromRows } from "../data/missing.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { deliverWorkspaceMutation } from "../workspace/clientSync.js";
import { PULSE_CAPS } from "./config.js";
import { acquirePulseObservations } from "./acquire.js";
import { selectFindings } from "./candidates.js";
import {
  choosePulseInvestigations,
  investigateCrossVenue,
  investigateMarketAnomaly,
  ensureNewsChartMarker,
  investigatePulseNewsItem,
} from "../research/methods.js";
import { describePreferences, preferencesArePersonalized } from "./preferences.js";
import { formatBriefingWindow, resolveBriefingWindow } from "./window.js";
import { synthesizePulseFindings } from "./synthesize.js";
import {
  formatCoverageLines,
  presentPulseWorkspace,
  pulseBodyTheme,
  pulseHeadingTheme,
} from "./presentation.js";
import {
  claimPulseBriefing,
  claimPulseProjectId,
  clearPulseRunLive,
  latestPulseBriefing,
  readPulseBriefing,
  loadPulsePreferences,
  loadPulseVisit,
  prunePulseBriefings,
  savePulseVisit,
  updatePulseBriefing,
} from "./store.js";
import { releasePulseAllowance, reservePulseAllowance, settlePulseAllowance } from "./credits.js";

function workspaceCommand(actor, capabilityId, args, extra = {}) {
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    commandId: extra.commandId || `pulse-${capabilityId}-${Date.now()}`,
    idempotencyKey: extra.idempotencyKey || pulseCommandKey(`pulse-${capabilityId}`, extra.commandId || Date.now()),
    capabilityId,
    actor,
    target: { kind: "workspace", projectId: extra.projectId },
    expectedRevision: extra.expectedRevision,
    args: { ...args, projectId: extra.projectId },
  };
}

async function executePulseWorkspaceCommand(store, actor, capabilityId, args, extra = {}) {
  let revision = extra.expectedRevision;
  let result = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    result = await executeWorkspaceCommand(
      workspaceCommand(actor, capabilityId, args, { ...extra, expectedRevision: revision }),
      store,
    );
    if (result?.errorCode !== "REVISION_CONFLICT") return result;
    const latest = await store.get(extra.projectId);
    revision = result.revision || latest?.revision || revision;
  }
  return result;
}

function workspaceSaved(result) {
  return result?.status === "success" || result?.status === "partial";
}

function venueLabel(venue) {
  const value = String(venue || "").trim().toLowerCase();
  if (value === "polymarket") return "Polymarket";
  if (value === "kalshi") return "Kalshi";
  return String(venue || "").trim();
}

async function ownedPulseProject(store, actor, projectId) {
  if (!projectId) return null;
  const row = await store.get(projectId);
  if (!row || String(row.userId) !== String(actor.userId)) return null;
  return row;
}

export function pulseEnabled(env = process.env) {
  if (String(env.NODE_ENV || "") === "production" && String(env.JARVIS_PULSE_ENABLED || "") !== "1") return false;
  if (String(env.JARVIS_PULSE_ENABLED || "").trim() === "0") return false;
  return true;
}

export function pulseIdempotencyKey(userId, generation) {
  return `pulse:${userId}:${generation}`;
}

export function pulseCommandKey(base, suffix) {
  const raw = `${base}:${suffix}`;
  if (raw.length <= 160) return raw;
  const digest = createHash("sha256").update(raw).digest("hex").slice(0, 24);
  return `${String(base).slice(0, 80)}:${digest}`.slice(0, 160);
}

async function ensurePulseProject(store, actor, visit) {
  if (visit.pulseProjectId) {
    const row = await store.get(visit.pulseProjectId);
    if (row && row.userId === actor.userId) {
      const tabs = Array.isArray(row.document?.tabs) ? row.document.tabs : [];
      const onlyWelcome = tabs.length === 1 && tabs[0]?.id === "welcome";
      if (row.document?.welcome_removed && onlyWelcome && typeof store.replace === "function") {
        const next = { ...row.document, welcome_removed: false };
        try {
          return await store.replace(row.projectId, row.revision, next, { capabilityId: "pulse.landing" });
        } catch {
          return row;
        }
      }
      return row;
    }
  }
  const document = emptyWorkspaceDashboard();
  document.name = "Jarvis Pulse";
  document.welcome_removed = false;
  const inserted = await store.insert({ actor, document });
  const claimedId = await claimPulseProjectId(actor.userId, inserted.projectId);
  if (claimedId && claimedId !== inserted.projectId) {
    const existing = await store.get(claimedId);
    if (existing && existing.userId === actor.userId) return existing;
  }
  return inserted;
}

async function persistFindingDataset(actor, finding) {
  const rows = Array.isArray(finding.rows) ? finding.rows : [];
  if (!rows.length) return "";
  if (finding.datasetRefs?.[0] && finding.kind === "volume_snapshot") return finding.datasetRefs[0];
  const store = getSharedDatasetStore();
  const record = await store.put({
    datasetId: newDatasetId(),
    userId: String(actor.userId),
    catalogId: finding.kind === "breaking_news" ? "lychee.newsPulse" : finding.venue === "kalshi" ? "kalshiLive.markets" : "polymarket.listMarkets",
    revision: 1,
    rows,
    schema: schemaFromRows(rows),
    complete: finding.completeness !== "incomplete",
    incomplete: finding.completeness === "incomplete",
    warnings: [finding.uncertainty, finding.snapshotLabel].filter(Boolean),
    sources: (finding.sourceIds || []).map((sourceId) => ({ sourceId })),
    hash: hashRows(rows),
    query: {
      kind: finding.kind,
      metric: finding.metric,
      windowStart: finding.windowStart,
      windowEnd: finding.windowEnd,
      snapshotLabel: finding.snapshotLabel || "",
    },
    provenance: {
      kind: "jarvis.pulse",
      findingId: finding.id,
      metric: finding.metric,
      units: finding.units,
    },
  });
  return record.datasetId;
}

export async function resolvePulseLanding({ actor, searchParams = {}, deps = {} } = {}) {
  if (!pulseEnabled()) {
    return { mode: "disabled", destination: "dashboard" };
  }
  const visit = deps.visit || (await loadPulseVisit(actor.userId));
  const workspaceParam = String(searchParams.workspace || searchParams.project || "");
  const explicitOther =
    searchParams.terminal ||
    searchParams.surface ||
    searchParams.share ||
    searchParams.demo ||
    searchParams.runYourselfFork ||
    (workspaceParam && visit.pulseProjectId && workspaceParam !== String(visit.pulseProjectId));
  if (explicitOther) return { mode: "deep_link", destination: "dashboard" };

  const prefs = deps.preferences || (await loadPulsePreferences(actor.userId));
  if (!prefs.enabled || prefs.defaultLanding === "projects") {
    return { mode: "opt_out", destination: "projects", preferences: prefs, queries: 0, charges: 0 };
  }

  const store = deps.workspaceStore || (await getPlatformWorkspaceStore());
  const project = await ensurePulseProject(store, actor, visit);
  const activePreview = deps.briefing === undefined ? await latestPulseBriefing(actor.userId) : deps.briefing;
  if (project?.projectId && activePreview?.coverage) {
    await presentPulseWorkspace({
      store,
      actor,
      projectId: project.projectId,
      tabId: activePreview.tabId || "",
      coverage: activePreview.coverage,
      window: activePreview.window,
      findings: activePreview.findings,
      timezone: actor?.timezone || "UTC",
    }).catch(() => {});
  }
  if (workspaceParam && workspaceParam !== String(project.projectId)) {
    return { mode: "deep_link", destination: "dashboard" };
  }
  const window = resolveBriefingWindow({
    now: deps.now || new Date(),
    lastInteractiveAt: visit.lastInteractiveAt,
    lastBriefingAt: visit.lastBriefingViewedAt,
  });
  const active = deps.briefing === undefined ? await latestPulseBriefing(actor.userId) : deps.briefing;
  const sessionMs = 30 * 60 * 1000;
  const recent =
    visit.lastInteractiveAt && Date.now() - new Date(visit.lastInteractiveAt).getTime() < sessionMs;
  const preferenceChanged = Boolean(active) && Number(active.preferenceVersion) !== Number(prefs.version);
  const resume =
    Boolean(active) &&
    String(active.projectId) === String(project.projectId) &&
    !preferenceChanged &&
    (active.status === "running" ||
      active.status === "pending" ||
      ((active.status === "complete" || active.status === "partial") && recent));
  const latestGeneration = Math.max(Number(visit.currentGeneration || 0), Number(active?.generation || 0));
  const generation = resume ? active.generation : latestGeneration + 1;

  return {
    mode: visit.lastInteractiveAt ? "returning" : "first_visit",
    destination: "pulse",
    projectId: project.projectId,
    revision: project.revision,
    preferences: prefs,
    window: resume && active?.window ? active.window : window,
    generation,
    resume: Boolean(resume),
    greeting:
      resume && (active?.status === "complete" || active?.status === "partial" || active?.status === "empty")
        ? active.greeting || "Briefing is on the canvas."
        : visit.lastInteractiveAt
          ? `Welcome back. Checking what changed in ${window.label}.`
          : `Hello. Checking what happened in ${window.label}.`,
    personalized: preferencesArePersonalized(prefs),
    preferenceSummary: describePreferences(prefs),
  };
}

export async function runPulseBriefing({ actor, projectId, generation, deps = {} } = {}) {
  const prefs = deps.preferences || (await loadPulsePreferences(actor.userId));
  if (!prefs.enabled || prefs.defaultLanding === "projects") {
    return { status: "skipped", reason: "opt_out", queries: 0, charges: 0 };
  }
  const store = deps.workspaceStore || (await getPlatformWorkspaceStore());
  const owned = await ownedPulseProject(store, actor, projectId);
  if (!owned && deps.claim !== false) {
    return { status: "permission_required", reason: "project_denied", queries: 0, charges: 0 };
  }
  const visit = deps.visit || (await loadPulseVisit(actor.userId));
  const window = resolveBriefingWindow({
    now: deps.now || new Date(),
    lastInteractiveAt: visit.lastInteractiveAt,
    lastBriefingAt: visit.lastBriefingViewedAt,
  });
  const key = pulseIdempotencyKey(actor.userId, generation);
  const commandBase = `${key}:${projectId}`;
  const claim = deps.claim === false
    ? { claimed: true, briefing: { _id: "fixture", generation, projectId, status: "running" } }
    : await claimPulseBriefing({
        userId: actor.userId,
        generation,
        projectId,
        idempotencyKey: key,
        window,
        preferenceVersion: prefs.version,
      });
  if (claim.mismatch) {
    return { status: "error", reason: "idempotency_payload_mismatch", errorCode: "IDEMPOTENCY_PAYLOAD_MISMATCH", replay: true, briefing: claim.briefing, window };
  }
  if (!claim.claimed) {
    return { status: claim.briefing?.status || "running", replay: true, briefing: claim.briefing, window };
  }
  const liveToken = claim.briefing?.claimedAt ? new Date(claim.briefing.claimedAt).toISOString() : "";
  const heartbeat = async () => {
    if (!deps.skipPersist && claim.briefing?._id) {
      await updatePulseBriefing(claim.briefing._id, { heartbeatAt: new Date() }).catch(() => {});
    }
  };
  const assertClaimCurrent = async () => {
    if (deps.skipPersist || !claim.briefing?._id) return;
    const latest = await readPulseBriefing(claim.briefing._id);
    const latestToken = latest?.claimedAt ? new Date(latest.claimedAt).toISOString() : "";
    if (!latest || String(latest._id) !== String(claim.briefing._id) || latestToken !== liveToken || latest.status !== "running") {
      const error = new Error("Pulse briefing claim was superseded.");
      error.code = "CLAIM_SUPERSEDED";
      throw error;
    }
  };

  const skipCredits = deps.skipCredits === true || deps.claim === false;
  let reserved = { ok: true, skipped: true, credits: 0 };
  let creditOperationId = key;
  try {
  reserved = await reservePulseAllowance({
    actor,
    operationId: creditOperationId,
    idempotencyKey: key,
    deps: { ...deps, skipCredits },
  });
  if (!reserved.ok && reserved.code === "RESERVATION_RELEASED") {
    creditOperationId = `${key}:retry:${Date.now()}`;
    reserved = await reservePulseAllowance({
      actor,
      operationId: creditOperationId,
      idempotencyKey: creditOperationId,
      deps: { ...deps, skipCredits },
    });
  }
  if (!reserved.ok) {
    await updatePulseBriefing(claim.briefing._id, { status: "failed", lastError: reserved.code || "budget_exhausted" });
    return { status: "budget_exhausted", reason: reserved.code, queries: 0, charges: 0, window };
  }

  await heartbeat();
  await assertClaimCurrent();
  let revision = owned?.revision || (await store.get(projectId))?.revision || 1;
  const latestDoc = (await store.get(projectId))?.document;
  const existingBlocks = Object.values(latestDoc?.blocks || {}).flat();
  let targetTabId = String(latestDoc?.active_tab_id || "");
  if (existingBlocks.length) {
    const tab = await executePulseWorkspaceCommand(
      store,
      actor,
      "tabs.create",
      { name: `Briefing ${generation}`, active: true },
      { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, `tab:${generation}`) },
    );
    if (!workspaceSaved(tab)) {
      throw new Error(tab?.explanation || "Pulse briefing tab was not saved.");
    }
    revision = tab.revision || revision;
    targetTabId = String(tab?.data?.tab?.id || targetTabId);
  }
  if (!targetTabId) {
    targetTabId = String((await store.get(projectId))?.document?.active_tab_id || "");
  }
  if (!deps.skipPersist && claim.briefing?._id) {
    await updatePulseBriefing(claim.briefing._id, { tabId: targetTabId }).catch(() => {});
  }
  const heading = await executePulseWorkspaceCommand(
    store,
    actor,
    "text.create",
    {
      tabId: targetTabId,
      title: "Jarvis Pulse",
      body: formatBriefingWindow(window, actor?.timezone || "UTC"),
      textVariant: "heading",
      textTheme: pulseHeadingTheme(),
    },
    { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, "heading") },
  );
  if (!workspaceSaved(heading)) {
    throw new Error(heading?.explanation || "Pulse heading was not saved.");
  }
  revision = heading.revision || revision;
  await heartbeat();

  const observations = await acquirePulseObservations({ window, prefs, actor, deps });
  await assertClaimCurrent();
  await heartbeat();
  const shortlist = selectFindings(observations.candidates, {
    prefs,
    personalized: preferencesArePersonalized(prefs),
    max: Math.max(PULSE_CAPS.maxFindings, 8),
  });
  let findings = shortlist;
  const investigated = [];
  if (!Array.isArray(deps.fixtureCandidates) && deps.skipResearch !== true) {
    const choices = await choosePulseInvestigations({
      shortlist,
      coverage: observations.coverage,
      window,
      prefs,
      deps: { ...deps, skipSynthesis: deps.skipSynthesis === true },
    });
    for (const choice of choices) {
      const candidate = shortlist.find((row) => row.id === choice.candidateId) || observations.candidates.find((row) => row.id === choice.candidateId);
      if (!candidate) continue;
      await heartbeat();
      await assertClaimCurrent();
      let result = null;
      if (choice.playbookId === "news-to-market-impact") {
        const item = {
          headline: candidate.title,
          source: candidate.rows?.[0]?.source || "News",
          t: candidate.timestamp,
          url: candidate.rows?.[0]?.url || "",
          demo: false,
          markets: (candidate.rows || []).map((row) => ({
            venue: row.venue || candidate.venue,
            title: row.market || candidate.title,
            condition_id: row.condition_id || row.conditionId || candidate.marketId,
            ticker: row.ticker || (candidate.venue === "kalshi" ? candidate.marketId : ""),
            price: row.price ?? candidate.measuredValue,
            price_change: row.price_change == null || row.price_change === "" || !Number.isFinite(Number(row.price_change)) ? "" : row.price_change,
            price_change_window: row.price_change_window || "",
            price_as_of: row.price_as_of || "",
          })),
        };
        result = await investigatePulseNewsItem({
          actor,
          window,
          item,
          projectId,
          tabId: targetTabId,
          deps: { ...deps, workspaceStore: store, place: true },
        });
      } else if (choice.playbookId === "market-anomaly-investigation") {
        result = await investigateMarketAnomaly({
          actor,
          window,
          market: {
            venue: candidate.venue,
            marketId: candidate.marketId,
            ticker: candidate.venue === "kalshi" ? candidate.marketId : "",
            conditionId: candidate.venue === "polymarket" ? candidate.marketId : "",
            title: candidate.title,
          },
          projectId,
          tabId: targetTabId,
          deps: { ...deps, workspaceStore: store, place: true, requireUnusual: true },
        });
      } else if (choice.playbookId === "cross-venue-investigation") {
        result = await investigateCrossVenue({
          actor,
          kalshiRows: (observations.rankedRows || []).filter((row) => row.venue === "kalshi" || row.ticker),
          polyRows: (observations.rankedRows || []).filter((row) => row.venue === "polymarket" || row.conditionId),
          projectId,
          tabId: targetTabId,
          deps: { ...deps, workspaceStore: store, place: true },
        });
      }
      if (result?.findings?.length) {
        investigated.push(...result.findings);
        if (result.coverage) observations.coverage[choice.playbookId] = result.coverage;
      }
    }
    if (investigated.length) findings = investigated.slice(0, PULSE_CAPS.maxFindings);
    else findings = shortlist.filter((row) => row.kind !== "volume_snapshot" && row.metric !== "volume_24h_snapshot").slice(0, PULSE_CAPS.maxFindings);
  }
  const synthesis = await synthesizePulseFindings({
    findings,
    coverage: observations.coverage,
    window,
    prefs,
    deps: { ...deps, skipSynthesis: deps.skipSynthesis === true || deps.claim === false },
  });
  const synthesisNote = await executePulseWorkspaceCommand(
    store,
    actor,
    "text.create",
    {
      tabId: targetTabId,
      title: "What stands out",
      body: synthesis.text,
      textVariant: "paragraph",
      textTheme: pulseBodyTheme(),
    },
    { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, "synthesis") },
  );
  if (workspaceSaved(synthesisNote)) revision = synthesisNote.revision || revision;
  const coverageLines = formatCoverageLines(observations.coverage);
  if (coverageLines.length) {
    const coverageNote = await executePulseWorkspaceCommand(
      store,
      actor,
      "text.create",
      { tabId: targetTabId, title: "Source coverage", body: coverageLines.join("\n"), textTheme: pulseBodyTheme() },
      { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, "coverage") },
    );
    if (workspaceSaved(coverageNote)) revision = coverageNote.revision || revision;
  }
  if (!findings.length) {
    const emptyNote = await executePulseWorkspaceCommand(
      store,
      actor,
      "text.create",
      {
        tabId: targetTabId,
        title: "No relevant changes",
        body: "No relevant changes in this window.",
      },
      { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, "empty") },
    );
    if (!workspaceSaved(emptyNote)) {
      throw new Error(emptyNote?.explanation || "Pulse empty-state note was not saved.");
    }
    revision = emptyNote.revision || revision;
  }

  const placed = [];
  const placedDatasets = new Map();
  for (const finding of findings) {
    const researchPlacement = Array.isArray(finding.placements)
      ? (finding.placements.find((row) => row.chartIds?.length) || finding.placements.find((row) => row.sheetId))
      : null;
    const datasetId = researchPlacement?.datasetId
      || (deps.skipPersist && !deps.persistDatasets ? "" : (finding.datasetRefs?.[0] || await persistFindingDataset(actor, finding)));
    const explain = await executePulseWorkspaceCommand(
      store,
      actor,
      "text.create",
      {
        tabId: targetTabId,
        title: finding.title,
        body: `${finding.reason}${finding.snapshotLabel ? ` ${finding.snapshotLabel}.` : ""}${finding.uncertainty ? ` ${finding.uncertainty}` : ""}`,
        textTheme: pulseBodyTheme(),
      },
      { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, `text:${finding.id}`) },
    );
    if (!workspaceSaved(explain)) {
      throw new Error(explain?.explanation || "Pulse finding text was not saved.");
    }
    revision = explain.revision || revision;
    let sheet = null;
    if (researchPlacement?.sheetId) {
      sheet = {
        status: researchPlacement.clientApplied === true ? "success" : "partial",
        data: researchPlacement,
        revision,
      };
    } else if (datasetId && placedDatasets.has(datasetId)) {
      sheet = placedDatasets.get(datasetId);
    } else if (datasetId) {
      sheet = await executePulseWorkspaceCommand(
        store,
        actor,
        "sheets.create",
        {
          tabId: targetTabId,
          title: finding.snapshotLabel
            ? `${venueLabel(finding.venue)} ${finding.snapshotLabel}`.trim()
            : `${venueLabel(finding.venue)} ${finding.title}`.trim(),
          datasetId,
          chartsFirst: finding.kind !== "volume_snapshot",
          placeCharts: finding.kind !== "volume_snapshot",
        },
        { projectId, expectedRevision: revision, idempotencyKey: pulseCommandKey(commandBase, `sheet:${datasetId}`) },
      );
      revision = sheet.revision || revision;
      placedDatasets.set(datasetId, sheet);
    }
    const sheetOk = sheet?.status === "success" || sheet?.status === "partial";
    placed.push({
      finding,
      datasetId,
      sheetId: sheetOk ? sheet?.data?.sheetId || "" : "",
      chartIds: sheetOk ? sheet?.data?.chartIds || [] : [],
      rowCount: sheetOk ? sheet?.data?.rowCount || 0 : 0,
      incomplete: Boolean(datasetId) && !(sheetOk && (sheet?.data?.rowCount || 0) > 0),
      clientApplied: sheet?.data?.clientApplied ?? null,
    });
    await heartbeat();
  }

  const watermarks = { ...(visit.coverageWatermarks || {}) };
  for (const [source, info] of Object.entries(observations.coverage || {})) {
    if (info?.ok) watermarks[source] = { asOf: info.asOf, source: info.source, label: info.label || "" };
  }

  const incomplete = placed.some((row) => row.incomplete);
  let canvasConfirmed = !actor?.clientId || placed.every((row) => !row.sheetId || row.clientApplied === true);
  const successfulSources = Object.values(observations.coverage || {}).filter((info) => info?.ok).length;
  const charges = reserved.skipped ? 0 : successfulSources > 0 && findings.length ? Math.min(PULSE_CAPS.automaticCreditAllowance, 1 + successfulSources) : 0;
  if (!reserved.skipped) {
    if (charges > 0) await settlePulseAllowance({ actor, operationId: creditOperationId, actualCredits: charges, credits: reserved.credits });
    else await releasePulseAllowance({ actor, operationId: creditOperationId, credits: reserved.credits, reason: "empty_or_failed" });
  }

  if (!deps.skipPersist || deps.workspaceStore) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await presentPulseWorkspace({
          store,
          actor,
          projectId,
          tabId: targetTabId,
          coverage: observations.coverage,
          window,
          findings,
          timezone: actor?.timezone || "UTC",
        });
        break;
      } catch {
        if (attempt === 1) break;
      }
    }
    for (const finding of findings) {
      if (finding?.metric !== "headline" && finding?.kind !== "breaking_news") continue;
      if (!finding.timestamp) continue;
      await ensureNewsChartMarker({
        actor,
        projectId,
        tabId: targetTabId,
        tradeDatasetId: (finding.datasetRefs || [])[1] || "",
        publishedAt: finding.timestamp,
        trades: { findings: [] },
        deps: { workspaceStore: store },
      });
    }
    if (actor?.clientId) {
      const presented = await store.get(projectId);
      const blockIds = ((presented?.document?.blocks || {})[targetTabId] || []).map((block) => block.id).filter(Boolean);
      if (presented?.document && blockIds.length) {
        await deliverWorkspaceMutation(
          { actor, commandId: `pulse-present-${generation}-${Date.now()}` },
          presented,
          { tabId: targetTabId, blockIds, activeTabId: targetTabId },
        ).catch(() => null);
      }
    }
    for (const finding of findings) {
      if ((finding?.metric !== "headline" && finding?.kind !== "breaking_news") || !finding.timestamp) continue;
      await ensureNewsChartMarker({
        actor,
        projectId,
        tabId: targetTabId,
        tradeDatasetId: (finding.datasetRefs || [])[1] || "",
        publishedAt: finding.timestamp,
        trades: { findings: [] },
        deps: { workspaceStore: store },
      });
    }
  }

  if (actor?.clientId && !canvasConfirmed && placed.some((row) => row.sheetId)) {
    const latest = await store.get(projectId);
    const sheetIds = placed.flatMap((row) => [row.sheetId, ...(row.chartIds || [])]).filter(Boolean);
    const savedIds = new Set(((latest?.document?.blocks || {})[targetTabId] || []).map((block) => String(block.id)));
    if (latest?.document && sheetIds.every((id) => savedIds.has(String(id)))) {
      const sync = await deliverWorkspaceMutation(
        { actor, commandId: `pulse-confirm-${generation}-${Date.now()}` },
        latest,
        { tabId: targetTabId, blockIds: sheetIds, activeTabId: targetTabId },
      );
      const readIds = new Set((sync.readback?.blocks || []).map((row) => String(row.blockId || row.id || "")));
      canvasConfirmed = Boolean(sync.ok) && sheetIds.every((id) => readIds.has(String(id)));
    }
  }

  for (const finding of findings) {
    if ((finding?.metric !== "headline" && finding?.kind !== "breaking_news") || !finding.timestamp) continue;
    await ensureNewsChartMarker({
      actor,
      projectId,
      tabId: targetTabId,
      tradeDatasetId: (finding.datasetRefs || [])[1] || "",
      publishedAt: finding.timestamp,
      trades: { findings: [] },
      deps: { workspaceStore: store },
    });
  }

  const unconfirmed = Boolean(actor?.clientId) && !canvasConfirmed && placed.some((row) => row.sheetId);
  const status = !findings.length ? "empty" : incomplete || unconfirmed ? "partial" : "complete";

  if (!deps.skipPersist) {
    await updatePulseBriefing(claim.briefing._id, {
      status,
      tabId: targetTabId,
      coverage: observations.coverage,
      findings: placed.map((row) => ({
        id: row.finding.id,
        title: row.finding.title,
        venue: row.finding.venue || "",
        marketId: row.finding.marketId || "",
        datasetId: row.datasetId,
        sheetId: row.sheetId,
        chartIds: row.chartIds,
        rowCount: row.rowCount,
        metric: row.finding.metric,
        snapshotLabel: row.finding.snapshotLabel || "",
        reason: row.finding.reason || "",
      })),
      completedAt: new Date(),
      greeting: findings.length
        ? unconfirmed
          ? `Found ${findings.length} supported development${findings.length === 1 ? "" : "s"}. Canvas placement is not confirmed yet.`
          : `Found ${findings.length} supported development${findings.length === 1 ? "" : "s"}.`
        : "No relevant changes in this window.",
    });
    await savePulseVisit(actor.userId, {
      pulseProjectId: projectId,
      currentGeneration: generation,
      coverageWatermarks: watermarks,
      lastCompletedBriefingId: String(claim.briefing._id),
    });
    await prunePulseBriefings(actor.userId, PULSE_CAPS.briefingRetention);
  }

  return {
    status,
    window,
    coverage: observations.coverage,
    findings: placed,
    charges,
    preferenceSummary: describePreferences(prefs),
    askPersonalize: !preferencesArePersonalized(prefs),
    personalizeChoices: findings.slice(0, 5).map((finding) => ({ title: finding.title, venue: finding.venue, category: finding.category })),
    followUps: synthesis.followUps?.length
      ? synthesis.followUps
      : findings.slice(0, 2).map((finding) => `Investigate ${finding.title}`),
    synthesis: synthesis.text,
  };
  } catch (error) {
    if (error?.code === "CLAIM_SUPERSEDED") {
      if (!reserved.skipped && reserved.credits) {
        await releasePulseAllowance({ actor, operationId: creditOperationId, credits: reserved.credits, reason: "claim_superseded" }).catch(() => {});
      }
      return { status: "running", replay: true, reason: "claim_superseded", window, charges: 0 };
    }
    if (!reserved.skipped && reserved.credits) {
      await releasePulseAllowance({ actor, operationId: creditOperationId, credits: reserved.credits, reason: "briefing_failed" }).catch(() => {});
    }
    if (!deps.skipPersist && claim.briefing?._id) {
      await updatePulseBriefing(claim.briefing._id, {
        status: "failed",
        lastError: String(error?.message || error).slice(0, 240),
        completedAt: new Date(),
      }).catch(() => {});
    }
    return { status: "failed", reason: "briefing_failed", error: String(error?.message || error), window, charges: 0 };
  } finally {
    if (deps.claim !== false) clearPulseRunLive(key, liveToken);
  }
}

export async function markPulseInteractive(userId, at = new Date()) {
  return savePulseVisit(userId, { lastInteractiveAt: at });
}

export async function markPulseBriefingViewed(userId, at = new Date()) {
  return savePulseVisit(userId, { lastBriefingViewedAt: at });
}

export { PULSE_CAPS };
