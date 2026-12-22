/**
 * Kill switch for @lychee_data public auto-replies.
 *
 * Default: paused. Cron/poll/deliver keep their code, but live X replies
 * cannot go out until this is explicitly re-enabled.
 *
 * Re-enable later:
 *   1. Restore `/api/x-jarvis/cron` in vercel.json (and the GitHub Actions
 *      schedule in `.github/workflows/x-jarvis-cron.yml` if you want that tick)
 *   2. Set X_JARVIS_AUTO_REPLIES=1 on the app (Vercel env)
 *   3. Keep X_JARVIS_LIVE=1 if you want live posts (unchanged)
 *
 * Only the exact value "1" opens the gate. Omit, "0", or any other value
 * leaves replies paused.
 */
export function xJarvisAutoRepliesPaused() {
  return String(process.env.X_JARVIS_AUTO_REPLIES || "").trim() !== "1";
}

export function xJarvisRepliesPauseNote() {
  return "Auto-replies paused (X_JARVIS_AUTO_REPLIES is not 1). Mention fetch, research jobs, and public X replies are off. Dry-run and jobs inspect stay available.";
}
