import { flagOffResponse, getCoreRuntime, json, resolveRequestActor } from "@/lib/jarvis/core/http";
import { isJarvisFullPlatformEnabled } from "@/lib/jarvis/core/flag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  if (!isJarvisFullPlatformEnabled()) return flagOffResponse();
  const actor = await resolveRequestActor(request);
  if (!actor) return json({ status: "permission_required", explanation: "Sign in to use Jarvis." }, 401);
  const core = await getCoreRuntime();
  try {
    const run = await core.runs.cancel({ actor, runId: params.runId });
    return json({ run });
  } catch (err) {
    return json({ status: "permission_required", explanation: err.message }, err.code === "TENANT_DENIED" ? 403 : 404);
  }
}
