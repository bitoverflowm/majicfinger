/**
 * Centaur `source.text` is stored as Telegram HTML subset or escaped X plain text.
 * Strip tags and decode entities once; never insert as raw HTML.
 * Same approach as https://github.com/centaur-io/centaur-api-examples/blob/main/lib/source-text.ts
 */

const TAG = /<\/?[a-z][^<>]*>/gi;
const ENTITY = /&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|(amp|lt|gt|quot|apos));/g;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** @param {string | null | undefined} html */
export function sourceText(html) {
  if (html == null) return "";
  const raw = String(html);
  if (!raw) return "";
  return raw
    .replace(TAG, "")
    .replace(ENTITY, (entity, decimal, hex, name) => {
      if (name) return NAMED[name] || entity;
      const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
      const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
      return valid ? String.fromCodePoint(code) : entity;
    });
}
