import { getLoginSession } from "@/lib/auth";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { loadAuthorizedProjectIds } from "../platform/stores.js";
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
  if (!session?.userId && !session?.email) {
    if (
      allowPreviewFixture &&
      isJarvisUiEnabled() &&
      String(process.env.JARVIS_UI_PREVIEW || "") === "1"
    ) {
      return { ok: true, preview: true, session: null, actor: previewFixtureActor() };
    }
    return { ok: false, status: 401, error: "Sign in to use Jarvis." };
  }
  const userId = String(session.userId || session.email).slice(0, 80);
  return {
    ok: true,
    session,
    actor: {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      userId,
      authKind: "session",
      sessionId: String(session.issuer || session.userId || "session").slice(0, 120),
      isOwner: false,
      hasMembership: true,
      scopes: ["jarvis.discover", "workspace.read", "workspace.write", "data.read"],
      locale: "en-US",
      timezone: "UTC",
      authorizedProjectIds: await loadAuthorizedProjectIds(userId),
    },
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
