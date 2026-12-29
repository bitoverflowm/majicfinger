import { createHash } from "node:crypto";
import { newId, nowIso } from "./ids.js";
import { JARVIS_CORE_LIMITS } from "./limits.js";

export function confirmationBinding({ actorUserId, capabilityId, args, expectedRevision, estimatedCredits }) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        actorUserId,
        capabilityId,
        args: args || {},
        expectedRevision: expectedRevision ?? null,
        estimatedCredits: estimatedCredits ?? 0,
      }),
    )
    .digest("hex");
}

export function createConfirmationService({ store, now = () => Date.now() }) {
  async function request(bindingInput) {
    const token = newId("cfm");
    const row = {
      token,
      userId: bindingInput.actorUserId,
      binding: confirmationBinding(bindingInput),
      capabilityId: bindingInput.capabilityId,
      args: bindingInput.args || {},
      estimatedCredits: bindingInput.estimatedCredits || 0,
      status: "pending",
      expiresAt: nowIso(now() + JARVIS_CORE_LIMITS.confirmationTtlMs),
      createdAt: nowIso(now()),
    };
    await store.putConfirmation(row);
    return row;
  }

  async function resolve({ token, actorUserId, approve }) {
    const pending = await store.getConfirmation(token);
    if (!pending || pending.userId !== actorUserId) {
      const err = new Error("Confirmation not found");
      err.code = "CONFIRMATION_NOT_FOUND";
      throw err;
    }
    if (pending.status !== "pending" || Date.parse(pending.expiresAt) < now()) {
      const err = new Error("Confirmation expired");
      err.code = "CONFIRMATION_EXPIRED";
      throw err;
    }
    pending.status = approve ? "approved" : "denied";
    pending.resolvedAt = nowIso(now());
    await store.putConfirmation(pending);
    return pending;
  }

  async function consume({ token, actorUserId, bindingInput }) {
    const pending = await store.getConfirmation(token);
    if (!pending || pending.userId !== actorUserId) {
      return { ok: false, code: "CONFIRMATION_INVALID", message: "Confirmation is invalid." };
    }
    if (pending.status !== "approved") {
      return { ok: false, code: "CONFIRMATION_INVALID", message: "Confirmation is not approved." };
    }
    if (Date.parse(pending.expiresAt) < now()) {
      return { ok: false, code: "CONFIRMATION_EXPIRED", message: "Confirmation expired." };
    }
    if (pending.binding !== confirmationBinding(bindingInput)) {
      return { ok: false, code: "CONFIRMATION_MISMATCH", message: "Confirmation does not match this exact action." };
    }
    pending.status = "consumed";
    pending.consumedAt = nowIso(now());
    await store.putConfirmation(pending);
    return { ok: true, confirmation: pending };
  }

  return { request, resolve, consume, confirmationBinding };
}
