import { actorContextSchema } from "../contract/actor.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";

const DEFAULT_SIGNED_IN_SCOPES = [
  "jarvis.discover",
  "workspace.read",
  "workspace.write",
  "data.read",
];

/**
 * Build actor context from a server-resolved user. Never copy identity from
 * the request body, query string, or model output.
 */
export function buildActorContext({
  userId,
  authKind = "session",
  sessionId,
  runId,
  clientId,
  isOwner = false,
  hasMembership = false,
  membershipTier,
  scopes,
  locale = "en-US",
  timezone = "UTC",
  authorizedProjectIds = [],
}) {
  if (!userId) return null;
  const resolvedScopes = Array.isArray(scopes) && scopes.length
    ? scopes
    : isOwner
      ? [...DEFAULT_SIGNED_IN_SCOPES, "jarvis.owner"]
      : hasMembership
        ? DEFAULT_SIGNED_IN_SCOPES
        : ["jarvis.discover", "workspace.read", "data.read"];

  const tier = typeof membershipTier === "string" ? membershipTier.trim() : "";
  return actorContextSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    userId: String(userId),
    authKind,
    sessionId,
    runId,
    clientId,
    isOwner: !!isOwner,
    hasMembership: !!hasMembership,
    ...(tier ? { membershipTier: tier.slice(0, 40) } : {}),
    scopes: resolvedScopes,
    locale,
    timezone,
    authorizedProjectIds: authorizedProjectIds.map(String),
  });
}

/** Real membership tier from the signed-in user. Null and blank values stay unset. */
export function resolvedMembershipTier(user) {
  const tier = String(user?.membershipTier || user?.subscriptionTier || "").trim();
  if (tier) return tier.slice(0, 40);
  if (user?.lifetimeMember) return "lifetime";
  return undefined;
}

/** Rebuild a job actor so schema validation sees the contract version and a real tier. */
export function actorFromJobCheckpoint(stored, { runId, sessionId } = {}) {
  if (!stored?.userId) return null;
  return buildActorContext({
    userId: stored.userId,
    authKind: stored.authKind || "session",
    sessionId: sessionId || stored.sessionId,
    runId: runId || stored.runId,
    clientId: stored.clientId,
    isOwner: !!stored.isOwner,
    hasMembership: !!stored.hasMembership,
    membershipTier: stored.membershipTier,
    scopes: stored.scopes,
    locale: stored.locale || "en-US",
    timezone: stored.timezone || "UTC",
    authorizedProjectIds: stored.authorizedProjectIds || [],
  });
}

export function actorFromResolvedSession({ session, user, projectIds = [], locale, timezone, clientId, runId }) {
  const userId = session?.userId || user?._id || user?.userId;
  if (!userId) return null;
  return buildActorContext({
    userId: String(userId),
    authKind: "session",
    sessionId: session?.sessionId,
    runId,
    clientId,
    isOwner: !!user?.isOwner,
    hasMembership: !!user?.hasMembership,
    membershipTier: resolvedMembershipTier(user),
    locale: locale || "en-US",
    timezone: timezone || "UTC",
    authorizedProjectIds: projectIds,
  });
}

/** Strip any client-supplied identity fields before they reach the executor. */
export function ignoreClientIdentity(body = {}) {
  const clone = { ...body };
  delete clone.userId;
  delete clone.user_id;
  delete clone.actorUserId;
  delete clone.role;
  delete clone.isOwner;
  delete clone.scopes;
  delete clone.membership;
  return clone;
}
