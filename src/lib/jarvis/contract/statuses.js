/** Canonical capability result statuses. Never report fake success. */
export const JARVIS_RESULT_STATUSES = Object.freeze([
  "success",
  "partial",
  "no_data",
  "unavailable",
  "permission_required",
  "needs_clarification",
  "needs_confirmation",
  "budget_exhausted",
  "error",
]);

export const JARVIS_AVAILABILITY = Object.freeze([
  "contract_only",
  "product_present",
  "unaudited",
  "unavailable",
  "permission_gated",
  "jarvis_wired",
]);

export const JARVIS_SIDE_EFFECTS = Object.freeze([
  "none",
  "read",
  "workspace",
  "view",
  "destructive",
  "public",
  "external",
]);

export const JARVIS_USAGE_CATEGORIES = Object.freeze([
  "orient",
  "sample",
  "analyze",
  "compose",
  "publish",
  "materialize",
  "export",
  "model",
  "voice",
  "watch",
  "ui",
]);

export const JARVIS_EVENT_TYPES = Object.freeze([
  "run.queued",
  "run.started",
  "run.progress",
  "run.completed",
  "run.failed",
  "run.canceled",
  "command.accepted",
  "command.completed",
  "command.rejected",
  "confirmation.requested",
  "confirmation.resolved",
  "ui.intent",
  "ui.ack",
  "job.progress",
  "meter.reserved",
  "meter.settled",
  "meter.released",
]);

export const JARVIS_METER_STATUSES = Object.freeze([
  "quoted",
  "reserved",
  "settled",
  "released",
  "refunded",
  "unknown",
  "failed",
]);
