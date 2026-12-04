/**
 * Structure tests for the Equations / formula help catalog.
 */
import assert from "node:assert/strict";
import {
  FORMULA_CATALOG_CATEGORIES,
  FORMULA_CATALOG_EXTRA,
  FORMULA_FUNCTIONS,
  FORMULA_REFERENCE_NOTES,
  listFormulaEquationsCatalog,
} from "./columnFormula.js";

const REQUIRED_NAMES = [
  "SUM",
  "AVERAGE",
  "IF",
  "SUMIF",
  "COUNTIF",
  "PRODUCT",
  "XLOOKUP",
  "FILTER",
  "UNIQUE",
  "GROUP",
];

const catalog = listFormulaEquationsCatalog();
const names = new Set(catalog.map((item) => item.name));

for (const name of REQUIRED_NAMES) {
  assert.ok(names.has(name), `catalog must include ${name}`);
}

for (const item of catalog) {
  assert.equal(typeof item.name, "string");
  assert.ok(item.name.length > 0, "name required");
  assert.equal(typeof item.format, "string");
  assert.ok(item.format.length > 0, `format required for ${item.name}`);
  assert.equal(typeof item.description, "string");
  assert.ok(item.description.length > 0, `description required for ${item.name}`);
  assert.ok(
    FORMULA_CATALOG_CATEGORIES.includes(item.category) || item.category === "Patterns",
    `unexpected category ${item.category} for ${item.name}`,
  );
}

assert.ok(FORMULA_FUNCTIONS.every((item) => names.has(item.name)));
assert.ok(FORMULA_CATALOG_EXTRA.every((item) => names.has(item.name)));
assert.equal(catalog.length, FORMULA_FUNCTIONS.length + FORMULA_CATALOG_EXTRA.length);

const whereNotes = FORMULA_REFERENCE_NOTES.filter((item) => /WHERE/i.test(item.format));
assert.ok(whereNotes.length >= 1, "WHERE sugar must stay documented as supported");
assert.ok(
  whereNotes.some((item) => /still supported/i.test(item.description)),
  "WHERE notes should say sugar is still supported",
);

const arithmetic = FORMULA_REFERENCE_NOTES.filter((item) => /[+\/*]/.test(item.format));
assert.ok(arithmetic.length >= 3, "catalog references should cover + * / percentage patterns");

const pointerish = FORMULA_REFERENCE_NOTES.some((item) => /'[A-Za-z][^']*'!/.test(item.format));
assert.ok(pointerish, "examples should include click-as-pointer 'Sheet'!Column refs");

console.log("columnFormula.catalog.test.js ok");
