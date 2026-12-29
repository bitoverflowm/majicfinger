import { isTailwindChartColor } from "./tailwindChartColors";

export const LABEL_FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32];
export const LABEL_FONT_WEIGHTS = [
  { value: "400", label: "Regular" },
  { value: "500", label: "Medium" },
  { value: "600", label: "Semibold" },
  { value: "700", label: "Bold" },
];
export const LABEL_FONT_STYLES = [
  { value: "normal", label: "Normal" },
  { value: "italic", label: "Italic" },
];
export const TEXT_FONTS = [
  { value: "sans", label: "Sans", css: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif" },
  { value: "serif", label: "Serif", css: "ui-serif, Georgia, Cambria, serif" },
  { value: "mono", label: "Mono", css: "var(--font-geist-mono), ui-monospace, SFMono-Regular, monospace" },
];

export const LABEL_FORMAT_KEYS = ["labelFontSize", "labelFontWeight", "labelFontStyle"];

export const CHART_TEXT_FIELDS = [
  { role: "title", label: "Chart title", option: "title" },
  { role: "subtitle", label: "Subtitle", option: "subtitle" },
  { role: "sourceCaption", label: "Source", option: "sourceCaption" },
  { role: "centerLabel", label: "Center label", option: "centerLabel" },
  { role: "xLabel", label: "X axis title", option: "xLabel" },
  { role: "yLabel", label: "Y axis title", option: "yLabel" },
  { role: "referenceLabel", label: "Reference line label", option: "referenceLabel" },
  { role: "tooltipTitle", label: "Tooltip title", option: "tooltipTitle" },
  { role: "symbol", label: "Symbol", option: "symbol" },
  { role: "name", label: "Name", option: "name" },
  { role: "compareLabel", label: "Comparison label", option: "compareLabel" },
  { role: "label", label: "Label", option: "label" },
  { role: "deltaLabel", label: "Change description", option: "deltaLabel" },
  { role: "caption", label: "Caption", option: "caption" },
];

export const FORMAT_ONLY_ROLES = [
  { role: "chartLabel", label: "Chart labels" },
  { role: "legend", label: "Legend" },
  { role: "axis", label: "Axis labels" },
  { role: "sample", label: "Sample data" },
];

export function chartTextFields(options = []) {
  const keys = new Set(options.map((option) => option.key));
  const fields = CHART_TEXT_FIELDS.filter((field) => field.role === "sourceCaption" || keys.has(field.option));
  return [...fields, ...FORMAT_ONLY_ROLES];
}

export function textFormatKey(role) {
  return `${role}Format`;
}

export function isTextFormatKey(key) {
  return typeof key === "string" && key.endsWith("Format");
}

function fontCss(family) {
  return TEXT_FONTS.find((item) => item.value === family)?.css || TEXT_FONTS[0].css;
}

export function defaultTextFormat(role, options = {}) {
  const base = {
    fontSize: 12,
    fontWeight: "400",
    fontStyle: "normal",
    fontFamily: "sans",
    underline: false,
    color: "",
  };
  if (role === "title") return { ...base, fontSize: 16, fontWeight: "500" };
  if (role === "subtitle") return { ...base, fontSize: 11 };
  if (role === "sourceCaption" || role === "sample") return { ...base, fontSize: 10 };
  if (role === "axis") return { ...base, fontSize: Number(options.fontSize) || 11 };
  if (role === "legend") return { ...base, fontSize: 11 };
  if (role === "tooltipTitle") return { ...base, fontSize: Number(options.tooltipFontSize) || 12, fontWeight: "500" };
  if (role === "symbol" || role === "name") return { ...base, fontFamily: "mono" };
  return base;
}

function parseStoredFormat(value) {
  if (!value || typeof value !== "string") return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeFormat(input, fallback) {
  const size = Number(input?.fontSize);
  const weight = String(input?.fontWeight || fallback.fontWeight);
  const family = String(input?.fontFamily || fallback.fontFamily);
  return {
    fontSize: LABEL_FONT_SIZES.includes(size) ? size : fallback.fontSize,
    fontWeight: LABEL_FONT_WEIGHTS.some((item) => item.value === weight) ? weight : fallback.fontWeight,
    fontStyle: input?.fontStyle === "italic" ? "italic" : "normal",
    fontFamily: TEXT_FONTS.some((item) => item.value === family) ? family : fallback.fontFamily,
    underline: input?.underline === true || input?.underline === "true",
    color: isTailwindChartColor(input?.color) ? String(input.color).toLowerCase() : "",
  };
}

export function readTextFormat(options = {}, role, defaults) {
  const fallback = defaults || defaultTextFormat(role, options);
  const stored = parseStoredFormat(options[textFormatKey(role)]);
  const legacy = role === "chartLabel" || role === "label"
    ? {
        fontSize: options.labelFontSize,
        fontWeight: options.labelFontWeight,
        fontStyle: options.labelFontStyle,
      }
    : {};
  return normalizeFormat({ ...fallback, ...legacy, ...(stored || {}) }, fallback);
}

export function readLabelFormat(options = {}) {
  return readTextFormat(options, "chartLabel");
}

export function readTextFormats(options = {}) {
  const roles = [...CHART_TEXT_FIELDS.map((field) => field.role), ...FORMAT_ONLY_ROLES.map((field) => field.role)];
  return Object.fromEntries(roles.map((role) => [role, readTextFormat(options, role)]));
}

export function textFormatPatch(role, format) {
  const next = normalizeFormat(format, defaultTextFormat(role));
  const patch = {
    [textFormatKey(role)]: JSON.stringify(next),
  };
  if (role === "chartLabel") {
    patch.labelFontSize = next.fontSize;
    patch.labelFontWeight = next.fontWeight;
    patch.labelFontStyle = next.fontStyle;
  }
  return patch;
}

export function textCss(format = {}) {
  const next = normalizeFormat(format, defaultTextFormat("label"));
  return {
    fontSize: next.fontSize,
    fontWeight: next.fontWeight,
    fontStyle: next.fontStyle,
    fontFamily: fontCss(next.fontFamily),
    textDecoration: next.underline ? "underline" : "none",
    ...(next.color ? { color: next.color } : {}),
  };
}

export function svgTextProps(format) {
  const next = normalizeFormat(format || {}, defaultTextFormat("label"));
  return {
    fontSize: next.fontSize,
    fontWeight: next.fontWeight,
    fontStyle: next.fontStyle,
    fontFamily: fontCss(next.fontFamily),
    textDecoration: next.underline ? "underline" : undefined,
    ...(next.color ? { fill: next.color } : {}),
  };
}

export function editableTextRole(role) {
  return CHART_TEXT_FIELDS.some((field) => field.role === role);
}
