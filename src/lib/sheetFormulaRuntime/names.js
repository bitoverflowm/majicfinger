/**
 * P3 — map Lychee column-title / sheet-title pointer refs onto Excel A1 for Formualizer.
 *
 * Authoring stays click-as-pointer (`'Sheet'!Size`, `Size[2]`, letter `B2`).
 * Expansion happens only when hydrating / writing into the engine.
 */

/**
 * 0-based column index → Excel letters (0 → A, 25 → Z, 26 → AA).
 * @param {number} index
 */
export function columnIndexToLetters(index) {
  let n = Number(index);
  if (!Number.isInteger(n) || n < 0) return "A";
  let out = "";
  n += 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || "A";
}

/**
 * @param {string} sheetTitle
 */
export function quoteSheetRef(sheetTitle) {
  const name = String(sheetTitle || "Sheet").trim() || "Sheet";
  const quoted = /[^A-Za-z0-9_]/.test(name);
  return quoted ? `'${name}'` : name;
}

function titlesMatch(input, index, title) {
  if (!title || input.length < index + title.length) return false;
  if (input.slice(index, index + title.length).toLowerCase() !== title.toLowerCase()) return false;
  const prev = index > 0 ? input[index - 1] : "";
  const next = input[index + title.length] || "";
  if (/[A-Za-z0-9_]/.test(prev)) return false;
  if (next && next !== "!" && next !== "[" && /[A-Za-z0-9_]/.test(next)) {
    // Letter columns may use A1 shorthand: B2 → column B, row 2.
    if (/^[A-Za-z]+$/.test(title) && /[0-9]/.test(next)) {
      let k = index + title.length;
      while (/[0-9]/.test(input[k] || "")) k += 1;
      if (k > index + title.length && !/[A-Za-z_]/.test(input[k] || "")) return true;
    }
    return false;
  }
  return true;
}

function readCellRow(input, index) {
  if (input[index] === "[") {
    const end = input.indexOf("]", index + 1);
    if (end < 0) throw new Error("A cell reference is missing its closing bracket.");
    const row = Number(input.slice(index + 1, end).trim());
    if (!Number.isInteger(row) || row < 1) throw new Error("A cell reference needs a row number, like Yes price[2].");
    return { row, next: end + 1 };
  }
  if (/[0-9]/.test(input[index] || "")) {
    let j = index;
    while (/[0-9]/.test(input[j] || "")) j += 1;
    const row = Number(input.slice(index, j));
    if (Number.isInteger(row) && row >= 1) return { row, next: j };
  }
  return { row: null, next: index };
}

const EXCEL_ERROR_IDS = /^(REF|VALUE|NAME|N\/A|NULL|NUM|DIV\/0|GETTING_DATA)$/i;

function readStableIdToken(input, index) {
  if (input[index] !== "#") return null;
  let j = index + 1;
  while (/[A-Za-z0-9_.:-]/.test(input[j] || "")) j += 1;
  if (j === index + 1) return null;
  const id = input.slice(index + 1, j);
  if (EXCEL_ERROR_IDS.test(id)) return null;
  return { id, next: j };
}

function sheetLabels(sheet) {
  return [String(sheet?.alias || "").trim(), String(sheet?.title || "").trim()].filter(Boolean);
}

function findSheet(input, index, sheets) {
  const idHit = readStableIdToken(input, index);
  if (idHit && input[idHit.next] === "!") {
    const sheet = sheets.find((item) => String(item?.id || "") === idHit.id);
    if (!sheet) throw new Error(`Can't find a sheet id "${idHit.id}".`);
    return { sheet, next: idHit.next + 1 };
  }
  if (input[index] === "'") {
    const end = input.indexOf("'", index + 1);
    if (end < 0 || input[end + 1] !== "!") return null;
    const title = input.slice(index + 1, end);
    const sheet = sheets.find((item) =>
      sheetLabels(item).some((label) => label.toLowerCase() === title.toLowerCase()),
    );
    if (!sheet) throw new Error(`Can't find a sheet named "${title}".`);
    return { sheet, next: end + 2 };
  }
  const ranked = sheets
    .flatMap((sheet) => sheetLabels(sheet).map((label) => ({ sheet, label })))
    .sort((a, b) => b.label.length - a.label.length);
  for (const item of ranked) {
    if (!item.label || !titlesMatch(input, index, item.label)) continue;
    if (input[index + item.label.length] !== "!") continue;
    return { sheet: item.sheet, next: index + item.label.length + 1 };
  }
  return null;
}

function findColumn(input, index, columns) {
  const idHit = readStableIdToken(input, index);
  if (idHit) {
    const colIndex = (columns || []).findIndex((column) => String(column?.id || "") === idHit.id);
    if (colIndex >= 0) return { column: columns[colIndex], colIndex, next: idHit.next };
  }
  const sorted = (columns || [])
    .map((column, colIndex) => ({ column, colIndex }))
    .filter((item) => item.column?.title)
    .sort((a, b) => String(b.column.title).length - String(a.column.title).length);
  for (const item of sorted) {
    const title = String(item.column.title);
    if (titlesMatch(input, index, title)) return { ...item, next: index + title.length };
  }
  return null;
}

/**
 * Consume an already-Excel whole-column range like `A:A` after matching the first letter.
 * @param {string} input
 * @param {number} index — position after the first column title (often at `:`)
 * @param {string} letters
 */
function consumeExcelWholeColumn(input, index, letters) {
  if (input[index] !== ":") return null;
  const expect = letters.toUpperCase();
  let j = index + 1;
  let got = "";
  while (/[A-Za-z]/.test(input[j] || "")) {
    got += input[j];
    j += 1;
  }
  if (got.toUpperCase() !== expect) return null;
  if (/[0-9_]/.test(input[j] || "")) return null;
  return j;
}

/**
 * Expand Lychee pointer-style formula text to Excel A1 for Formualizer.
 * Leaves WHERE formulas unchanged (compatibility path).
 * Incomplete sheet refs (`Trades!` while typing) and already-Excel A1 after a
 * sheet name (`'Long Title'!A:A`) pass through — never throw mid-expand.
 *
 * @param {string} formula
 * @param {{
 *   sheets?: Array<{ id?: string, title?: string, columns?: Array<{ id?: string, title?: string }> }>,
 *   sheetId?: string,
 * }} [context]
 * @returns {string}
 */
export function expandLycheeFormula(formula, context = {}) {
  const raw = String(formula ?? "");
  if (!raw.trim().startsWith("=")) return raw;
  if (/\bWHERE\b/i.test(raw)) return raw;

  const sheets = Array.isArray(context.sheets)
    ? context.sheets.filter((sheet) => sheet?.title || sheet?.id)
    : [];
  const sheetId = String(context.sheetId || "").trim();
  const self =
    sheets.find((sheet) => String(sheet?.id || "") === sheetId) ||
    sheets[0] ||
    null;
  const selfColumns = Array.isArray(self?.columns) ? self.columns : [];

  const leading = raw.match(/^\s*=\s*/)?.[0] ?? "=";
  const body = raw.slice(leading.length);
  let out = leading;
  let i = 0;

  while (i < body.length) {
    if (body[i] === '"') {
      let j = i + 1;
      while (j < body.length && body[j] !== '"') j += body[j] === "\\" ? 2 : 1;
      out += body.slice(i, Math.min(body.length, j + 1));
      i = j + 1;
      continue;
    }

    const sheetHit = findSheet(body, i, sheets);
    let cursor = sheetHit ? sheetHit.next : i;
    if (sheetHit) while (body[cursor] === " ") cursor += 1;
    const pool = sheetHit ? sheetHit.sheet.columns : selfColumns;
    const hit = findColumn(body, cursor, pool || []);
    if (sheetHit && !hit) {
      // Incomplete `Sheet!` while typing, or already-Excel `Sheet!A:A` after a prior
      // expand — pass the sheet prefix through instead of throwing (hydrate must stay soft).
      out += body.slice(i, cursor);
      i = cursor;
      continue;
    }

    if (hit) {
      const cell = readCellRow(body, hit.next);
      const letters = columnIndexToLetters(hit.colIndex);
      const prefix = sheetHit ? `${quoteSheetRef(sheetHit.sheet.title)}!` : "";
      if (cell.row == null) {
        const excelEnd = consumeExcelWholeColumn(body, cell.next, letters);
        if (excelEnd != null) {
          out += `${prefix}${letters}:${letters}`;
          i = excelEnd;
          continue;
        }
        out += `${prefix}${letters}:${letters}`;
      } else {
        out += `${prefix}${letters}${cell.row}`;
      }
      i = cell.next;
      continue;
    }

    out += body[i];
    i += 1;
  }

  return out;
}

/**
 * Excel A1 (or whole-column) text for a pointer click — engine form only.
 * Point-and-click UI keeps formulaReferenceText (Lychee pointer style).
 *
 * @param {{
 *   columnIndex: number,
 *   row?: number | null,
 *   sheetTitle?: string,
 *   sameSheet?: boolean,
 * }} args
 */
export function excelReferenceText({ columnIndex, row = null, sheetTitle, sameSheet }) {
  const letters = columnIndexToLetters(columnIndex);
  const cell = row == null ? `${letters}:${letters}` : `${letters}${row}`;
  if (sameSheet) return cell;
  return `${quoteSheetRef(sheetTitle)}!${cell}`;
}
