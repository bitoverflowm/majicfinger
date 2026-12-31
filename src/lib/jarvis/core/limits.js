export function envInt(name, fallback) {
  const n = Number.parseInt(String(process.env[name] || ""), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Bounded orchestration defaults. Override with env for preview only. */
export const JARVIS_CORE_LIMITS = Object.freeze({
  maxToolCallsPerTurn: envInt("JARVIS_MAX_TOOL_CALLS", 24),
  maxParallelReads: 3,
  maxRunMs: envInt("JARVIS_MAX_RUN_MS", 120_000),
  maxArgBytes: 16_384,
  maxResultPreviewChars: envInt("JARVIS_MAX_RESULT_PREVIEW_CHARS", 12_000),
  jobLeaseMs: 30_000,
  jobHeartbeatMs: 10_000,
  jobMaxAttempts: 5,
  confirmationTtlMs: 30 * 60 * 1000,
  reservationOrphanMs: 5 * 60 * 1000,
});
