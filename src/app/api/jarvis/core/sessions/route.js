import { flagOffResponse, getCoreRuntime, json, resolveRequestActor } from "@/lib/jarvis/core/http";
import { isJarvisFullPlatformEnabled } from "@/lib/jarvis/core/flag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!isJarvisFullPlatformEnabled()) return flagOffResponse();
  const actor = await resolveRequestActor(request);
  if (!actor) return json({ status: "permission_required", explanation: "Sign in to use Jarvis." }, 401);
  const core = await getCoreRuntime();
  const sessions = await core.sessions.list({ actor });
  return json({ sessions });
}

export async function POST(request) {
  if (!isJarvisFullPlatformEnabled()) return flagOffResponse();
  const body = await request.json().catch(() => ({}));
  const actor = await resolveRequestActor(request, body);
  if (!actor) return json({ status: "permission_required", explanation: "Sign in to use Jarvis." }, 401);
  const core = await getCoreRuntime();
  const created = await core.sessions.create({
    actor,
    clientId: body.clientId,
    locale: body.locale,
    timezone: body.timezone,
  });
  return json(created, 201);
}
