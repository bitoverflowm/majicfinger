const FORBIDDEN_CAPABILITY_IDS = new Set([
  "http.request",
  "http.fetch",
  "shell.exec",
  "shell.run",
  "eval.js",
  "sql.query",
  "sql.execute",
  "db.query",
  "exchange.call",
  "web.search",
  "code.interpreter",
]);

const FORBIDDEN_ID_PATTERN =
  /(?:^|[._-])(http|fetch|shell|eval|sql|exec|spawn|websocket|exchange)(?:[._-]|$)/i;

const URL_PATTERN = /^(?:https?:|wss?:|file:|ftp:)/i;
const SQL_PATTERN =
  /\b(select\s+.+\s+from|insert\s+into|update\s+.+\s+set|delete\s+from|drop\s+table|union\s+select|;\s*--)\b/i;
const SHELL_PATTERN = /(?:^|\s)(?:\/bin\/(?:ba)?sh|cmd\.exe|powershell|rm\s+-rf|curl\s+|wget\s+)/i;
const EVAL_PATTERN = /\b(?:eval|Function|child_process|process\.binding)\s*\(/i;

export function isForbiddenCapabilityId(capabilityId) {
  const id = String(capabilityId || "");
  if (FORBIDDEN_CAPABILITY_IDS.has(id)) return true;
  return FORBIDDEN_ID_PATTERN.test(id);
}

function walkStrings(value, visit, path = "args") {
  if (typeof value === "string") {
    visit(value, path);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => walkStrings(item, visit, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      walkStrings(child, visit, `${path}.${key}`);
    }
  }
}

/**
 * Tool arguments are data. Reject payloads that try to smuggle URLs, SQL,
 * shell, or eval into the executor. Identifiers stay in the contract schemas.
 */
export function assertSafeArgs(args, { maxBytes }) {
  const encoded = JSON.stringify(args ?? {});
  if (encoded.length > maxBytes) {
    const err = new Error("Arguments exceed the bounded payload size");
    err.code = "PAYLOAD_TOO_LARGE";
    throw err;
  }
  walkStrings(args ?? {}, (text, path) => {
    if (URL_PATTERN.test(text.trim())) {
      const err = new Error(`Arbitrary URL is not allowed in ${path}`);
      err.code = "ARBITRARY_URL";
      throw err;
    }
    if (SQL_PATTERN.test(text) || SHELL_PATTERN.test(text) || EVAL_PATTERN.test(text)) {
      const err = new Error(`Unsafe instruction-like text rejected in ${path}`);
      err.code = "UNSAFE_ARGS";
      throw err;
    }
  });
  return args ?? {};
}

export function sanitizeModelText(text) {
  return String(text || "")
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [redacted]");
}
