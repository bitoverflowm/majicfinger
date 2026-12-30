import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { jarvisSessionSchema } from "../contract/runtime.js";
import { authorizeOwnedRecord } from "./authorize.js";
import { newId, nowIso } from "./ids.js";

export function createSessionService({ store, now = () => Date.now() }) {
  async function create({ actor, clientId, locale, timezone, title }) {
    if (!actor?.userId) {
      const err = new Error("Sign in to start a Jarvis session");
      err.code = "SIGNED_OUT";
      throw err;
    }
    const stamp = nowIso(now());
    const session = jarvisSessionSchema.parse({
      schemaVersion: JARVIS_CONTRACT_VERSION,
      sessionId: newId("ses"),
      userId: actor.userId,
      clientId: clientId || actor.clientId,
      locale: locale || actor.locale || "en-US",
      timezone: timezone || actor.timezone || "UTC",
      createdAt: stamp,
      lastSeenAt: stamp,
    });
    const conversation = {
      conversationId: newId("cnv"),
      userId: actor.userId,
      sessionId: session.sessionId,
      title: title || "New conversation",
      workingContext: {
        mode: "collaborative",
        plan: null,
        outstandingQuestion: null,
        datasets: [],
        decisions: [],
        revisions: {},
      },
      createdAt: stamp,
      updatedAt: stamp,
    };
    session.conversationId = conversation.conversationId;
    await store.putConversation(conversation);
    await store.putSession(session);
    return { session, conversation };
  }

  async function get({ actor, sessionId }) {
    const session = await store.getSession(sessionId);
    const auth = authorizeOwnedRecord(actor, session);
    if (!auth.ok) {
      const err = new Error(auth.explanation);
      err.code = auth.errorCode;
      throw err;
    }
    session.lastSeenAt = nowIso(now());
    await store.putSession(session);
    return session;
  }

  async function getConversation({ actor, conversationId }) {
    const conversation = await store.getConversation(conversationId);
    const auth = authorizeOwnedRecord(actor, conversation);
    if (!auth.ok) {
      const err = new Error(auth.explanation);
      err.code = auth.errorCode;
      throw err;
    }
    return conversation;
  }

  async function resolveOwnedConversation({ actor, conversationId, sessionId, clientId, locale, timezone }) {
    if (conversationId) {
      const conversation = await getConversation({ actor, conversationId });
      const session = conversation.sessionId
        ? await get({ actor, sessionId: conversation.sessionId })
        : (await create({ actor, clientId, locale, timezone })).session;
      return { session, conversation, created: false };
    }
    if (sessionId) {
      const session = await get({ actor, sessionId });
      if (session.conversationId) {
        const conversation = await getConversation({ actor, conversationId: session.conversationId });
        return { session, conversation, created: false };
      }
    }
    const created = await create({ actor, clientId, locale, timezone });
    return { ...created, created: true };
  }

  async function list({ actor }) {
    if (!actor?.userId) return [];
    return store.listSessions(actor.userId);
  }

  async function listConversations({ actor }) {
    if (!actor?.userId) return [];
    return store.listConversations(actor.userId);
  }

  async function listMessages({ actor, conversationId }) {
    await getConversation({ actor, conversationId });
    return store.listMessages(conversationId);
  }

  async function appendMessage({ actor, conversationId, role, text, refs = [] }) {
    const conversation = await getConversation({ actor, conversationId });
    const message = {
      messageId: newId("msg"),
      conversationId,
      userId: actor.userId,
      role,
      text: String(text || "").slice(0, 8000),
      refs,
      createdAt: nowIso(now()),
    };
    await store.putMessage(message);
    conversation.updatedAt = message.createdAt;
    await store.putConversation(conversation);
    return message;
  }

  async function saveWorkingContext({ actor, conversationId, workingContext }) {
    const conversation = await getConversation({ actor, conversationId });
    conversation.workingContext = {
      ...(conversation.workingContext || {}),
      ...(workingContext || {}),
    };
    conversation.updatedAt = nowIso(now());
    await store.putConversation(conversation);
    return conversation;
  }

  async function restore({ actor, conversationId }) {
    const conversation = conversationId
      ? await getConversation({ actor, conversationId })
      : (await listConversations({ actor }))[0] || null;
    if (!conversation) return { conversation: null, messages: [], workingContext: null };
    const messages = await store.listMessages(conversation.conversationId);
    return {
      conversation,
      messages,
      workingContext: conversation.workingContext || null,
    };
  }

  return {
    create,
    get,
    getConversation,
    resolveOwnedConversation,
    list,
    listConversations,
    listMessages,
    appendMessage,
    saveWorkingContext,
    restore,
  };
}
