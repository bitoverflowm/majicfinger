import { sanitizeClientContext } from "./clientContext.js";

const globalStore = globalThis;

function contexts() {
  if (!globalStore.__lycheeJarvisClientContexts) {
    globalStore.__lycheeJarvisClientContexts = new Map();
  }
  return globalStore.__lycheeJarvisClientContexts;
}

function clients() {
  if (!globalStore.__lycheeJarvisLiveClients) {
    globalStore.__lycheeJarvisLiveClients = new Map();
  }
  return globalStore.__lycheeJarvisLiveClients;
}

function contextKey(userId, clientId) {
  return `${String(userId || "")}:${String(clientId || "")}`;
}

export function resetClientContextStore() {
  contexts().clear();
  clients().clear();
  runContexts().clear();
}

export function putClientContext({ userId, clientId, context, now = Date.now() }) {
  const uid = String(userId || "");
  const cid = String(clientId || context?.clientId || "");
  if (!uid || !cid) return null;
  const row = {
    userId: uid,
    clientId: cid,
    context: sanitizeClientContext(context, { clientId: cid }),
    updatedAt: now,
  };
  contexts().set(contextKey(uid, cid), row);
  return row.context;
}

export function getClientContext(userId, clientId) {
  const row = contexts().get(contextKey(userId, clientId));
  return row ? sanitizeClientContext(row.context, { clientId: row.clientId }) : null;
}

function runContexts() {
  if (!globalStore.__lycheeJarvisRunClientContexts) {
    globalStore.__lycheeJarvisRunClientContexts = new Map();
  }
  return globalStore.__lycheeJarvisRunClientContexts;
}

export function putRunClientContext(runId, context) {
  const id = String(runId || "");
  if (!id || !context) return null;
  const next = sanitizeClientContext(context);
  runContexts().set(id, next);
  return next;
}

export function getRunClientContext(runId) {
  const row = runContexts().get(String(runId || ""));
  return row ? sanitizeClientContext(row) : null;
}

export function noteLiveClient({ userId, clientId, now = Date.now() }) {
  const uid = String(userId || "");
  const cid = String(clientId || "");
  if (!uid || !cid) return;
  clients().set(contextKey(uid, cid), { userId: uid, clientId: cid, seenAt: now });
}

export function isLiveClient({ userId, clientId, now = Date.now(), staleMs = 8000 }) {
  const row = clients().get(contextKey(userId, clientId));
  if (!row) return false;
  return now - Number(row.seenAt || 0) <= staleMs;
}

export function listLiveClients(userId, { now = Date.now(), staleMs = 8000 } = {}) {
  const uid = String(userId || "");
  return [...clients().values()].filter((row) => row.userId === uid && now - row.seenAt <= staleMs);
}

export function dropLiveClient({ userId, clientId }) {
  clients().delete(contextKey(userId, clientId));
}
