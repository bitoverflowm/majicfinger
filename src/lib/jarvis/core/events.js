import { parseJarvisEvent } from "../contract/event.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { newId, nowIso } from "./ids.js";

export function createEventLog({ store, now = () => Date.now() }) {
  async function emit({ type, actorUserId, runId, commandId, clientId, payload = {} }) {
    const event = parseJarvisEvent({
      schemaVersion: JARVIS_CONTRACT_VERSION,
      eventId: newId("evt"),
      type,
      occurredAt: nowIso(now()),
      actorUserId,
      runId,
      commandId,
      clientId,
      cursor: newId("cur"),
      payload,
    });
    await store.appendEvent(event);
    return event;
  }

  async function listForActor({ actor, runId, afterCursor }) {
    if (runId) {
      const run = await store.getRun(runId);
      if (!run || (run.userId !== actor.userId && !actor.isOwner)) {
        const err = new Error("Run events are not available to this actor");
        err.code = "TENANT_DENIED";
        throw err;
      }
    }
    return store.listEvents({ runId, userId: actor.isOwner ? undefined : actor.userId, afterCursor });
  }

  return { emit, listForActor };
}
