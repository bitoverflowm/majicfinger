/** Treat titles, bodies, and chart text as data. Strip markup and refuse unsafe links. */

const TAG = /<\/?[a-z][^>]*>/gi;
const UNSAFE_SCHEME = /^\s*(javascript|data|vbscript):/i;

export function safePlainText(value, max = 4000) {
  return String(value ?? "")
    .replace(TAG, "")
    .replace(/\u0000/g, "")
    .slice(0, max);
}

export function safeLinkHref(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (UNSAFE_SCHEME.test(text)) return null;
  if (text.startsWith("/") || text.startsWith("#")) return text.slice(0, 500);
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

/** Prefix spreadsheet formula injection without changing legitimate numbers. */
export function csvSafeCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  const text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text) && !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return `'${text}`;
  return text;
}
