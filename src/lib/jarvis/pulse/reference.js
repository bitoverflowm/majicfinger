/** Resolve the market a Pulse follow-up refers to from the user's latest briefing. */

import { getSharedDatasetStore } from "../data/datasetStore.js";
import { orderSnapshotRows } from "./presentation.js";
import { latestCompletedPulseBriefing } from "./store.js";

const FIRST_MARKET = /\b(first|1st)\b[\s\S]{0,48}\bmarket\b/i;

export function pulseFollowUpAsksForFirstMarket(userText) {
  return FIRST_MARKET.test(String(userText || ""));
}

export function marketFromPulseRows(rows, fallback = {}) {
  const ordered = orderSnapshotRows(Array.isArray(rows) ? rows : []);
  const row = ordered.find((item) => Number(item?.rank) === 1) || ordered[0] || null;
  const marketId = String(row?.conditionId || row?.condition_id || row?.marketId || row?.ticker || fallback.marketId || "").trim();
  const title = String(row?.question || row?.title || fallback.title || "").trim();
  if (!marketId && !title) return null;
  return {
    venue: String(row?.venue || fallback.venue || "").trim(),
    marketId,
    title,
    datasetId: String(fallback.datasetId || "").trim(),
  };
}

export async function resolvePulseReferencedMarket({ actor, projectId, userText, deps = {} } = {}) {
  if (!pulseFollowUpAsksForFirstMarket(userText) || !actor?.userId) return null;
  const briefing = deps.briefing === undefined ? await latestCompletedPulseBriefing(actor.userId) : deps.briefing;
  if (!briefing || !["complete", "partial"].includes(String(briefing.status || ""))) return null;
  if (projectId && briefing.projectId && String(briefing.projectId) !== String(projectId)) return null;
  const finding = Array.isArray(briefing.findings) ? briefing.findings[0] : null;
  if (!finding) return null;
  const fallback = {
    venue: finding.venue || "",
    marketId: finding.marketId || "",
    title: finding.title || "",
    datasetId: finding.datasetId || "",
  };
  const looksResolved = fallback.venue === "kalshi"
    ? /^KX/i.test(fallback.marketId)
    : /^0x[a-f0-9]{16,}$/i.test(fallback.marketId);
  if (looksResolved && fallback.title) {
    return {
      venue: fallback.venue,
      marketId: fallback.marketId,
      title: fallback.title,
      datasetId: fallback.datasetId,
    };
  }
  if (!fallback.datasetId) return fallback.title ? { ...fallback, marketId: fallback.marketId } : null;
  try {
    const store = deps.datasetStore || getSharedDatasetStore();
    const owned = await store.requireOwned(actor, fallback.datasetId);
    if (!owned?.ok) return fallback.title ? fallback : null;
    const rows = await store.readRows(fallback.datasetId, { limit: 25 });
    return marketFromPulseRows(rows, fallback) || fallback;
  } catch {
    return fallback.title ? fallback : null;
  }
}

export function pulseBriefingContextText(briefing) {
  const findings = Array.isArray(briefing?.findings) ? briefing.findings.slice(0, 5) : [];
  if (!findings.length) return "";
  const lines = findings.map((finding, index) => {
    const rank = index + 1;
    const venue = finding.venue ? ` ${finding.venue}` : "";
    const id = finding.marketId ? ` id ${finding.marketId}` : "";
    const metric = finding.metric ? ` · ${finding.metric}` : "";
    return `${rank}. ${finding.title || "Market"}${venue}${id}${metric}`;
  });
  return `Previous Pulse briefing on this dashboard highlighted these markets:\n${lines.join("\n")}\nIf the user refers to the first market just highlighted, use the first listed market. Do not treat the ranking sheet as the selected market.`;
}
