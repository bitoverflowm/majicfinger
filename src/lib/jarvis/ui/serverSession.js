import { getLoginSession } from "@/lib/auth";
import dbConnect from "@/lib/dbConnect";
import User from "@/models/Users";
import { isOwnerFullAccessUser } from "@/lib/ownerFullAccess";
import { userHasDashboardAccess } from "@/lib/membershipAccess";
import { actorFromResolvedSession } from "../core/actor.js";
import { loadAuthorizedProjectIds } from "../platform/stores.js";
import { isJarvisFixtureMode } from "../core/storeConfig.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { isJarvisUiEnabled } from "./flag.js";

function previewFixtureActor() {
  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    userId: "preview-fixture-user",
    authKind: "preview_fixture",
    sessionId: "preview-fixture-session",
    isOwner: false,
    hasMembership: true,
    scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
    locale: "en-US",
    timezone: "UTC",
    authorizedProjectIds: [],
  };
}

export async function resolveUiActor(req, { allowPreviewFixture = false } = {}) {
  let session;
  try {
    session = await getLoginSession(req);
  } catch {
    session = null;
  }
  if (!session?.userId) {
    if (
      allowPreviewFixture &&
      isJarvisUiEnabled() &&
      String(process.env.JARVIS_UI_PREVIEW || "") === "1" &&
      isJarvisFixtureMode()
    ) {
      return { ok: true, preview: true, session: null, actor: previewFixtureActor() };
    }
    return { ok: false, status: 401, error: "Sign in to use Jarvis." };
  }

  await dbConnect();
  const user = await User.findById(session.userId).lean();
  if (!user) return { ok: false, status: 401, error: "Sign in to use Jarvis." };

  const actor = actorFromResolvedSession({
    session: {
      userId: String(user._id),
      sessionId: session.createdAt ? `sess_${session.createdAt}` : undefined,
    },
    user: {
      _id: user._id,
      isOwner: isOwnerFullAccessUser(user),
      hasMembership: userHasDashboardAccess(user),
      subscriptionTier: user.subscriptionTier,
      lifetimeMember: user.lifetimeMember,
    },
    projectIds: await loadAuthorizedProjectIds(String(user._id)),
  });
  return { ok: true, session, actor };
}

/**
 * Context and intent routes only need the signed-in user and client id.
 * Project documents, membership, and tool authorization stay on resolveUiActor.
 */
export async function resolveUiClient(req, { allowPreviewFixture = false } = {}) {
  let session;
  try {
    session = await getLoginSession(req);
  } catch {
    session = null;
  }
  if (!session?.userId) {
    if (
      allowPreviewFixture &&
      isJarvisUiEnabled() &&
      String(process.env.JARVIS_UI_PREVIEW || "") === "1" &&
      isJarvisFixtureMode()
    ) {
      return { ok: true, preview: true, session: null, actor: previewFixtureActor() };
    }
    return { ok: false, status: 401, error: "Sign in to use Jarvis." };
  }

  await dbConnect();
  const user = await User.findById(session.userId).select({ _id: 1 }).lean();
  if (!user) return { ok: false, status: 401, error: "Sign in to use Jarvis." };
  return {
    ok: true,
    session,
    actor: { userId: String(user._id) },
  };
}

export function rejectClientIdentity(body) {
  if (!body || typeof body !== "object") return null;
  const banned = ["userId", "actorUserId", "role", "apiKey", "membership"];
  for (const key of banned) {
    if (Object.prototype.hasOwnProperty.call(body, key)) {
      return `Client-supplied ${key} is not accepted`;
    }
  }
  return null;
}
