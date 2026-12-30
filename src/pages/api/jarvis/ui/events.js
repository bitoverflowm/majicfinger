import { isJarvisUiEnabled } from "@/lib/jarvis/ui/flag";
import { resolveUiActor } from "@/lib/jarvis/ui/serverSession";
import { listUiEvents } from "@/lib/jarvis/ui/serverPlanner";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isJarvisUiEnabled()) {
    return res.status(404).json({ error: "Jarvis UI is disabled" });
  }
  const auth = await resolveUiActor(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

  const runId = String(req.query?.runId || "");
  if (!runId) return res.status(400).json({ error: "runId is required" });

  try {
    const listed = await listUiEvents({
      actor: auth.actor,
      runId,
      afterCursor: req.query?.cursor || undefined,
    });
    if (listed.status) return res.status(listed.status).json({ error: listed.error });

    if (String(req.headers.accept || "").includes("text/event-stream") || req.query?.stream === "1") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      for (const event of listed.events || []) {
        res.write(`id: ${event.cursor}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      }
      res.end();
      return;
    }
    return res.status(200).json({ events: listed.events || [] });
  } catch (err) {
    const status = err.code === "TENANT_DENIED" ? 403 : 404;
    return res.status(status).json({ error: err.message });
  }
}
