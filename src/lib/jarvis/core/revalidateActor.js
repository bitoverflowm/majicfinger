import { actorFromJobCheckpoint, actorFromResolvedSession, resolvedMembershipTier } from "./actor.js";
import { loadAuthorizedProjectIds } from "../platform/stores.js";

function objectId(value) {
  return /^[a-fA-F0-9]{24}$/.test(String(value || ""));
}

/**
 * Rebuild a job actor from the current user and current project ownership.
 * The enqueue checkpoint is not authority after membership or ownership changes.
 */
export async function revalidateJobActor(stored, { runId, sessionId, loadUser } = {}) {
  const checkpoint = actorFromJobCheckpoint(stored, { runId, sessionId });
  if (!checkpoint) return null;
  if (!objectId(checkpoint.userId)) {
    return checkpoint;
  }
  const user = loadUser
    ? await loadUser(checkpoint.userId)
    : await loadCurrentUser(checkpoint.userId);
  if (!user) return null;
  const projectIds = await loadAuthorizedProjectIds(checkpoint.userId);
  return actorFromResolvedSession({
    session: { userId: checkpoint.userId, sessionId: sessionId || checkpoint.sessionId },
    user: {
      _id: checkpoint.userId,
      isOwner: !!user.isOwner,
      hasMembership: !!user.hasMembership,
      subscriptionTier: user.subscriptionTier,
      lifetimeMember: user.lifetimeMember,
      membershipTier: resolvedMembershipTier(user),
    },
    projectIds,
    locale: checkpoint.locale,
    timezone: checkpoint.timezone,
    clientId: checkpoint.clientId,
    runId: runId || checkpoint.runId,
  });
}

async function loadCurrentUser(userId) {
  const [{ default: dbConnect }, users, owner, access] = await Promise.all([
    import("@/lib/dbConnect"),
    import("@/models/Users"),
    import("@/lib/ownerFullAccess"),
    import("@/lib/membershipAccess"),
  ]);
  await dbConnect();
  const user = await users.default.findById(userId).lean();
  if (!user) return null;
  return {
    isOwner: owner.isOwnerFullAccessUser(user),
    hasMembership: access.userHasDashboardAccess(user),
    subscriptionTier: user.subscriptionTier,
    lifetimeMember: user.lifetimeMember,
  };
}
