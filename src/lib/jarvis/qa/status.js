/** QA result statuses. Pending and skipped are never treated as pass. */
export const QA_STATUSES = Object.freeze(["pass", "fail", "pending"]);

export function assertQaStatus(status) {
  if (!QA_STATUSES.includes(status)) {
    throw new Error(`Invalid QA status ${status}`);
  }
  return status;
}

export function pending(reason, extra = {}) {
  return { status: "pending", reason, ...extra };
}

export function pass(detail, extra = {}) {
  return { status: "pass", detail, ...extra };
}

export function fail(reason, extra = {}) {
  return { status: "fail", reason, ...extra };
}

export function summarizeStatuses(rows) {
  const summary = { pass: 0, fail: 0, pending: 0, total: rows.length };
  for (const row of rows) {
    assertQaStatus(row.status);
    summary[row.status] += 1;
  }
  return summary;
}
