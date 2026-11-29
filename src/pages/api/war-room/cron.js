import { authorizeWarRoomCron } from "@/lib/warRoom/cronAuth";
import { refreshWarRoomDeskArchive } from "@/lib/warRoom/archiveRefresh";
import { readArchiveMeta } from "@/lib/warRoom/archiveStore";

export const config = { maxDuration: 300 };

/**
 * Vercel Cron / manual tick — refresh durable War Room desk archive.
 *
 * Auth (any one):
 *   Authorization: Bearer ${WAR_ROOM_CRON_SECRET}
 *   Authorization: Bearer ${CRON_SECRET}
 *   Header x-vercel-cron: 1
 *
 * Query:
 *   mode=full|delta  (default: full at :00 hour, else delta)
 *   status=1         meta only
 */
export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ success: false, message: "GET or POST" });
  }

  const gate = authorizeWarRoomCron(req);
  if (!gate.ok) {
    console.warn("[war-room/cron] 401", {
      host: gate.host,
      vercelCron: gate.vercelCron,
      bearerOk: gate.bearerOk,
      hasSecret: gate.hasSecret,
    });
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  const q = req.method === "GET" ? req.query : { ...req.query, ...(req.body || {}) };
  if (q.status === "1" || q.status === "true") {
    const meta = await readArchiveMeta();
    return res.status(200).json({ success: true, data: { meta } });
  }

  const hour = new Date().getUTCHours();
  const minute = new Date().getUTCMinutes();
  const requested = String(q.mode || "").toLowerCase();
  const mode =
    requested === "full" || requested === "delta"
      ? requested
      : minute < 10 && hour % 6 === 0
        ? "full"
        : "delta";

  try {
    const data = await refreshWarRoomDeskArchive(mode);
    console.log("[war-room/cron] tick", {
      host: gate.host,
      mode: data.mode,
      ok: data.ok,
      marketCount: data.marketCount,
      addedCount: data.addedCount,
      reason: data.reason || null,
    });
    return res.status(data.ok ? 200 : 502).json({ success: data.ok, data });
  } catch (err) {
    console.error("[war-room/cron]", err);
    return res.status(500).json({
      success: false,
      message: err instanceof Error ? err.message : "cron failed",
    });
  }
}
