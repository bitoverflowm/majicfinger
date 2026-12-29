/**
 * Missing stays missing. Null, undefined, and empty strings are not coerced to
 * zero, empty arrays, or guessed defaults.
 */
export function isMissing(value) {
  return value == null || value === "";
}

export function finiteOrMissing(value) {
  if (isMissing(value)) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function preserveMissingNumber(value) {
  return finiteOrMissing(value);
}

export function tradeNotionalUsd(row) {
  const price = finiteOrMissing(row?.price);
  const size = finiteOrMissing(row?.size ?? row?.count);
  if (price == null || size == null) return null;
  return price * size;
}

export function schemaFromRows(rows) {
  const columns = [];
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    for (const [key, value] of Object.entries(row)) {
      if (seen.has(key)) continue;
      seen.add(key);
      columns.push({
        id: key,
        type: inferType(value),
      });
    }
  }
  return columns;
}

function inferType(value) {
  if (isMissing(value)) return "missing";
  if (typeof value === "number" && Number.isFinite(value)) return "number";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return "datetime";
  return "string";
}
