const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function csvCell(value) {
  if (value == null) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  let text = typeof value === "string" ? value : JSON.stringify(value);
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function rowsToCsv(rows, columns) {
  const list = Array.isArray(rows) ? rows : [];
  const headers =
    Array.isArray(columns) && columns.length
      ? columns.map((c) => (typeof c === "string" ? c : c.id)).filter(Boolean)
      : [...new Set(list.flatMap((row) => (row && typeof row === "object" ? Object.keys(row) : [])))];
  const lines = [headers.map(csvCell).join(",")];
  for (const row of list) {
    lines.push(headers.map((key) => csvCell(row?.[key])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function csvRowCount(csv) {
  const text = String(csv || "").trimEnd();
  if (!text) return 0;
  return Math.max(0, text.split("\n").length - 1);
}
