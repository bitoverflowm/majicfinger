"use client";

import { useEffect, useSyncExternalStore } from "react";
import { mutate } from "swr";

/**
 * Dashboards created during this browser session. The creation response already contains the
 * empty document, so the first opening can render it without reading it back.
 * Memory only: a reload always loads the saved dashboard from the server.
 */
const entries = new Map();
const listeners = new Set();
let version = 0;

function publish() {
  version += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getFreshDashboard(id, userId) {
  if (typeof window === "undefined" || !id) return null;
  const entry = entries.get(String(id));
  if (!entry) return null;
  if (userId != null && String(entry.user.userId) !== String(userId)) return null;
  return entry;
}

export function currentFreshDashboard() {
  if (typeof window === "undefined" || window.location.pathname !== "/dashboard") return null;
  return getFreshDashboard(new URLSearchParams(window.location.search).get("workspace"));
}

export function rememberFreshDashboard({ user, profile, document }) {
  if (!user?.userId || !document?._id) return;
  if (String(document.user_id || "") !== String(user.userId)) return;
  const id = String(document._id);
  entries.set(id, {
    id,
    user,
    profile: profile || null,
    document,
    started: false,
    membershipDone: false,
    profilePromise: null,
    profileConsumed: false,
    activity: false,
    requested: { dataSets: false, charts: false, chartDashboards: false, presentations: false },
    timers: {},
  });
  // Child components read the signed-in user from SWR; keep them on the same account.
  void mutate("/api/user", (cached) => (cached === undefined ? user : cached), { revalidate: false });
  publish();
}

export function forgetFreshDashboard(id) {
  const entry = entries.get(String(id || ""));
  if (!entry) return;
  Object.values(entry.timers).forEach((timer) => window.clearTimeout(timer));
  entries.delete(entry.id);
  publish();
}

export function clearFreshDashboards() {
  for (const id of [...entries.keys()]) forgetFreshDashboard(id);
}

/** React Strict Mode unmounts and remounts immediately; only a lasting unmount discards the entry. */
export function retainFreshDashboard(id, part = "page") {
  const entry = getFreshDashboard(id);
  if (!entry) return undefined;
  const key = part;
  if (entry.timers[key]) {
    window.clearTimeout(entry.timers[key]);
    delete entry.timers[key];
  }
  return () => {
    entry.timers[key] = window.setTimeout(() => {
      delete entry.timers[key];
      if (entries.get(entry.id) !== entry) return;
      if (part === "page") forgetFreshDashboard(entry.id);
      else {
        // A later canvas mount must read what was saved.
        entry.document = null;
      }
    }, 0);
  };
}

export function discardFreshDocument(id) {
  const entry = getFreshDashboard(id);
  if (entry) entry.document = null;
}

function fetchProfile(userId) {
  return fetch(`/api/users/${userId}`, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  }).then((response) => response.json());
}

/** Refresh membership, then the profile, without blocking the dashboard. */
export function startFreshDashboardChecks(id) {
  const entry = getFreshDashboard(id);
  if (!entry) return;
  if (entry.started) return;
  entry.started = true;
  publish();

  const check = fetch("/api/user")
    .then((response) => response.json())
    .then(async (data) => {
      const user = data?.user ?? null;
      if (entries.get(entry.id) !== entry) return user;
      await mutate(
        "/api/user",
        (cached) => (cached && user && JSON.stringify(cached) === JSON.stringify(user) ? cached : user),
        { revalidate: false },
      );
      if (!user || String(user.userId) !== String(entry.user.userId)) {
        // The session ended or belongs to another account.
        entry.invalidSession = true;
      }
      return user;
    })
    .catch(() => null);

  void check.then((user) => {
    if (entries.get(entry.id) !== entry) return;
    const sameUser = !entry.invalidSession;
    if (sameUser && /^[a-f0-9]{24}$/i.test(String(entry.user.userId))) {
      entry.profilePromise = fetchProfile(entry.user.userId);
      // DashBody handles errors when it consumes the promise.
      entry.profilePromise.catch(() => {});
    }
    entry.checkedUser = user;
    entry.membershipDone = true;
    publish();
  });
}

/** The user started working; verify the project and its storage scope in the background. */
export function noteFreshDashboardActivity(id) {
  const entry = getFreshDashboard(id);
  if (!entry || entry.activity) return;
  entry.activity = true;
  startFreshDashboardChecks(entry.id);
  publish();
}

export function requestSavedContent(id, kinds) {
  const entry = getFreshDashboard(id);
  if (!entry) return;
  let changed = false;
  for (const kind of kinds) {
    if (!entry.requested[kind]) {
      entry.requested[kind] = true;
      changed = true;
    }
  }
  if (changed) publish();
}

export function useFreshDashboard(id, userId) {
  useSyncExternalStore(subscribe, () => version, () => 0);
  return getFreshDashboard(id, userId);
}

/** Load saved account content only when a view that displays it is opened. */
export function useSavedContent(projectId, kinds, enabled = true) {
  const key = kinds.join(",");
  useEffect(() => {
    if (enabled && projectId) requestSavedContent(projectId, key.split(","));
  }, [enabled, key, projectId]);
}
