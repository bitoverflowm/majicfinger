/**
 * Call sites for conversation resume and the owned run event stream.
 * Core owns session/conversation stores and SSE authorization. This client
 * only consumes those APIs and does not recreate them.
 *
 * When PR 94 routes are not on this branch yet, these calls fail closed and
 * the panel keeps the local cache. Do not invent a second store.
 */

import { JARVIS_CONVERSATION_STORAGE_KEY } from "./conversationStore.js";

async function getJson(url) {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export function conversationCacheKey(userId) {
  const id = String(userId || "").trim();
  return id ? `${JARVIS_CONVERSATION_STORAGE_KEY}:${id}` : `${JARVIS_CONVERSATION_STORAGE_KEY}:signed-out`;
}

/** User-scoped view of localStorage. Does not rewrite the conversation store module. */
export function userScopedConversationStorage(storage, userId) {
  if (!storage) return null;
  const scoped = conversationCacheKey(userId);
  return {
    getItem(key) {
      if (key === JARVIS_CONVERSATION_STORAGE_KEY) return storage.getItem(scoped);
      return storage.getItem(key);
    },
    setItem(key, value) {
      if (key === JARVIS_CONVERSATION_STORAGE_KEY) {
        if (!userId) return;
        storage.setItem(scoped, value);
        return;
      }
      storage.setItem(key, value);
    },
    removeItem(key) {
      storage.removeItem(key === JARVIS_CONVERSATION_STORAGE_KEY ? scoped : key);
    },
  };
}

export function clearUserConversationCache(storage, userId) {
  if (!storage || typeof storage.removeItem !== "function") return;
  try {
    storage.removeItem(JARVIS_CONVERSATION_STORAGE_KEY);
    if (userId) storage.removeItem(conversationCacheKey(userId));
    storage.removeItem(conversationCacheKey(""));
  } catch {
    /* private mode */
  }
}

export function ownedEventsUrl({ runId, cursor, streamUrl } = {}) {
  if (streamUrl) {
    const url = new URL(streamUrl, typeof window === "undefined" ? "http://localhost" : window.location.origin);
    if (cursor) url.searchParams.set("cursor", cursor);
    return url;
  }
  if (!runId) return null;
  const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
  const url = new URL("/api/jarvis/ui/events", origin);
  url.searchParams.set("runId", runId);
  if (cursor) url.searchParams.set("cursor", cursor);
  return url;
}

export function restoredConversationFromServer(payload = {}) {
  const conversation = payload.conversation || payload.data?.conversation || null;
  const messages = payload.messages || payload.data?.messages || [];
  if (!conversation && !messages.length) return null;
  const id = conversation?.conversationId || conversation?.id || payload.conversationId || null;
  if (!id) return null;
  return {
    id,
    title: conversation?.title || "Conversation",
    createdAt: conversation?.createdAt || null,
    updatedAt: conversation?.updatedAt || null,
    messages: (messages || []).map((item) => ({
      id: item.messageId || item.id,
      role: item.role || "assistant",
      content: item.text || item.content || "",
      createdAt: item.createdAt || null,
      sources: item.refs || item.sources || [],
    })),
    pendingApproval: conversation?.workingContext?.pendingConfirmation || payload.workingContext?.pendingConfirmation || null,
    workingContext: payload.workingContext || conversation?.workingContext || null,
    receipts: [],
    context: [],
    serverOwned: true,
  };
}

export async function resumeOwnedConversation({ conversationId } = {}) {
  const query = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : "";
  const session = await getJson(`/api/jarvis/ui/session${query}`);
  let restored = session.data || {};
  if (!session.ok || (!restored.conversation && !(restored.messages || []).length)) {
    const listed = await getJson(`/api/jarvis/ui/conversations${query}`);
    if (listed.ok) restored = { ...restored, ...listed.data };
  }
  const conversation = restoredConversationFromServer(restored);
  if (conversationId && conversation?.id && conversation.id !== conversationId) {
    return {
      ok: false,
      conversationId,
      signedIn: Boolean(restored.signedIn),
      preview: Boolean(restored.preview),
      conversation: null,
      messages: [],
      workingContext: null,
      latestRun: restored.latestRun || null,
      runEvents: restored.runEvents || [],
      resume: "session",
      data: restored,
      routesReady: session.status !== 404,
    };
  }
  return {
    ok: session.ok || Boolean(conversation),
    conversationId: conversation?.id || conversationId || restored.conversationId || null,
    signedIn: Boolean(restored.signedIn),
    preview: Boolean(restored.preview),
    conversation,
    messages: restored.messages || [],
    workingContext: restored.workingContext || null,
    latestRun: restored.latestRun || restored.data?.latestRun || null,
    runEvents: restored.runEvents || restored.data?.runEvents || [],
    resume: "session",
    data: restored,
    routesReady: session.status !== 404,
  };
}

export async function fetchOwnedRunEvents({ runId, cursor, streamUrl } = {}) {
  const url = ownedEventsUrl({ runId, cursor, streamUrl });
  if (!url) return { ok: false, events: [], status: 400 };
  const response = await fetch(url.pathname + url.search, {
    method: "GET",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  const data = await response.json().catch(() => ({}));
  return {
    ok: response.ok,
    status: response.status,
    events: Array.isArray(data.events) ? data.events : [],
    routesReady: response.status !== 404,
  };
}

export const TERMINAL_EVENT_TYPES = new Set([
  "run.completed",
  "run.failed",
  "run.canceled",
  "confirmation.requested",
]);

export const OPEN_RUN_STATUSES = new Set(["queued", "running"]);

const FOLLOW_POLL_MS = 250;
const FOLLOW_RETRY_MS = 1000;

export function followOwnedRunEvents({ runId, cursor, streamUrl, onEvent, onError, onDone } = {}) {
  const url = ownedEventsUrl({ runId, cursor, streamUrl });
  if (!url) return { close() {}, supported: false };

  let closed = false;
  let nextCursor = cursor || null;
  const seen = new Set();

  const emit = (event) => {
    const id = event?.eventId || event?.cursor;
    if (id && seen.has(id)) return false;
    if (id) seen.add(id);
    if (event?.cursor) nextCursor = event.cursor;
    onEvent?.(event);
    return TERMINAL_EVENT_TYPES.has(event?.type);
  };

  const finish = (reason) => {
    if (closed) return;
    closed = true;
    onDone?.(reason);
  };

  const poll = async () => {
    while (!closed) {
      try {
        const listed = await fetchOwnedRunEvents({
          runId,
          cursor: nextCursor,
          streamUrl: url.pathname + url.search,
        });
        if (!listed.ok) {
          onError?.(listed);
          if (listed.status === 401 || listed.status === 403 || listed.status === 404) {
            finish("unavailable");
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, FOLLOW_RETRY_MS));
          continue;
        }
        let done = false;
        for (const event of listed.events) {
          if (emit(event)) done = true;
        }
        if (done) {
          finish("terminal");
          return;
        }
      } catch (error) {
        onError?.(error);
        await new Promise((resolve) => setTimeout(resolve, FOLLOW_RETRY_MS));
        continue;
      }
      await new Promise((resolve) => setTimeout(resolve, FOLLOW_POLL_MS));
    }
  };

  // The UI events route currently writes named SSE events and then closes.
  // JSON replay is the reliable owned-run path; EventSource is only a hint.
  let source = null;
  if (typeof EventSource !== "undefined") {
    source = new EventSource(`${url.pathname}${url.search}`, { withCredentials: true });
    const onNamed = (message) => {
      try {
        emit(JSON.parse(message.data));
      } catch (error) {
        onError?.(error);
      }
    };
    source.onmessage = onNamed;
    source.addEventListener("run.completed", onNamed);
    source.addEventListener("run.failed", onNamed);
    source.addEventListener("run.canceled", onNamed);
    source.addEventListener("confirmation.requested", onNamed);
    source.onerror = () => {
      source.close();
    };
  }
  void poll();

  return {
    supported: true,
    close() {
      closed = true;
      try {
        source?.close();
      } catch {
        /* already closed */
      }
    },
  };
}
