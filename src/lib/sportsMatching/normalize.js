/**
 * Shared string normalization for sports name matching.
 * Lookups stay offline against the checked-in dictionary.
 */

/**
 * @param {unknown} value
 * @returns {string}
 */
export function str(value) {
  return String(value ?? "").trim();
}

/**
 * Lowercase, strip diacritics, collapse punctuation to spaces.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeSportsText(value) {
  return str(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Uppercase abbreviation without spaces/punctuation.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeAbbreviation(value) {
  return str(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * @param {Iterable<string>} values
 * @returns {string[]}
 */
export function uniqueNormalized(values) {
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const value of values || []) {
    const key = normalizeSportsText(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(str(value));
  }
  return out;
}
