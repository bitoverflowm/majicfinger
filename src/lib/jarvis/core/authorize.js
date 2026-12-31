import { assertServerActor } from "../contract/actor.js";

export function deny(status, explanation, errorCode) {
  return { ok: false, status, explanation, errorCode };
}

/**
 * Recheck actor identity, scopes, and project refs. Client or model identity
 * claims are never consulted here.
 */
export function authorizeCapability({ actor, capability, command, flagEnabled }) {
  if (!flagEnabled) {
    return deny(
      "unavailable",
      "Jarvis full platform is disabled. Set JARVIS_FULL_PLATFORM_ENABLED after owner review.",
      "FLAG_OFF",
    );
  }
  if (!actor) {
    return deny("permission_required", "Sign in to use Jarvis.", "SIGNED_OUT");
  }

  let serverActor;
  try {
    serverActor = assertServerActor(actor);
  } catch {
    return deny("permission_required", "Actor context is invalid.", "ACTOR_INVALID");
  }

  if (command?.actor?.userId && command.actor.userId !== serverActor.userId) {
    return deny(
      "permission_required",
      "Client-supplied user identity is ignored and does not match the signed-in actor.",
      "ACTOR_MISMATCH",
    );
  }

  const needed = capability.scopes || [];
  const have = new Set(serverActor.scopes || []);
  for (const scope of needed) {
    if (!have.has(scope) && !serverActor.isOwner) {
      return deny("permission_required", `Missing scope ${scope}.`, "SCOPE_DENIED");
    }
  }

  const projectId =
    command?.target?.projectId ||
    command?.args?.projectId ||
    command?.args?.project_id ||
    "";
  if (projectId) {
    const allowed = new Set(serverActor.authorizedProjectIds || []);
    if (!allowed.has(projectId) && !serverActor.isOwner) {
      return deny(
        "permission_required",
        "That project is not authorized for this actor.",
        "PROJECT_DENIED",
      );
    }
  }

  return { ok: true, actor: serverActor };
}

export function authorizeOwnedRecord(actor, record, { userField = "userId" } = {}) {
  if (!actor?.userId) return deny("permission_required", "Sign in to continue.", "SIGNED_OUT");
  if (!record) return deny("permission_required", "Not found.", "NOT_FOUND");
  if (String(record[userField]) !== String(actor.userId) && !actor.isOwner) {
    return deny("permission_required", "This resource belongs to another account.", "TENANT_DENIED");
  }
  return { ok: true };
}
