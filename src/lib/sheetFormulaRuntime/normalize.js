/**
 * Normalize Formualizer cell results into Lychee's { value, error } shape.
 * Excel errors come back as strings like "#DIV/0!" or "#VALUE!".
 */

const EXCEL_ERROR_RE = /^#(DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|GETTING_DATA|SPILL!|CALC!|FIELD!|UNKNOWN!)$/i;

/**
 * @param {unknown} raw
 * @returns {{ value: unknown, error: string }}
 */
export function normalizeEngineValue(raw) {
  if (raw == null) return { value: null, error: "" };
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw) && !(raw instanceof Date)) {
    const kind = /** @type {{ kind?: string, code?: string, message?: string }} */ (raw).kind;
    if (kind === "error") {
      const code = String(/** @type {{ code?: string }} */ (raw).code || "ERROR");
      const message = String(/** @type {{ message?: string }} */ (raw).message || "");
      return { value: null, error: message || code };
    }
    if (kind === "pending") {
      return { value: null, error: "" };
    }
  }
  if (typeof raw === "string" && EXCEL_ERROR_RE.test(raw.trim())) {
    return { value: null, error: raw.trim() };
  }
  if (typeof raw === "bigint") {
    const asNumber = Number(raw);
    return { value: Number.isSafeInteger(asNumber) ? asNumber : raw, error: "" };
  }
  return { value: raw, error: "" };
}

/**
 * Coerce a Lychee cell/record value into a Formualizer literal or formula.
 * @param {unknown} raw
 * @returns {{ kind: 'empty' } | { kind: 'formula', formula: string } | { kind: 'value', value: string | number | boolean }}
 */
export function coerceLycheeCellInput(raw) {
  if (raw == null || raw === "") return { kind: "empty" };
  if (typeof raw === "boolean" || typeof raw === "number") {
    return { kind: "value", value: raw };
  }
  const text = String(raw);
  const trimmed = text.trim();
  if (!trimmed) return { kind: "empty" };
  if (trimmed.startsWith("=")) return { kind: "formula", formula: trimmed };
  if (typeof raw === "string") {
    const n = Number(trimmed);
    if (trimmed !== "" && Number.isFinite(n) && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed)) {
      return { kind: "value", value: n };
    }
    return { kind: "value", value: text };
  }
  return { kind: "value", value: text };
}
