import { JARVIS_CONTRACT_VERSION } from "@/lib/jarvis/contract/version";
import { flagOffResponse, getCoreRuntime, json, resolveRequestActor } from "@/lib/jarvis/core/http";
import { isJarvisFullPlatformEnabled } from "@/lib/jarvis/core/flag";
import { newId } from "@/lib/jarvis/core/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!isJarvisFullPlatformEnabled()) return flagOffResponse();
  const body = await request.json().catch(() => ({}));
  const actor = await resolveRequestActor(request, body);
  if (!actor) return json({ status: "permission_required", explanation: "Sign in to use Jarvis." }, 401);
  const core = await getCoreRuntime();
  if (body.sessionId) {
    await core.sessions.get({ actor, sessionId: body.sessionId });
  }
  const sessionId = body.sessionId || (await core.sessions.create({ actor, clientId: body.clientId })).session.sessionId;
  const run = await core.runs.create({
    actor,
    sessionId,
    goal: body.goal || body.text || "Untitled run",
  });
  if (body.execute === true) {
    const result = await core.executor.execute(
      {
        schemaVersion: JARVIS_CONTRACT_VERSION,
        commandId: body.commandId || newId("cmd"),
        idempotencyKey: body.idempotencyKey || newId("idem"),
        capabilityId: body.capabilityId || "tool.discover",
        actor,
        args: body.args || {},
      },
      { ...actor, runId: run.runId, sessionId },
    );
    return json({ run, result }, 201);
  }
  return json({ run }, 201);
}
