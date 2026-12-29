import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { jarvisSessionSchema } from "../contract/runtime.js";
import { authorizeOwnedRecord } from "./authorize.js";
import { newId, nowIso } from "./ids.js";

export function createSessionService({ store, now = () => Date.now() }) {
  async function create({ actor, clientId, locale, timezone }) {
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
      title: "New conversation",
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

  async function list({ actor }) {
    if (!actor?.userId) return [];
    return store.listSessions(actor.userId);
  }

  async function appendMessage({ actor, conversationId, role, text, refs = [] }) {
    const conversation = await store.getConversation(conversationId);
    const auth = authorizeOwnedRecord(actor, conversation);
    if (!auth.ok) {
      const err = new Error(auth.explanation);
      err.code = auth.errorCode;
      throw err;
    }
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

  return { create, get, list, appendMessage };
}
