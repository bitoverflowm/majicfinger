import { getLoginSession } from "@/lib/auth";
import dbConnect from "@/lib/dbConnect";
import User from "@/models/Users";
import { isOwnerFullAccessUser } from "@/lib/ownerFullAccess";
import { userHasDashboardAccess } from "@/lib/membershipAccess";
import { actorFromResolvedSession, ignoreClientIdentity } from "./actor.js";
import { loadAuthorizedProjectIds } from "../platform/stores.js";
import { isJarvisFullPlatformEnabled } from "./flag.js";
import { createJarvisRuntime } from "./runtime.js";
import { createMongoStore } from "./stores/mongo.js";
import { createOpenAiCompatibleAdapter } from "./openaiAdapter.js";
import { createFixtureProvider, providerAvailable } from "./provider.js";

let runtimePromise = null;

function requestLike(request) {
  return { headers: { cookie: request.headers.get("cookie") || "" } };
}

export function json(data, status = 200) {
  return Response.json(data, { status });
}

export async function getCoreRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const store = await createMongoStore();
      const provider = providerAvailable()
        ? createOpenAiCompatibleAdapter()
        : createFixtureProvider({
            script: [{ text: "Planner model is not configured. Discovery tools still work.", toolCalls: [] }],
          });
      return createJarvisRuntime({
        store,
        provider,
        flagEnabled: isJarvisFullPlatformEnabled(),
      });
    })();
  }
  return runtimePromise;
}

export async function resolveRequestActor(request, body = {}) {
  ignoreClientIdentity(body);
  let session;
  try {
    session = await getLoginSession(requestLike(request));
  } catch {
    return null;
  }
  if (!session?.userId) return null;
  await dbConnect();
  const user = await User.findById(session.userId).lean();
  if (!user) return null;
  return actorFromResolvedSession({
    session: { userId: String(user._id), sessionId: session.createdAt ? `sess_${session.createdAt}` : undefined },
    user: {
      _id: user._id,
      isOwner: isOwnerFullAccessUser(user),
      hasMembership: userHasDashboardAccess(user),
      subscriptionTier: user.subscriptionTier,
    },
    locale: body.locale,
    timezone: body.timezone,
    clientId: body.clientId,
    projectIds: await loadAuthorizedProjectIds(String(user._id)),
  });
}

export function flagOffResponse() {
  return json(
    {
      status: "unavailable",
      explanation: "Jarvis full platform is disabled until the owner enables JARVIS_FULL_PLATFORM_ENABLED.",
    },
    404,
  );
}
