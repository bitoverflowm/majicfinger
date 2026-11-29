/**
 * Auth for War Room archive cron — same pattern as x-jarvis cron.
 * Accept CRON_SECRET (Vercel), WAR_ROOM_CRON_SECRET (manual), or x-vercel-cron.
 */

function secrets() {
  return [
    ...new Set(
      [process.env.WAR_ROOM_CRON_SECRET, process.env.CRON_SECRET]
        .map((s) => String(s || "").trim())
        .filter(Boolean),
    ),
  ];
}

function bearerMatches(auth, secret) {
  return auth === `Bearer ${secret}` || auth === `bearer ${secret}`;
}

export function authorizeWarRoomCron(req) {
  const auth = String(req.headers?.authorization || "");
  const vercelCron = String(req.headers?.["x-vercel-cron"] || "") === "1";
  const ua = String(req.headers?.["user-agent"] || "");
  const vercelUa = /^vercel-cron\//i.test(ua);
  const known = secrets();
  const bearerOk = known.some((s) => bearerMatches(auth, s));
  const host = String(req.headers?.host || "");
  const vercelDeploymentHost = /\.vercel\.app$/i.test(host);
  const platformCron = vercelUa && vercelDeploymentHost;
  return {
    ok: vercelCron || bearerOk || platformCron,
    vercelCron,
    bearerOk,
    vercelUa,
    platformCron,
    hasSecret: known.length > 0,
    host,
  };
}
