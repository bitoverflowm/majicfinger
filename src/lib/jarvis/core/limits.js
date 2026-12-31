/** Bounded orchestration defaults. Override with env for preview only. */
export const JARVIS_CORE_LIMITS = Object.freeze({
  maxToolCallsPerTurn: 8,
  maxParallelReads: 3,
  maxRunMs: 60_000,
  maxArgBytes: 16_384,
  maxResultPreviewChars: 4_000,
  jobLeaseMs: 30_000,
  jobHeartbeatMs: 10_000,
  jobMaxAttempts: 5,
  confirmationTtlMs: 30 * 60 * 1000,
  reservationOrphanMs: 5 * 60 * 1000,
});

export function envInt(name, fallback) {
  const n = Number.parseInt(String(process.env[name] || ""), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
