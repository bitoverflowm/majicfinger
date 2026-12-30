/**
 * Chart control catalog derived from the product schema.
 * chartDesign.js owns types, styles, mapping fields and option keys.
 * chartLabelFormat.js owns the latest label and text format controls.
 */

import {
  CHART_TYPES,
  chartOptions,
  getChartType,
} from "@/lib/chartDesign";
import {
  CHART_TEXT_FIELDS,
  LABEL_FONT_SIZES,
  LABEL_FONT_STYLES,
  LABEL_FONT_WEIGHTS,
  LABEL_FORMAT_KEYS,
  TEXT_FONTS,
  textFormatKey,
} from "@/components/dashboardComposer/chartDesign/chartLabelFormat";

const FORMAT_ONLY_ROLES = ["chartLabel", "legend", "axis", "sample"];

export const CHART_EXTRA_TEXT_KEYS = Object.freeze(["sourceCaption"]);
export const CHART_EXTRA_OPTION_KEYS = Object.freeze(["annotations", "overlays"]);

export function listChartTypes() {
  return CHART_TYPES.map((chart) => ({
    id: chart.id,
    label: chart.label,
    styles: chart.styles.map((style) => style.id),
    fields: chart.fields.map((field) => ({
      key: field.key,
      label: field.label,
      accepts: field.accepts,
      multi: !!field.multi,
      optional: !!field.optional,
    })),
    optionKeys: chartOptions(chart.id).map((option) => option.key),
  }));
}

export function listChartTextControls() {
  const roles = [
    ...CHART_TEXT_FIELDS.map((field) => field.role),
    ...FORMAT_ONLY_ROLES,
  ];
  return {
    textFields: CHART_TEXT_FIELDS.map((field) => field.role),
    formatRoles: roles,
    formatKeys: roles.map((role) => textFormatKey(role)),
    labelFormatKeys: [...LABEL_FORMAT_KEYS],
    extraTextKeys: [...CHART_EXTRA_TEXT_KEYS],
    fonts: TEXT_FONTS.map((font) => font.value),
    sizes: [...LABEL_FONT_SIZES],
    weights: LABEL_FONT_WEIGHTS.map((weight) => weight.value),
    styles: LABEL_FONT_STYLES.map((style) => style.value),
  };
}

/** Every control a Jarvis chart command must be able to set. */
export function listChartCommandControls() {
  const controls = [];
  for (const chart of listChartTypes()) {
    controls.push({ kind: "type", type: chart.id, key: "type" });
    for (const style of chart.styles) {
      controls.push({ kind: "style", type: chart.id, key: style });
    }
    for (const field of chart.fields) {
      controls.push({ kind: "mapping", type: chart.id, key: field.key, multi: field.multi, accepts: field.accepts });
    }
    for (const key of chart.optionKeys) {
      controls.push({ kind: "option", type: chart.id, key });
    }
    for (const key of CHART_EXTRA_OPTION_KEYS) {
      controls.push({ kind: "option", type: chart.id, key });
    }
    for (const key of CHART_EXTRA_TEXT_KEYS) {
      controls.push({ kind: "text", type: chart.id, key });
    }
    for (const key of LABEL_FORMAT_KEYS) {
      controls.push({ kind: "labelFormat", type: chart.id, key });
    }
    for (const role of listChartTextControls().formatRoles) {
      controls.push({ kind: "textFormat", type: chart.id, key: textFormatKey(role), role });
    }
  }
  return controls;
}

export function optionSpec(type, key) {
  return chartOptions(type).find((option) => option.key === key) || null;
}

export function mappingField(type, key) {
  const def = getChartType(type);
  return def?.fields.find((field) => field.key === key) || null;
}

export function isChartTextOption(type, key) {
  if (CHART_EXTRA_TEXT_KEYS.includes(key)) return true;
  const spec = optionSpec(type, key);
  return spec?.kind === "text";
}

export function knownChartOptionKey(type, key) {
  if (CHART_EXTRA_TEXT_KEYS.includes(key)) return true;
  if (CHART_EXTRA_OPTION_KEYS.includes(key)) return true;
  if (LABEL_FORMAT_KEYS.includes(key)) return true;
  if (optionSpec(type, key)) return true;
  if (typeof key === "string" && key.endsWith("Format")) {
    return listChartTextControls().formatKeys.includes(key);
  }
  return false;
}

const COLOR_FIELD_ALIASES = new Set(["base", "base color", "main color", "bar color", "series", "series color"]);

/** Resolve a spoken or model field name to the product option key for this chart type. */
export function resolveChartOptionKey(type, key) {
  const raw = String(key || "").trim();
  if (!raw || knownChartOptionKey(type, raw)) return raw;
  const needle = raw.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  const labeled = chartOptions(type).find((option) => String(option.label || "").toLowerCase() === needle);
  if (labeled) return labeled.key;
  if (COLOR_FIELD_ALIASES.has(needle) && knownChartOptionKey(type, "color")) return "color";
  return raw;
}
