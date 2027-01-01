/**
 * Dashboard research is complete only when requested native output exists.
 * A successful rank with an empty canvas is not completion.
 */

const CHAT_ONLY = /\b(chat only|just tell me|don't (put|place|change|update)|do not (put|place|change|update)|without (changing|touching|updating) the dashboard|read[- ]only)\b/i;
const WANTS_SHEET = /\b(sheet|table|populated|dashboard|place|show)\b/i;
const WANTS_CHART = /\b(chart|plot|graph|visuali[sz]e|treemap)\b/i;

export function requestIsChatOnly(userText) {
  return CHAT_ONLY.test(String(userText || ""));
}

const DASHBOARD_FAMILIES = new Set(["workspace", "tabs", "sheets", "charts", "text", "blocks", "layout"]);
const OPEN_TAB_FAMILIES = new Set(["sheets", "charts", "text", "blocks"]);

function storedOpenTabId(tabId) {
  const raw = String(tabId || "").trim();
  return raw.startsWith("welcome:") ? raw.slice("welcome:".length) : raw;
}

export function bindOpenDashboardArgs(capabilityId, args, context) {
  const next = { ...(args || {}) };
  const family = String(capabilityId || "").split(".")[0];
  if (!DASHBOARD_FAMILIES.has(family) && capabilityId !== "workspace.read" && capabilityId !== "workspace.open") {
    return next;
  }
  if (!next.projectId && context?.projectId) next.projectId = context.projectId;
  const openTab = storedOpenTabId(context?.tabId);
  if (openTab && OPEN_TAB_FAMILIES.has(family)) next.tabId = openTab;
  else if (!next.tabId && openTab) next.tabId = openTab;
  if (!next.chartId && context?.chartId && String(capabilityId || "").startsWith("charts.")) next.chartId = context.chartId;
  if (!next.sheetId && context?.sheetId && String(capabilityId || "").startsWith("sheets.")) next.sheetId = context.sheetId;
  return next;
}

export function dashboardOutputRequest(userText, context = null) {
  const text = String(userText || "");
  if (requestIsChatOnly(text)) return { sheet: false, chart: false, chatOnly: true };
  const dashboard = /\b(dashboard|sheet|chart|plot|populate|place|build)\b/i.test(text);
  const wantsDashboard = /\b(dashboard|build it|on this dashboard)\b/i.test(text);
  const investigation = Boolean(context?.projectId) && /\b(investigate|investigation|research|headline|headlines|anomaly|compare)\b/i.test(text);
  return {
    sheet: (dashboard && (WANTS_SHEET.test(text) || WANTS_CHART.test(text) || wantsDashboard)) || investigation,
    chart: (dashboard && (WANTS_CHART.test(text) || wantsDashboard || WANTS_SHEET.test(text))) || investigation,
    chatOnly: false,
  };
}

export function receiptsHavePopulatedSheet(receipts = []) {
  return (receipts || []).some(
    (row) =>
      row?.capabilityId === "sheets.create" &&
      (row.status === "success" || row.status === "partial") &&
      Number(row?.data?.rowCount || 0) > 0,
  );
}

export function receiptsHaveVisibleSheet(receipts = []) {
  return (receipts || []).some(
    (row) =>
      row?.capabilityId === "sheets.create" &&
      row.status === "success" &&
      Number(row?.data?.rowCount || 0) > 0 &&
      row?.data?.clientApplied === true,
  );
}

export function receiptsHaveChart(receipts = []) {
  return (receipts || []).some((row) => {
    if (row?.capabilityId === "charts.create" && row.status === "success") return true;
    return row?.capabilityId === "sheets.create" && Array.isArray(row?.data?.chartIds) && row.data.chartIds.length > 0;
  });
}

export function receiptsHaveVisibleChart(receipts = []) {
  return (receipts || []).some((row) => {
    if (row?.capabilityId === "charts.create" && row.status === "success" && row?.data?.clientApplied === true) return true;
    return (
      row?.capabilityId === "sheets.create" &&
      row.status === "success" &&
      row?.data?.clientApplied === true &&
      Array.isArray(row?.data?.chartIds) &&
      row.data.chartIds.length > 0
    );
  });
}

export function placementVisibility(receipts = []) {
  const sheets = (receipts || []).filter((row) => row?.capabilityId === "sheets.create");
  if (!sheets.length) return { researched: receipts.length > 0, persisted: false, visible: false };
  const persisted = sheets.some((row) => (row.status === "success" || row.status === "partial") && Number(row?.data?.rowCount || 0) > 0);
  const visible = sheets.some((row) => row.status === "success" && row?.data?.clientApplied === true && Number(row?.data?.rowCount || 0) > 0);
  return { researched: true, persisted, visible };
}

export function firstReferencedMarket(userText, receipts = []) {
  if (!/\b(first|1st)\b[\s\S]{0,40}\bmarket\b/i.test(String(userText || ""))) return null;
  for (const receipt of [...(receipts || [])].reverse()) {
    const rows = receipt?.data?.exact?.[0]?.rows
      || receipt?.data?.qualifiedAlternatives?.[0]?.rows
      || receipt?.data?.rows
      || receipt?.data?.previewRows
      || [];
    const list = Array.isArray(rows) ? rows : [];
    const ranked = list.some((item) => item && item.rank != null && item.rank !== "")
      ? [...list].sort((a, b) => Number(a?.rank) - Number(b?.rank))
      : list;
    const row = ranked[0] || null;
    if (!row) continue;
    return {
      venue: row.venue || receipt?.data?.exact?.[0]?.venue || "",
      marketId: row.conditionId || row.marketId || row.ticker || "",
      title: row.question || row.title || row.ticker || "",
      datasetId: receipt?.data?.exact?.[0]?.datasetId || receipt?.data?.datasetId || "",
    };
  }
  return null;
}

export function missingDashboardOutputs({ userText, context, receipts, datasets } = {}) {
  const request = dashboardOutputRequest(userText, context);
  if (request.chatOnly) return null;
  if (!request.sheet && !request.chart) return null;
  const projectId = String(context?.projectId || "").trim();
  if (!projectId) return null;
  const datasetId = (datasets || []).map((row) => row.datasetId || row).find(Boolean) || "";
  if (!datasetId) return null;
  const needSheet = request.sheet && !receiptsHavePopulatedSheet(receipts);
  const needChart = request.chart && !receiptsHaveChart(receipts);
  const visibility = placementVisibility(receipts);
  if (!needSheet && !needChart) return null;
  return {
    projectId,
    tabId: storedOpenTabId(context?.tabId),
    datasetId,
    needSheet,
    needChart,
    instruction: [
      `The owned dataset ${datasetId} is ready.`,
      needSheet ? `Create a populated sheet on project ${projectId} with sheets.create, datasetId ${datasetId}, and placeCharts true.` : "",
      needChart && !needSheet ? "Create a native chart from that populated sheet." : "",
      "Do not ask permission to place the requested dashboard output. Do not ask for a row count when a default ranking limit already exists. A successful rank with an empty canvas is not completion.",
      visibility.persisted && !visibility.visible
        ? "A sheet may already be saved. Do not create a duplicate. Report that placement is not confirmed visible."
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    visibility,
  };
}
