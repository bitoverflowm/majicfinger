/**
 * Normalize Formualizer cell results into Lychee's { value, error } shape.
 * Excel errors come back as strings like "#DIV/0!" or "#VALUE!".
 */

const EXCEL_ERROR_RE = /^#(DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|GETTING_DATA|SPILL!|CALC!|FIELD!|UNKNOWN!)$/i;

/** Compact display suffixes (`381.21K`, `1.2M`) — lossy; never feed these into calc. */
const COMPACT_DISPLAY_RE = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?[KMBT]$/i;
/** Full-precision numeric text after stripping commas / currency. */
const PLAIN_NUMBER_RE = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Coerce a sheet JSON cell/record value into a finite number for formula engines.
 * Prefers raw numbers; parses plain / comma / scientific strings.
 * Rejects compact K/M/B/T display strings (would round e.g. 381214.56 → 381210).
 *
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseFormulaNumber(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw === "bigint") {
    try {
      if (raw <= BigInt(Number.MAX_SAFE_INTEGER) && raw >= BigInt(Number.MIN_SAFE_INTEGER)) {
        return Number(raw);
      }
    } catch {
      /* ignore */
    }
    return null;
  }
  if (typeof raw === "boolean") return raw ? 1 : 0;

  // Prefer nested raw/number fields over a sibling display string when present.
  if (typeof raw === "object" && !Array.isArray(raw) && !(raw instanceof Date)) {
    const obj = /** @type {Record<string, unknown>} */ (raw);
    if ("raw" in obj || "value" in obj || "n" in obj) {
      const preferred = obj.raw ?? obj.value ?? obj.n;
      if (preferred !== raw) return parseFormulaNumber(preferred);
    }
    return null;
  }

  const text = String(raw).trim().replace(/\u2212/g, "-");
  if (!text) return null;
  const stripped = text.replace(/[$¢\s]/g, "");
  // Lossy Glide / Intl compact labels must not enter SUM / SUMIF.
  if (COMPACT_DISPLAY_RE.test(stripped)) return null;
  const normalized = stripped.replace(/,/g, "");
  if (!normalized || /^-?\d{16,}$/.test(normalized)) return null;
  if (!PLAIN_NUMBER_RE.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/**
 * True when `raw` looks like a compact display label (`381.21K`), not raw JSON.
 * @param {unknown} raw
 */
export function isCompactDisplayNumber(raw) {
  if (raw == null || typeof raw === "number" || typeof raw === "boolean") return false;
  const text = String(raw).trim().replace(/[$¢,\s]/g, "").replace(/\u2212/g, "-");
  return COMPACT_DISPLAY_RE.test(text);
}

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
 * Prefers raw numeric JSON over display strings (`381.21K` is skipped, not rounded).
 *
 * @param {unknown} raw
 * @returns {{ kind: 'empty' } | { kind: 'formula', formula: string } | { kind: 'value', value: string | number | boolean }}
 */
export function coerceLycheeCellInput(raw) {
  if (raw == null || raw === "") return { kind: "empty" };
  if (typeof raw === "boolean") return { kind: "value", value: raw };
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? { kind: "value", value: raw } : { kind: "empty" };
  }

  if (typeof raw === "object" && !Array.isArray(raw) && !(raw instanceof Date)) {
    const obj = /** @type {Record<string, unknown>} */ (raw);
    if ("raw" in obj || "value" in obj || "n" in obj) {
      const preferred = obj.raw ?? obj.value ?? obj.n;
      if (preferred != null && preferred !== "" && preferred !== raw) {
        return coerceLycheeCellInput(preferred);
      }
    }
  }

  const text = String(raw);
  const trimmed = text.trim();
  if (!trimmed) return { kind: "empty" };
  if (trimmed.startsWith("=")) return { kind: "formula", formula: trimmed };

  // Compact display → empty for calc (do not round 381.21K → 381210 into Formualizer).
  if (isCompactDisplayNumber(trimmed)) return { kind: "empty" };

  const n = parseFormulaNumber(trimmed);
  if (n != null) return { kind: "value", value: n };

  return { kind: "value", value: text };
}
