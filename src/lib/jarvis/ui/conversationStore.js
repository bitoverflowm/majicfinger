import { createJarvisId, nowIso } from "./ids.js";

export const JARVIS_CONVERSATION_STORAGE_KEY = "lychee:jarvis:conversations";

export function conversationStorageKey(userId) {
  const id = String(userId || "").trim();
  return id ? `${JARVIS_CONVERSATION_STORAGE_KEY}:${id}` : `${JARVIS_CONVERSATION_STORAGE_KEY}:signed-out`;
}

function emptyConversation(title = "New conversation") {
  const createdAt = nowIso();
  return {
    id: createJarvisId("conv"),
    title,
    createdAt,
    updatedAt: createdAt,
    messages: [],
    pendingApproval: null,
    receipts: [],
    context: [],
  };
}

export function clearJarvisConversationCache(storage, userId) {
  if (!storage || typeof storage.removeItem !== "function") return;
  try {
    storage.removeItem(JARVIS_CONVERSATION_STORAGE_KEY);
    if (userId) storage.removeItem(conversationStorageKey(userId));
    storage.removeItem(conversationStorageKey(""));
  } catch {
    /* private mode */
  }
}

export function createConversationStore(storage, { userId } = {}) {
  const key = conversationStorageKey(userId);

  function load() {
    if (!userId) {
      const first = emptyConversation();
      return { conversations: [first], selectedId: first.id };
    }
    if (!storage || typeof storage.getItem !== "function") {
      return { conversations: [emptyConversation()], selectedId: null };
    }
    try {
      const raw = storage.getItem(key);
      if (!raw) {
        const first = emptyConversation();
        return { conversations: [first], selectedId: first.id };
      }
      const parsed = JSON.parse(raw);
      const conversations = Array.isArray(parsed.conversations)
        ? parsed.conversations
        : [];
      if (!conversations.length) {
        const first = emptyConversation();
        return { conversations: [first], selectedId: first.id };
      }
      const selectedId =
        conversations.some((item) => item.id === parsed.selectedId)
          ? parsed.selectedId
          : conversations[0].id;
      return { conversations, selectedId };
    } catch {
      const first = emptyConversation();
      return { conversations: [first], selectedId: first.id };
    }
  }

  function save(state) {
    if (!userId || !storage || typeof storage.setItem !== "function") return state;
    try {
      storage.setItem(
        key,
        JSON.stringify({
          selectedId: state.selectedId,
          conversations: state.conversations,
        }),
      );
    } catch {
      /* private mode */
    }
    return state;
  }

  return {
    load,
    save,
    userId: userId || null,
    create(state, title) {
      const conversation = emptyConversation(title);
      const next = {
        conversations: [conversation, ...state.conversations],
        selectedId: conversation.id,
      };
      return save(next);
    },
    select(state, id) {
      if (!state.conversations.some((item) => item.id === id)) return state;
      return save({ ...state, selectedId: id });
    },
    rename(state, id, title) {
      const nextTitle = String(title || "").trim().slice(0, 80);
      if (!nextTitle) return state;
      return save({
        ...state,
        conversations: state.conversations.map((item) =>
          item.id === id
            ? { ...item, title: nextTitle, updatedAt: nowIso() }
            : item,
        ),
      });
    },
    remove(state, id) {
      const conversations = state.conversations.filter((item) => item.id !== id);
      if (!conversations.length) {
        const first = emptyConversation();
        return save({ conversations: [first], selectedId: first.id });
      }
      const selectedId =
        state.selectedId === id ? conversations[0].id : state.selectedId;
      return save({ conversations, selectedId });
    },
    update(state, id, patch) {
      return save({
        ...state,
        conversations: state.conversations.map((item) =>
          item.id === id ? { ...item, ...patch, updatedAt: nowIso() } : item,
        ),
      });
    },
    selected(state) {
      return (
        state.conversations.find((item) => item.id === state.selectedId) ||
        state.conversations[0] ||
        null
      );
    },
  };
}
