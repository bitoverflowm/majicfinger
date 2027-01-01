/**
 * Typed active-client context. IDs, revision, and selection only.
 * Raw sheet rows and chart series values never enter this snapshot.
 */

export const JARVIS_CLIENT_CONTEXT_VERSION = 1;

const ID_KEYS = [
  "clientId",
  "route",
  "projectId",
  "tabId",
  "blockId",
  "chartId",
  "sheetId",
  "datasetId",
  "selectedSeries",
  "selectedLabel",
  "selectedField",
  "surface",
  "projectName",
  "tabName",
];

function clip(value, max = 160) {
  return String(value || "").trim().slice(0, max);
}

function clipId(value) {
  return clip(value, 120);
}

function finiteRevision(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function finiteTitleSize(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 200 ? n : null;
}

function terminalSelection(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const surface = clipId(input.surface);
  if (!surface) return null;
  const out = { surface };
  for (const key of ["marketId", "wallet", "categoryId", "projection", "selectedId", "feed", "tab"]) {
    if (input[key] != null && input[key] !== "") out[key] = clip(input[key], 160);
  }
  if (input.zoom != null && Number.isFinite(Number(input.zoom))) out.zoom = Number(input.zoom);
  if (Array.isArray(input.center) && input.center.length === 2) {
    const lng = Number(input.center[0]);
    const lat = Number(input.center[1]);
    if (Number.isFinite(lng) && Number.isFinite(lat)) out.center = [lng, lat];
  }
  return out;
}

export function emptyClientContext(clientId = "") {
  return {
    version: JARVIS_CLIENT_CONTEXT_VERSION,
    clientId: clipId(clientId),
    route: "",
    projectId: "",
    tabId: "",
    blockId: "",
    chartId: "",
    sheetId: "",
    datasetId: "",
    revision: null,
    dirty: false,
    selectedSeries: "",
    selectedLabel: "",
    selectedField: "",
    titleFontSize: null,
    surface: "",
    projectName: "",
    tabName: "",
    terminal: null,
    capturedAt: "",
  };
}

export function sanitizeClientContext(input = {}, { clientId } = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const next = emptyClientContext(clientId || source.clientId);
  for (const key of ID_KEYS) {
    if (key === "clientId") continue;
    next[key] = key === "route" ? clip(source[key], 240) : clipId(source[key]);
  }
  next.revision = finiteRevision(source.revision);
  next.titleFontSize = finiteTitleSize(source.titleFontSize);
  next.dirty = source.dirty === true;
  next.terminal = terminalSelection(source.terminal);
  next.capturedAt = clip(source.capturedAt, 40);
  if (next.blockId && !next.chartId && source.blockType === "chart") next.chartId = next.blockId;
  if (next.blockId && !next.sheetId && source.blockType === "sheet") next.sheetId = next.blockId;
  return next;
}

export function contextHasTarget(context) {
  const row = sanitizeClientContext(context);
  return Boolean(row.projectId || row.chartId || row.sheetId || row.surface || row.terminal);
}

export function publicContextChips(context) {
  const row = sanitizeClientContext(context);
  const chips = [];
  if (row.projectName || row.projectId) chips.push({ id: "project", label: row.projectName || "Current project" });
  if (row.tabName || row.tabId) chips.push({ id: "tab", label: row.tabName || (row.tabId === "welcome" || String(row.tabId).includes("welcome") ? "Welcome" : "Current tab") });
  if (row.chartId) chips.push({ id: "chart", label: row.selectedLabel || "Selected chart" });
  if (row.sheetId) chips.push({ id: "sheet", label: row.selectedLabel || "Selected sheet" });
  if (row.datasetId) chips.push({ id: "dataset", label: "Bound dataset" });
  if (row.surface) chips.push({ id: "surface", label: row.surface });
  if (row.dirty) chips.push({ id: "dirty", label: "Unsaved edits" });
  return chips;
}

const CONTEXT_EVENT = "lychee-jarvis-client-context";

let browserSnapshot = emptyClientContext();
const browserListeners = new Set();

export function readBrowserClientContext() {
  return sanitizeClientContext(browserSnapshot);
}

function semanticContextKey(context) {
  const row = sanitizeClientContext(context);
  return JSON.stringify({
    ...row,
    capturedAt: "",
  });
}

export function publishBrowserClientContext(partial = {}) {
  const next = sanitizeClientContext({
    ...browserSnapshot,
    ...partial,
    clientId: partial.clientId || browserSnapshot.clientId,
    capturedAt: browserSnapshot.capturedAt || "",
  });
  if (semanticContextKey(next) === semanticContextKey(browserSnapshot) && browserSnapshot.clientId) {
    return browserSnapshot;
  }
  browserSnapshot = sanitizeClientContext({
    ...next,
    capturedAt: new Date().toISOString(),
  });
  for (const listener of browserListeners) listener(browserSnapshot);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CONTEXT_EVENT, { detail: browserSnapshot }));
  }
  return browserSnapshot;
}

export function flushBrowserClientContext() {
  if (typeof window === "undefined") return readBrowserClientContext();
  window.dispatchEvent(new Event("lychee-jarvis-flush-context"));
  return readBrowserClientContext();
}

const ACTION_EVENT = "lychee-jarvis-action";
let actionUntil = 0;

export function markJarvisAction(holdMs = 12000) {
  const hold = Number(holdMs);
  actionUntil = Date.now() + (Number.isFinite(hold) && hold > 0 ? hold : 12000);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ACTION_EVENT));
}

export function jarvisActionActive(now = Date.now()) {
  return now < actionUntil;
}

export function subscribeJarvisAction(listener) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(ACTION_EVENT, listener);
  return () => window.removeEventListener(ACTION_EVENT, listener);
}

export function subscribeBrowserClientContext(listener) {
  browserListeners.add(listener);
  return () => browserListeners.delete(listener);
}

export function jarvisClientId() {
  if (typeof window === "undefined") return "server";
  const key = "lychee.jarvis.client";
  const existing = window.sessionStorage.getItem(key);
  if (existing) return existing;
  const created = `cli-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  window.sessionStorage.setItem(key, created);
  return created;
}
