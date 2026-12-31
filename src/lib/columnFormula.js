/**
 * Row formulas addressed by column title.
 * Glide only draws cells, and HyperFormula is GPL unless we buy a license,
 * so this evaluates the preview rows directly. A licensed engine can replace
 * `evaluateColumnFormula` later without changing the sheet UI.
 */

import { parseFormulaNumber } from "@/lib/sheetFormulaRuntime/normalize.js";

export const FORMULA_FUNCTIONS = [
  { name: "SUM", format: "SUM(value1, value2, ...)", description: "Adds every value you list.", category: "Math" },
  { name: "AVERAGE", format: "AVERAGE(value1, value2, ...)", description: "Average of the values you list.", category: "Math" },
  { name: "MIN", format: "MIN(value1, value2, ...)", description: "The smallest value.", category: "Math" },
  { name: "MAX", format: "MAX(value1, value2, ...)", description: "The largest value.", category: "Math" },
  { name: "ROUND", format: "ROUND(value, digits)", description: "Rounds a value. Digits is optional and defaults to 0.", category: "Math" },
  { name: "ABS", format: "ABS(value)", description: "Turns a negative value positive.", category: "Math" },
  { name: "IF", format: "IF(condition, when true, when false)", description: "Returns one result when the condition is true, and the other when it is false.", category: "Logic" },
  { name: "AND", format: "AND(condition1, condition2, ...)", description: "True only when every condition is true.", category: "Logic" },
  { name: "OR", format: "OR(condition1, condition2, ...)", description: "True when any condition is true.", category: "Logic" },
  { name: "NOT", format: "NOT(condition)", description: "Flips true and false.", category: "Logic" },
  { name: "CONCAT", format: "CONCAT(value1, value2, ...)", description: "Joins text into one value.", category: "Text" },
];

/**
 * Showcase Excel-style names (Formualizer / Equations help). Not wired into the
 * legacy columnFormula parser — WHERE sugar stays supported until P5 migrates.
 * Prefer click-as-pointer refs in examples: 'Sheet'!Column.
 */
export const FORMULA_CATALOG_EXTRA = [
  // Math & aggregates
  { name: "PRODUCT", format: "PRODUCT(value1, value2, ...)", description: "Multiplies the values you list.", category: "Math" },
  { name: "SUMPRODUCT", format: "SUMPRODUCT(array1, array2, ...)", description: "Multiplies matching items across ranges, then adds the products (handy for Price × Size).", category: "Math" },
  { name: "COUNT", format: "COUNT(value1, value2, ...)", description: "Counts how many of the values are numbers.", category: "Math" },
  { name: "COUNTA", format: "COUNTA(value1, value2, ...)", description: "Counts non-blank cells.", category: "Math" },
  { name: "MOD", format: "MOD(number, divisor)", description: "Remainder after division.", category: "Math" },
  { name: "POWER", format: "POWER(number, power)", description: "Raises a number to a power (same idea as ^).", category: "Math" },
  { name: "SQRT", format: "SQRT(number)", description: "Square root.", category: "Math" },
  { name: "INT", format: "INT(number)", description: "Rounds down to the nearest integer.", category: "Math" },
  // Conditional / group-by style
  { name: "SUMIF", format: "SUMIF(range, criteria, sum_range)", description: "Adds values that match a condition — prefer this over Lychee WHERE sugar on the Formualizer path.", category: "Conditional" },
  { name: "SUMIFS", format: "SUMIFS(sum_range, criteria_range1, criteria1, …)", description: "Adds values that match every condition you list.", category: "Conditional" },
  { name: "COUNTIF", format: "COUNTIF(range, criteria)", description: "Counts cells that match a condition.", category: "Conditional" },
  { name: "COUNTIFS", format: "COUNTIFS(criteria_range1, criteria1, …)", description: "Counts rows that match every condition you list.", category: "Conditional" },
  { name: "AVERAGEIF", format: "AVERAGEIF(range, criteria, average_range)", description: "Averages values that match a condition.", category: "Conditional" },
  { name: "AVERAGEIFS", format: "AVERAGEIFS(average_range, criteria_range1, criteria1, …)", description: "Averages values that match every condition you list.", category: "Conditional" },
  { name: "GROUP", format: "SUMIF('Trades'!Outcome,\"yes\",'Trades'!Size)", description: "Group-related totals: one SUMIF (or COUNTIF) per group key — click the group column and the value column into the formula.", category: "Conditional" },
  // Logic extras
  { name: "IFS", format: "IFS(condition1, value1, …)", description: "Returns the value for the first true condition.", category: "Logic" },
  { name: "IFERROR", format: "IFERROR(value, when_error)", description: "Returns a fallback when the inner formula errors.", category: "Logic" },
  { name: "SWITCH", format: "SWITCH(expression, value1, result1, …)", description: "Picks a result that matches the expression.", category: "Logic" },
  // Lookup / spill
  { name: "XLOOKUP", format: "XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found])", description: "Looks up a key and returns the aligned value (preferred over VLOOKUP).", category: "Lookup" },
  { name: "VLOOKUP", format: "VLOOKUP(lookup_value, table_array, col_index, [range_lookup])", description: "Classic vertical lookup; prefer XLOOKUP when you can.", category: "Lookup" },
  { name: "FILTER", format: "FILTER(array, include, [if_empty])", description: "Returns only rows that match a condition (spills).", category: "Lookup" },
  { name: "UNIQUE", format: "UNIQUE(array)", description: "Distinct values from a range (spills).", category: "Lookup" },
  { name: "SORT", format: "SORT(array, [sort_index], [sort_order])", description: "Sorts a range or FILTER/UNIQUE result (spills).", category: "Lookup" },
  // Text
  { name: "TEXTJOIN", format: "TEXTJOIN(delimiter, ignore_empty, text1, …)", description: "Joins text with a delimiter between pieces.", category: "Text" },
  { name: "LEFT", format: "LEFT(text, [num_chars])", description: "First characters of a text value.", category: "Text" },
  { name: "RIGHT", format: "RIGHT(text, [num_chars])", description: "Last characters of a text value.", category: "Text" },
  { name: "MID", format: "MID(text, start, num_chars)", description: "A slice of text starting at a position.", category: "Text" },
  { name: "LEN", format: "LEN(text)", description: "Number of characters.", category: "Text" },
  { name: "TRIM", format: "TRIM(text)", description: "Strips extra spaces.", category: "Text" },
  { name: "UPPER", format: "UPPER(text)", description: "Uppercase.", category: "Text" },
  { name: "LOWER", format: "LOWER(text)", description: "Lowercase.", category: "Text" },
];

/** Ordered category labels for Equations help / Function dock. */
export const FORMULA_CATALOG_CATEGORIES = ["Math", "Conditional", "Logic", "Lookup", "Text", "Patterns"];

const FUNCTIONS = new Set(FORMULA_FUNCTIONS.map((item) => item.name));

/**
 * Full help catalog: built-in parser functions + Formualizer showcase extras.
 * Arithmetic / percentage / WHERE patterns live in FORMULA_REFERENCE_NOTES.
 */
export function listFormulaEquationsCatalog() {
  return [...FORMULA_FUNCTIONS, ...FORMULA_CATALOG_EXTRA];
}

export const FORMULA_REFERENCE_NOTES = [
  { format: "Yes price + No price", description: "Addition on this row. Click columns to drop names in — names match the sheet.", category: "Patterns" },
  { format: "Price * Size", description: "Multiplication on this row (notional / dollars).", category: "Patterns" },
  { format: "Size / Contracts", description: "Division — share, rate, or per-unit size.", category: "Patterns" },
  { format: "Size / SUM(Size)", description: "Percentage of total: part ÷ whole (format the cell as % when you want a percent display).", category: "Patterns" },
  { format: "'Trades'!Size * 0.01", description: "Scale a whole column (e.g. cents → dollars). Click the sheet column to insert 'Sheet'!Column.", category: "Patterns" },
  { format: "Yes price[2]", description: "One cell. The number is the row on the left of the sheet.", category: "Patterns" },
  { format: "B2", description: "Same as B[2] when the column is named with letters, like A / B / C.", category: "Patterns" },
  { format: "'Other sheet'!Yes price", description: "A column on another sheet in this preview, or a sheet already on the dashboard.", category: "Patterns" },
  { format: "'Other sheet'!Yes price[2]", description: "One cell on another sheet.", category: "Patterns" },
  { format: "SUM(Size WHERE Outcome = B2)", description: "Still supported: totals Size on rows where Outcome matches B2. Join more filters with AND. Prefer SUMIF on the Formualizer path when you can.", category: "Patterns" },
  { format: "SUM(Price * Size WHERE Outcome = B2)", description: "Still supported: multiplies Price × Size on each matching row, then sums.", category: "Patterns" },
  { format: "SUMIF('Trades'!Outcome,\"yes\",'Trades'!Size)", description: "Excel-style conditional sum (Formualizer / MCP). Same idea as WHERE, without Lychee sugar — click columns to fill the ranges.", category: "Patterns" },
  { format: "XLOOKUP(B2,'Trades'!Ticker,'Trades'!Size,\"\")", description: "Look up a ticker’s size from another sheet; empty string if missing.", category: "Patterns" },
  { format: "FILTER('Trades'!Size,'Trades'!Outcome=\"yes\")", description: "Spill only Size rows whose Outcome is yes.", category: "Patterns" },
];

const KEYWORDS = new Set(["WHERE", "AND"]);

function formulaValue(column, raw) {
  if (raw == null || raw === "") return null;
  if (column?.type === "boolean") return raw === true || raw === "true" || raw === "True" ? 1 : 0;
  // Prefer raw JSON numbers; never coerce compact display (`381.21K`) into math.
  if (column?.type === "number" || column?.scale === "cents" || typeof raw === "number") {
    return parseFormulaNumber(raw);
  }
  const parsed = parseFormulaNumber(raw);
  if (parsed != null && column?.type !== "date") return parsed;
  return String(raw);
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
    const column = (columns || []).find((item) => String(item?.id || "") === idHit.id);
    if (column) return { column, next: idHit.next };
  }
  const sorted = (columns || [])
    .filter((column) => column?.title)
    .slice()
    .sort((a, b) => b.title.length - a.title.length);
  for (const column of sorted) {
    if (titlesMatch(input, index, column.title)) {
      return { column, next: index + column.title.length };
    }
  }
  return null;
}

function substituteColumns(input, columns, sheets, sheetId) {
  const knownSheets = (sheets || []).filter((sheet) => sheet?.title || sheet?.id);
  const refs = [];
  let out = "";
  let i = 0;
  while (i < input.length) {
    if (input[i] === '"') {
      let j = i + 1;
      while (j < input.length && input[j] !== '"') j += input[j] === "\\" ? 2 : 1;
      out += input.slice(i, Math.min(input.length, j + 1));
      i = j + 1;
      continue;
    }
    const sheetHit = findSheet(input, i, knownSheets);
    const columnAt = sheetHit ? sheetHit.next : i;
    let cursor = columnAt;
    if (sheetHit) while (input[cursor] === " ") cursor += 1;
    const pool = sheetHit ? sheetHit.sheet.columns : columns;
    const hit = findColumn(input, cursor, pool || []);
    if (sheetHit && !hit) throw new Error(`Can't find that column on ${sheetHit.sheet.title}.`);
    if (hit) {
      const cell = readCellRow(input, hit.next);
      out += ` #${refs.length} `;
      refs.push({ column: hit.column, sheetId: sheetHit?.sheet.id || sheetId, row: cell.row });
      i = cell.next;
      continue;
    }
    out += input[i];
    i += 1;
  }
  return { expr: out, refs };
}

function sheetRows(sheets, sheetId, fallbackRows) {
  const sheet = (sheets || []).find((item) => item.id === sheetId);
  return sheet?.rows || fallbackRows;
}

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const char = expr[i];
    if (/\s/.test(char)) {
      i += 1;
      continue;
    }
    if (char === '"') {
      let j = i + 1;
      let text = "";
      while (j < expr.length && expr[j] !== '"') {
        if (expr[j] === "\\" && j + 1 < expr.length) {
          text += expr[j + 1];
          j += 2;
          continue;
        }
        text += expr[j];
        j += 1;
      }
      if (expr[j] !== '"') throw new Error("A text value is missing its closing quote.");
      tokens.push({ type: "str", value: text });
      i = j + 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j += 1;
      const value = Number(expr.slice(i, j));
      if (!Number.isFinite(value)) throw new Error("That number isn't valid.");
      tokens.push({ type: "num", value });
      i = j;
      continue;
    }
    if (char === "#") {
      let j = i + 1;
      while (j < expr.length && /[0-9]/.test(expr[j])) j += 1;
      tokens.push({ type: "ref", index: Number(expr.slice(i + 1, j)) });
      i = j;
      continue;
    }
    const pair = expr.slice(i, i + 2);
    if (pair === ">=" || pair === "<=" || pair === "<>") {
      tokens.push({ type: "op", value: pair });
      i += 2;
      continue;
    }
    if ("+-*/^(),=><".includes(char)) {
      tokens.push({ type: "op", value: char });
      i += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let j = i;
      while (j < expr.length && /[A-Za-z0-9_]/.test(expr[j])) j += 1;
      const value = expr.slice(i, j);
      tokens.push({ type: "id", value, name: value.toUpperCase() });
      i = j;
      continue;
    }
    throw new Error(`Can't read "${char}" in this equation.`);
  }
  tokens.push({ type: "eof" });
  return tokens;
}

function parseExpression(tokens) {
  let index = 0;
  const peek = () => tokens[index];
  const eat = () => tokens[index++];

  function parseComparison() {
    const left = parseAdditive();
    const op = peek();
    if (op?.type === "op" && [">", "<", ">=", "<=", "=", "<>"].includes(op.value)) {
      eat();
      return { type: "cmp", op: op.value, left, right: parseAdditive() };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseTerm();
    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = eat().value;
      left = { type: "binary", op, left, right: parseTerm() };
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (peek()?.type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = eat().value;
      left = { type: "binary", op, left, right: parsePower() };
    }
    return left;
  }

  function parsePower() {
    const left = parseUnary();
    if (peek()?.type === "op" && peek().value === "^") {
      eat();
      return { type: "binary", op: "^", left, right: parsePower() };
    }
    return left;
  }

  function parseUnary() {
    const token = peek();
    if (token?.type === "op" && (token.value === "+" || token.value === "-")) {
      eat();
      return { type: "unary", op: token.value, value: parseUnary() };
    }
    return parsePrimary();
  }

  function parseWhereClause(expr) {
    if (!(peek()?.type === "id" && peek().name === "WHERE")) return expr;
    eat();
    const filters = [parseComparison()];
    while (peek()?.type === "id" && peek().name === "AND") {
      eat();
      filters.push(parseComparison());
    }
    return { type: "filtered", expr, filters };
  }

  function parseCallArg() {
    return parseWhereClause(parseComparison());
  }

  function parsePrimary() {
    const token = peek();
    if (!token || token.type === "eof") throw new Error("The equation is incomplete.");
    if (token.type === "num" || token.type === "str" || token.type === "ref") {
      eat();
      return token.type === "ref" ? { type: "ref", index: token.index } : { type: token.type, value: token.value };
    }
    if (token.type === "op" && token.value === "(") {
      eat();
      const inner = parseCallArg();
      if (peek()?.value !== ")") throw new Error("A parenthesis is missing.");
      eat();
      return inner;
    }
    if (token.type === "id") {
      let phrase = token.value;
      let name = token.name;
      eat();
      while (peek()?.type === "id" && !KEYWORDS.has(peek().name) && !FUNCTIONS.has(peek().name)) {
        const next = eat();
        phrase += ` ${next.value}`;
        name += ` ${next.name}`;
      }
      if (peek()?.value === "(" && FUNCTIONS.has(name)) {
        eat();
        const args = [];
        if (peek()?.value !== ")") {
          args.push(parseCallArg());
          while (peek()?.value === ",") {
            eat();
            args.push(parseCallArg());
          }
        }
        if (peek()?.value !== ")") throw new Error("A parenthesis is missing.");
        eat();
        return { type: "call", name, args };
      }
      if (peek()?.value === "(") throw new Error(`Function ${phrase} isn't available yet.`);
      throw new Error(`Can't find a column named "${phrase}" on this sheet.`);
    }
    throw new Error("Enter your equation, like = Yes Price + No Price.");
  }

  const ast = parseCallArg();
  if (peek()?.type !== "eof") throw new Error("There's extra text after the equation.");
  return ast;
}

function isNumeric(value) {
  if (value == null || value === "") return true;
  if (typeof value === "number") return Number.isFinite(value);
  return parseFormulaNumber(value) != null;
}

function asNumber(value) {
  if (value == null || value === "") return 0;
  const n = parseFormulaNumber(value);
  return n == null ? 0 : n;
}

/** Missing stays missing in scalar arithmetic. SUM still skips blanks through flattenCallValues. */
function numericOperand(value) {
  if (!presentValue(value)) return null;
  return parseFormulaNumber(value);
}

function applyNumeric(op, left, right) {
  const a = numericOperand(left);
  const b = numericOperand(right);
  if (a == null || b == null) return null;
  if (op === "+") return a + b;
  if (op === "-") return a - b;
  if (op === "*") return a * b;
  if (op === "/") return b === 0 ? null : a / b;
  if (op === "^") return a ** b;
  return null;
}

function compare(op, left, right) {
  const numeric = isNumeric(left) && isNumeric(right) && typeof left !== "string" && typeof right !== "string";
  if (numeric && (!presentValue(left) || !presentValue(right))) {
    if (op === "=") return !presentValue(left) && !presentValue(right);
    if (op === "<>") return presentValue(left) || presentValue(right);
    return false;
  }
  const a = numeric ? asNumber(left) : String(left ?? "").toLowerCase();
  const b = numeric ? asNumber(right) : String(right ?? "").toLowerCase();
  if (op === ">") return a > b;
  if (op === "<") return a < b;
  if (op === ">=") return a >= b;
  if (op === "<=") return a <= b;
  if (op === "<>") return a !== b;
  return a === b;
}

function isTruthy(value) {
  if (typeof value === "number") return value !== 0 && Number.isFinite(value);
  if (typeof value === "string") return value !== "" && value.toUpperCase() !== "FALSE";
  return false;
}

function presentValue(value) {
  return value != null && value !== "";
}

function flattenCallValues(values) {
  const flat = [];
  for (const value of values) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (presentValue(item)) flat.push(item);
      }
    } else if (presentValue(value)) {
      flat.push(value);
    }
  }
  return flat;
}

function broadcastLength(left, right) {
  if (Array.isArray(left) && Array.isArray(right)) return Math.max(left.length, right.length);
  if (Array.isArray(left)) return left.length;
  if (Array.isArray(right)) return right.length;
  return 0;
}

function atIndex(value, index) {
  return Array.isArray(value) ? value[index] : value;
}

function mapPair(left, right, map) {
  const length = broadcastLength(left, right);
  if (!length) return map(left, right);
  return Array.from({ length }, (_, index) => map(atIndex(left, index), atIndex(right, index)));
}

function applyBinary(op, left, right) {
  if (op === "+") {
    const leftText = !Array.isArray(left) && typeof left === "string" && !isNumeric(left);
    const rightText = !Array.isArray(right) && typeof right === "string" && !isNumeric(right);
    if ((leftText || rightText) && !Array.isArray(left) && !Array.isArray(right)) {
      return `${left ?? ""}${right ?? ""}`;
    }
    if (Array.isArray(left) || Array.isArray(right)) {
      return mapPair(left, right, (a, b) => {
        const aText = typeof a === "string" && !isNumeric(a);
        const bText = typeof b === "string" && !isNumeric(b);
        if (aText || bText) return `${a ?? ""}${b ?? ""}`;
        return applyNumeric("+", a, b);
      });
    }
    return applyNumeric("+", left, right);
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return mapPair(left, right, (a, b) => applyNumeric(op, a, b));
  }
  return applyNumeric(op, left, right);
}

function applyCompare(op, left, right) {
  if (Array.isArray(left) || Array.isArray(right)) {
    return mapPair(left, right, (a, b) => (compare(op, a, b) ? 1 : 0));
  }
  return compare(op, left, right) ? 1 : 0;
}

function applyFilter(exprValue, filters) {
  const masks = filters.map((filter) => {
    if (!Array.isArray(filter)) return null;
    return filter.map((value) => isTruthy(value));
  });
  if (!masks.length || masks.some((mask) => !mask)) {
    throw new Error("WHERE needs column comparisons so every source row can be checked.");
  }
  const length = Math.max(Array.isArray(exprValue) ? exprValue.length : 0, ...masks.map((mask) => mask.length));
  if (!Array.isArray(exprValue)) {
    throw new Error("WHERE filters a column or row-wise expression, like Size or Price * Size.");
  }
  const out = [];
  for (let index = 0; index < length; index += 1) {
    if (!masks.every((mask) => mask[index])) continue;
    const value = exprValue[index];
    if (presentValue(value)) out.push(value);
  }
  return out;
}

function evalCall(node, scope) {
  const rawValues = node.args.map((arg) => evalNode(arg, scope));
  const values =
    node.name === "SUM" || node.name === "AVERAGE" || node.name === "MIN" || node.name === "MAX"
      ? flattenCallValues(rawValues)
      : rawValues;
  if (node.name === "ABS") {
    if (values.length !== 1) throw new Error("ABS needs one value.");
    const value = numericOperand(values[0]);
    return value == null ? null : Math.abs(value);
  }
  if (node.name === "ROUND") {
    if (values.length < 1 || values.length > 2) throw new Error("ROUND needs a value, and optionally how many decimals.");
    const value = numericOperand(values[0]);
    if (value == null) return null;
    const digits = values.length === 2 ? numericOperand(values[1]) : 0;
    if (digits == null) return null;
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }
  if (node.name === "MIN" || node.name === "MAX") {
    if (!values.length) throw new Error(`${node.name} needs at least one value.`);
    const nums = values.map(asNumber);
    return node.name === "MIN" ? Math.min(...nums) : Math.max(...nums);
  }
  if (node.name === "SUM") return values.reduce((sum, value) => sum + asNumber(value), 0);
  if (node.name === "AVERAGE") {
    if (!values.length) throw new Error("AVERAGE needs at least one value.");
    return values.reduce((sum, value) => sum + asNumber(value), 0) / values.length;
  }
  if (node.name === "AND") return values.every(isTruthy) ? 1 : 0;
  if (node.name === "OR") return values.some(isTruthy) ? 1 : 0;
  if (node.name === "NOT") {
    if (values.length !== 1) throw new Error("NOT needs one value.");
    return isTruthy(values[0]) ? 0 : 1;
  }
  if (node.name === "CONCAT") return values.map((value) => (value == null ? "" : String(value))).join("");
  if (node.name === "IF") {
    if (values.length !== 3) throw new Error("IF needs a condition, a value when it's true, and a value when it's false.");
    return isTruthy(values[0]) ? values[1] : values[2];
  }
  throw new Error(`Function ${node.name} isn't available yet.`);
}

function evalNode(node, scope) {
  if (node.type === "precomputed") return node.value;
  if (node.type === "num" || node.type === "str") return node.value;
  if (node.type === "ref") return scope[node.index] ?? null;
  if (node.type === "unary") {
    const value = evalNode(node.value, scope);
    if (Array.isArray(value)) {
      return value.map((item) => {
        const number = numericOperand(item);
        if (number == null) return null;
        return node.op === "-" ? -number : number;
      });
    }
    const number = numericOperand(value);
    if (number == null) return null;
    return node.op === "-" ? -number : number;
  }
  if (node.type === "binary") return applyBinary(node.op, evalNode(node.left, scope), evalNode(node.right, scope));
  if (node.type === "cmp") return applyCompare(node.op, evalNode(node.left, scope), evalNode(node.right, scope));
  if (node.type === "filtered") {
    return applyFilter(
      evalNode(node.expr, scope),
      node.filters.map((filter) => evalNode(filter, scope)),
    );
  }
  if (node.type === "call") return evalCall(node, scope);
  return null;
}

export function listFormulaReferences(formula, columns, rows, options = {}) {
  const raw = String(formula || "").trim();
  const body = raw.startsWith("=") ? raw.slice(1).trim() : raw;
  if (!body) return [];
  try {
    return substituteColumns(body, columns, options.sheets, options.sheetId).refs;
  } catch {
    return [];
  }
}

export function formulaSuggestions(formula, caret) {
  const source = String(formula || "");
  const at = Math.max(0, Math.min(source.length, caret ?? source.length));
  const word = source.slice(0, at).match(/[A-Za-z][A-Za-z0-9]*$/);
  if (!word) return [];
  const typed = word[0];
  return FORMULA_FUNCTIONS.filter((item) => item.name.toLowerCase().startsWith(typed.toLowerCase()))
    .slice(0, 6)
    .map((item) => ({ ...item, from: at - typed.length, to: at }));
}

/**
 * One summary cell. A column name with no row, like Size, is every value in that column
 * so SUM, AVERAGE, MIN, and MAX can total it. Size[2] is still one cell.
 * Plain text is kept as written. A leading = marks an equation.
 */
export function evaluateCellFormula(formula, options = {}) {
  const raw = String(formula ?? "");
  const trimmed = raw.trim();
  if (!trimmed) return { value: "", error: "", type: "text", references: [] };
  if (!trimmed.startsWith("=")) return { value: raw, error: "", type: "text", references: [] };
  const body = trimmed.slice(1).trim();
  if (!body) return { value: "", error: "", type: "text", references: [] };
  try {
    const columns = options.columns || [];
    const rows = options.rows || [];
    const { expr, refs } = substituteColumns(body, columns, options.sheets, options.sheetId);
    const ast = parseExpression(tokenize(expr));
    const scope = refs.map((ref) => {
      const sourceRows = sheetRows(options.sheets, ref.sheetId, rows);
      if (ref.row == null) {
        // Keep row alignment so WHERE filters and Price * Size stay on the same trades.
        return sourceRows.map((row) => formulaValue(ref.column, row?.[ref.column.id]));
      }
      const sourceRow = sourceRows[ref.row - 1];
      return formulaValue(ref.column, sourceRow?.[ref.column.id]);
    });
    const value = evalNode(ast, scope);
    if (Array.isArray(value)) {
      return {
        value: "",
        error: "Use SUM, AVERAGE, MIN, or MAX around a whole column.",
        type: "number",
        references: refs,
      };
    }
    if (typeof value === "number" && !Number.isFinite(value)) {
      return { value: "", error: "", type: "number", references: refs };
    }
    return {
      value: value == null ? "" : value,
      error: "",
      type: typeof value === "string" ? "text" : "number",
      references: refs,
    };
  } catch (err) {
    return {
      value: "",
      error: err instanceof Error ? err.message : "That equation isn't valid.",
      type: "number",
      references: [],
    };
  }
}

const COLUMN_AGGREGATES = new Set(["SUM", "AVERAGE", "MIN", "MAX"]);

function astContainsFiltered(node) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "filtered") return true;
  return ["value", "left", "right", "expr"].some((key) => astContainsFiltered(node[key]))
    || (Array.isArray(node.args) && node.args.some(astContainsFiltered))
    || (Array.isArray(node.filters) && node.filters.some(astContainsFiltered));
}

function columnScope(refs, rows, sheets) {
  return refs.map((ref) => {
    const sourceRows = sheetRows(sheets, ref.sheetId, rows);
    if (ref.row == null) {
      return sourceRows.map((row) => formulaValue(ref.column, row?.[ref.column.id]));
    }
    const sourceRow = sourceRows[ref.row - 1];
    return formulaValue(ref.column, sourceRow?.[ref.column.id]);
  });
}

function evalColumnNode(node, rowScope, wholeScope, refs) {
  if (!node) return null;
  if (node.type === "filtered") return evalNode(node, wholeScope);
  if (node.type === "call" && COLUMN_AGGREGATES.has(node.name)) {
    const singleWholeColumn = node.args.length === 1 && node.args[0]?.type === "ref" && refs[node.args[0].index]?.row == null;
    if (singleWholeColumn || node.args.some(astContainsFiltered)) return evalNode(node, wholeScope);
  }
  if (node.type === "num" || node.type === "str") return node.value;
  if (node.type === "ref") return rowScope[node.index] ?? null;
  if (node.type === "unary") {
    const value = evalColumnNode(node.value, rowScope, wholeScope, refs);
    if (Array.isArray(value)) {
      return value.map((item) => {
        const number = numericOperand(item);
        if (number == null) return null;
        return node.op === "-" ? -number : number;
      });
    }
    const number = numericOperand(value);
    if (number == null) return null;
    return node.op === "-" ? -number : number;
  }
  if (node.type === "binary") {
    return applyBinary(
      node.op,
      evalColumnNode(node.left, rowScope, wholeScope, refs),
      evalColumnNode(node.right, rowScope, wholeScope, refs),
    );
  }
  if (node.type === "cmp") {
    return applyCompare(
      node.op,
      evalColumnNode(node.left, rowScope, wholeScope, refs),
      evalColumnNode(node.right, rowScope, wholeScope, refs),
    );
  }
  if (node.type === "call") {
    return evalNode(
      {
        ...node,
        args: node.args.map((arg) => ({ type: "precomputed", value: evalColumnNode(arg, rowScope, wholeScope, refs) })),
      },
      rowScope,
    );
  }
  return evalNode(node, rowScope);
}

export function evaluateColumnFormula(formula, columns, rows, options = {}) {
  const raw = String(formula || "").trim();
  const body = raw.startsWith("=") ? raw.slice(1).trim() : raw;
  const blank = { values: rows.map(() => null), error: "", type: "number", references: [] };
  if (!body) return blank;
  try {
    const { expr, refs } = substituteColumns(body, columns, options.sheets, options.sheetId);
    const ast = parseExpression(tokenize(expr));
    const wholeScope = columnScope(refs, rows, options.sheets);
    const values = rows.map((row, rowIndex) => {
      const scope = refs.map((ref) => {
        const sourceRows = sheetRows(options.sheets, ref.sheetId, rows);
        const sourceRow = ref.row == null ? sourceRows[rowIndex] : sourceRows[ref.row - 1];
        return formulaValue(ref.column, sourceRow?.[ref.column.id]);
      });
      try {
        const value = evalColumnNode(ast, scope, wholeScope, refs);
        if (Array.isArray(value)) return null;
        if (typeof value === "number" && !Number.isFinite(value)) return null;
        return value == null ? null : value;
      } catch {
        return null;
      }
    });
    const type = values.some((value) => typeof value === "string") ? "text" : "number";
    return { values, error: "", type, references: refs };
  } catch (err) {
    return {
      values: rows.map(() => null),
      error: err?.message || "Can't read that equation.",
      type: "number",
      references: listFormulaReferences(formula, columns, rows, options),
    };
  }
}
