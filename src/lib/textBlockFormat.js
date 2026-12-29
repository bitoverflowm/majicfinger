/**
 * Text-block formatting the chart-dashboard editor already persists on
 * free-text rows: `textVariant` plus `textTheme`.
 * Values are allowlisted so stored color and font tokens cannot carry markup.
 */

import {
  DEFAULT_FREE_TEXT_HEADING_THEME,
  DEFAULT_FREE_TEXT_PARAGRAPH_THEME,
} from "@/lib/dashboardFreeTextTheme";

export const TEXT_ALIGNMENTS = Object.freeze(["left", "center", "right"]);
export const TEXT_FONT_SIZES = Object.freeze(["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl"]);
export const TEXT_FONT_FAMILIES = Object.freeze(["sans", "serif", "mono"]);
export const TEXT_VARIANTS = Object.freeze(["heading", "paragraph"]);
export const TEXT_THEME_KEYS = Object.freeze([
  "textAlign",
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "color",
  "fontSize",
  "fontFamily",
]);

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function textVariantOf(value) {
  return value === "heading" ? "heading" : "paragraph";
}

export function defaultTextTheme(variant) {
  return textVariantOf(variant) === "heading"
    ? { ...DEFAULT_FREE_TEXT_HEADING_THEME }
    : { ...DEFAULT_FREE_TEXT_PARAGRAPH_THEME };
}

export function safeTextColor(value) {
  const color = String(value ?? "").trim();
  if (!color) return "";
  return HEX_COLOR.test(color) ? color.toLowerCase() : null;
}

export function sanitizeTextTheme(theme, variant) {
  const defaults = defaultTextTheme(variant);
  const src = theme && typeof theme === "object" && !Array.isArray(theme) ? theme : {};
  const color = safeTextColor(src.color);
  return {
    textAlign: TEXT_ALIGNMENTS.includes(src.textAlign) ? src.textAlign : defaults.textAlign,
    bold: src.bold == null ? defaults.bold : src.bold === true,
    italic: src.italic == null ? defaults.italic : src.italic === true,
    underline: src.underline == null ? defaults.underline : src.underline === true,
    strikethrough: src.strikethrough == null ? defaults.strikethrough : src.strikethrough === true,
    color: color == null ? "" : color,
    fontSize: TEXT_FONT_SIZES.includes(src.fontSize) ? src.fontSize : defaults.fontSize,
    fontFamily: TEXT_FONT_FAMILIES.includes(src.fontFamily) ? src.fontFamily : defaults.fontFamily,
  };
}

export function textThemePatchProblem(partial) {
  if (!partial || typeof partial !== "object" || Array.isArray(partial)) {
    return "text.style needs format fields from the editor theme.";
  }
  const unknown = Object.keys(partial).filter((key) => !TEXT_THEME_KEYS.includes(key) && key !== "textVariant");
  if (unknown.length) return `Unknown text format field ${unknown[0]}.`;
  if (partial.textAlign != null && !TEXT_ALIGNMENTS.includes(partial.textAlign)) {
    return "textAlign must be left, center, or right.";
  }
  if (partial.fontSize != null && !TEXT_FONT_SIZES.includes(partial.fontSize)) {
    return "fontSize must be one of the editor sizes.";
  }
  if (partial.fontFamily != null && !TEXT_FONT_FAMILIES.includes(partial.fontFamily)) {
    return "fontFamily must be sans, serif, or mono.";
  }
  if (partial.color != null && safeTextColor(partial.color) == null) {
    return "color must be empty or a hex value.";
  }
  if (partial.textVariant != null && !TEXT_VARIANTS.includes(partial.textVariant)) {
    return "textVariant must be heading or paragraph.";
  }
  for (const key of ["bold", "italic", "underline", "strikethrough"]) {
    if (partial[key] != null && typeof partial[key] !== "boolean") return `${key} must be a boolean.`;
  }
  return "";
}

export function mergeTextTheme(current, partial, variant) {
  const base = sanitizeTextTheme(current, variant);
  const next = { ...base };
  for (const key of TEXT_THEME_KEYS) {
    if (partial[key] != null) next[key] = partial[key];
  }
  return sanitizeTextTheme(next, variant);
}
