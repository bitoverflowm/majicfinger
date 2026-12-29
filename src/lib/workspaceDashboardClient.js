import { emptyWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";

/** Keep in sync with `SAVE_REQUEST_MAX_BYTES` in sheetRecordCache.js (UTF-8 wire ceiling). */
const SAVE_REQUEST_MAX_BYTES = 4_000_000;

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

/**
 * Serialize a Save body once, measuring UTF-8 bytes of the exact string we send.
 * Refuses payloads ≥ SAVE_REQUEST_MAX_BYTES (would 413 on Vercel).
 *
 * @param {unknown} payload
 * @returns {{ ok: true, body: string, bytes: number } | { ok: false, status: 413, tooLarge: true, bytes: number, message: string }}
 */
function prepareWorkspaceSaveBody(payload) {
  let body;
  try {
    body = JSON.stringify(payload ?? {});
  } catch {
    return {
      ok: false,
      status: 413,
      tooLarge: true,
      bytes: Number.POSITIVE_INFINITY,
      message: "Dashboard is too large to save.",
    };
  }
  const bytes =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(body).byteLength
      : typeof Buffer !== "undefined"
        ? Buffer.byteLength(body, "utf8")
        : body.length;
  if (bytes >= SAVE_REQUEST_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      tooLarge: true,
      bytes,
      message: "Dashboard is too large to save. Recent rows stay in this browser until you trim sheets.",
    };
  }
  return { ok: true, body, bytes };
}

function saveFailure(res, json, bytes = 0) {
  const status = Number(res?.status) || 0;
  const tooLarge = status === 413;
  const conflict = status === 409;
  return {
    ok: false,
    status,
    tooLarge,
    conflict,
    bytes,
    documentRevision: json?.data?.document_revision,
    message: tooLarge
      ? json?.message || "Dashboard is too large to save."
      : conflict
        ? json?.message || "Workspace revision conflict"
        : json?.message || "Could not save the dashboard.",
  };
}

function withExpectedRevision(payload, expectedRevision) {
  const body = payload && typeof payload === "object" ? { ...payload } : {};
  if (expectedRevision != null && expectedRevision !== "") {
    body.expected_revision = Number(expectedRevision);
  }
  return body;
}

function withParams(path, params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

export async function loadWorkspaceDashboardPreview({ project = "" } = {}) {
  const res = await fetch(withParams("/api/workspace-dashboards/preview", { project }), { credentials: "include" });
  const json = await readJson(res);
  if (res.status === 401) return { ok: false, unauthorized: true };
  if (res.status === 404) return { ok: true, data: null };
  if (!res.ok || !json?.success) {
    return { ok: false, message: json?.message || "Could not load the preview." };
  }
  return { ok: true, data: json.data || null };
}

/**
 * Loads one project (`project`, else the one opened last), with the blocks of one tab.
 * `blocksOnly` skips the tables list, for tabs fetched after the first one.
 */
export async function loadCurrentWorkspaceDashboard(tab, { blocksOnly = false, project = "" } = {}) {
  const id = String(tab || "").trim();
  const url = withParams("/api/workspace-dashboards/current", {
    project,
    tab: id,
    part: id && blocksOnly ? "1" : "",
  });
  const res = await fetch(url, { credentials: "include" });
  const json = await readJson(res);
  if (res.status === 401) return { ok: false, unauthorized: true };
  if (!res.ok || !json?.success) {
    return { ok: false, message: json?.message || "Could not load the dashboard." };
  }
  return { ok: true, data: json.data || null };
}

/** Creates the user's first project; returns the existing one (or `project`) when there is one. */
export async function createWorkspaceDashboard(draft, { project = "" } = {}) {
  const prepared = prepareWorkspaceSaveBody(draft || emptyWorkspaceDashboard());
  if (!prepared.ok) return prepared;
  const res = await fetch(withParams("/api/workspace-dashboards/current", { project }), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: prepared.body,
  });
  const json = await readJson(res);
  if (!res.ok || !json?.success || !json.data) {
    return saveFailure(res, json, prepared.bytes);
  }
  return { ok: true, data: json.data, bytes: prepared.bytes };
}

/**
 * Saves only what changed.
 * @param {string} id
 * @param {{ meta?: object, blocks?: Record<string, object[]>, remove_tabs?: string[], tables?: { upsert?: object[], remove?: string[] }, project?: { starred?: boolean, kind?: string, name?: string } }} patch
 */
export async function patchWorkspaceDashboard(id, patch, { keepalive = false, expectedRevision } = {}) {
  const prepared = prepareWorkspaceSaveBody(withExpectedRevision(patch || {}, expectedRevision ?? patch?.expected_revision));
  if (!prepared.ok) return prepared;
  const res = await fetch(`/api/workspace-dashboards/${id}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: prepared.body,
    keepalive,
  });
  const json = await readJson(res);
  if (!res.ok || !json?.success) return saveFailure(res, json, prepared.bytes);
  return { ok: true, data: json.data, bytes: prepared.bytes };
}

export async function saveWorkspaceDashboard(id, draft, { keepalive = false, expectedRevision } = {}) {
  const prepared = prepareWorkspaceSaveBody(withExpectedRevision(draft, expectedRevision ?? draft?.expected_revision ?? draft?.document_revision));
  if (!prepared.ok) return prepared;
  const res = await fetch(`/api/workspace-dashboards/${id}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: prepared.body,
    keepalive,
  });
  const json = await readJson(res);
  if (!res.ok || !json?.success) return saveFailure(res, json, prepared.bytes);
  return { ok: true, data: json.data, bytes: prepared.bytes };
}

/** Summaries of every project, newest edit first. */
export async function listWorkspaceProjects() {
  const res = await fetch("/api/workspace-dashboards", { credentials: "include" });
  const json = await readJson(res);
  if (res.status === 401) return { ok: false, unauthorized: true };
  if (!res.ok || !json?.success) {
    return { ok: false, message: json?.message || "Could not load your projects." };
  }
  return { ok: true, data: Array.isArray(json.data) ? json.data : [], hasWork: json.has_work !== false };
}

/** One project's summary: `id`, or the one opened last. `data` is null when there is none. */
export async function loadWorkspaceProjectHead(id = "") {
  const res = await fetch(withParams("/api/workspace-dashboards", id ? { id } : { last: "1" }), { credentials: "include" });
  const json = await readJson(res);
  if (res.status === 401) return { ok: false, unauthorized: true };
  if (!res.ok || !json?.success) {
    return { ok: false, message: json?.message || "Could not load the project." };
  }
  return { ok: true, data: json.data || null };
}

/**
 * @param {{ name?: string, kind?: "dashboard" | "terminal", tabs?: object[], active_tab_id?: string, welcome_removed?: boolean }} draft
 */
export async function createWorkspaceProject(draft = {}, { includeInitial = false } = {}) {
  const res = await fetch(includeInitial ? "/api/workspace-dashboards?includeInitial=1" : "/api/workspace-dashboards", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft),
  });
  const json = await readJson(res);
  if (!res.ok || !json?.success || !json.data) {
    return { ok: false, status: res.status, message: json?.message || "Could not create the project." };
  }
  return json.initialDocument
    ? { ok: true, data: json.data, initialDocument: json.initialDocument }
    : { ok: true, data: json.data };
}

/** @param {{ starred?: boolean, kind?: "dashboard" | "terminal", name?: string }} fields */
export async function updateWorkspaceProject(id, fields, { expectedRevision } = {}) {
  const needsRevision = typeof fields?.name === "string" || fields?.kind === "dashboard" || fields?.kind === "terminal";
  let revision = expectedRevision;
  if (needsRevision && revision == null) {
    const head = await loadWorkspaceProjectHead(id);
    if (!head.ok) return head;
    revision = head.data?.documentRevision ?? 1;
  }
  return patchWorkspaceDashboard(id, { project: fields }, { expectedRevision: revision });
}

export async function deleteWorkspaceProject(id) {
  const res = await fetch(`/api/workspace-dashboards/${id}`, { method: "DELETE", credentials: "include" });
  const json = await readJson(res);
  if (!res.ok || !json?.success) {
    return { ok: false, message: json?.message || "Could not delete the project." };
  }
  return { ok: true };
}

export async function uploadWorkspaceProjectThumbnail(id, image, { keepalive = false } = {}) {
  const res = await fetch(`/api/workspace-dashboards/thumbnail/${id}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image }),
    keepalive,
  });
  const json = await readJson(res);
  if (!res.ok || !json?.success) return { ok: false, message: json?.message || "Could not save the thumbnail." };
  return { ok: true, data: json.data };
}

export function workspaceProjectThumbnailUrl(project) {
  if (!project?.id || !project.thumbnailAt) return "";
  return `/api/workspace-dashboards/thumbnail/${project.id}?v=${encodeURIComponent(new Date(project.thumbnailAt).getTime())}`;
}
