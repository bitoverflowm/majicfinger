import { flagOffResponse, getCoreRuntime, json, resolveRequestActor } from "@/lib/jarvis/core/http";
import { isJarvisFullPlatformEnabled } from "@/lib/jarvis/core/flag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  if (!isJarvisFullPlatformEnabled()) return flagOffResponse();
  const actor = await resolveRequestActor(request);
  if (!actor) return json({ status: "permission_required", explanation: "Sign in to use Jarvis." }, 401);
  const core = await getCoreRuntime();
  const runId = params.runId;
  try {
    await core.runs.get({ actor, runId });
  } catch (err) {
    return json({ status: "permission_required", explanation: err.message }, err.code === "TENANT_DENIED" ? 403 : 404);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of core.streamer.streamRun({
          actor,
          runId,
          afterCursor: new URL(request.url).searchParams.get("cursor") || undefined,
        })) {
          controller.enqueue(encoder.encode(core.streamer.toSse(event)));
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(`event: error\ndata: ${JSON.stringify({ message: err.message })}\n\n`),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
