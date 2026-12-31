/**
 * Typed chart patches. Canonical state is chartDesign; values are validated
 * against chartDesign.cleanChartDesign plus persisted extra label/text keys.
 */

import {
  autoMapping,
  chartMappingColumns,
  cleanChartDesign,
  compatibleColumns,
  describeColumns,
  getChartStyle,
  getChartType,
  resolveMapping,
  resolveOptions,
} from "@/lib/chartDesign";
import { chartSeriesId, listChartSeries } from "@/lib/chartSeriesBinding";
import { cleanSavedChartDesign } from "@/lib/cleanChartDesign";
import {
  LABEL_FONT_SIZES,
  LABEL_FONT_STYLES,
  LABEL_FONT_WEIGHTS,
  defaultTextFormat,
  isTextFormatKey,
  readTextFormat,
  textFormatKey,
  textFormatPatch,
} from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import {
  CHART_EXTRA_OPTION_KEYS,
  CHART_EXTRA_TEXT_KEYS,
  knownChartOptionKey,
  listChartTextControls,
  mappingField,
  optionSpec,
  resolveChartFontWeight,
  resolveChartOptionKey,
  resolveChartTextRole,
} from "./chartCatalog.js";
import { exactChartColor } from "../ui/referenceResolve.js";
import { safePlainText } from "./safeText.js";
import { cleanCitation, nextCitationNumber, readCitations } from "@/components/dashboardComposer/chartDesign/chartCitations";
import { annotationsFromDraft, cleanChartAnnotations } from "@/lib/chartAnnotations";
import {
  annotationOverlay,
  cleanChartOverlays,
  newChartOverlay,
  readChartOverlays,
  withChartOverlays,
} from "@/lib/chartOverlays";

const PRESERVE_ON_TYPE_OR_STYLE = new Set([
  "title",
  "subtitle",
  "color",
  "color2",
  "color3",
  "color4",
  "color5",
  "color6",
  "palette",
  "background",
  "sourceCaption",
  "labelFontSize",
  "labelFontWeight",
  "labelFontStyle",
  "citations",
  "annotations",
  "overlays",
  "grid",
  "legend",
  "legendPosition",
  "yScale",
  "xScale",
]);

function keepPreservedOption(key) {
  return PRESERVE_ON_TYPE_OR_STYLE.has(key) || String(key).startsWith("tooltip") || isTextFormatKey(key);
}

function extraOptions(options = {}) {
  const out = {};
  for (const [key, value] of Object.entries(options || {})) {
    if (
      CHART_EXTRA_TEXT_KEYS.includes(key) ||
      CHART_EXTRA_OPTION_KEYS.includes(key) ||
      key === "labelFontSize" ||
      key === "labelFontWeight" ||
      key === "labelFontStyle" ||
      isTextFormatKey(key) ||
      key === "citations"
    ) {
      out[key] = value;
    }
  }
  return out;
}

/** Persist through both cleaners: catalog validation, then saved extra keys. */
export function canonicalizeChartDesign(design) {
  const catalog = cleanChartDesign(design);
  if (!catalog) return null;
  const extras = extraOptions(design?.options);
  const merged = {
    ...catalog,
    options: { ...catalog.options, ...extras },
  };
  return cleanSavedChartDesign(merged);
}

function fail(message, extras = {}) {
  const error = new Error(message);
  error.code = extras.code || "CHART_PATCH_INVALID";
  error.status = extras.status || "error";
  error.followUp = extras.followUp;
  error.data = extras.data;
  return error;
}

function validateCatalogValue(type, key, value) {
  if (CHART_EXTRA_TEXT_KEYS.includes(key)) {
    if (typeof value !== "string") throw fail(`${key} must be text`);
    return safePlainText(value, 200);
  }
  if (key === "annotations") {
    if (!Array.isArray(value)) throw fail("annotations must be a list of annotation records");
    return cleanChartAnnotations(value);
  }
  if (key === "overlays") {
    if (!Array.isArray(value)) throw fail("overlays must be a list of overlay records");
    return cleanChartOverlays(value);
  }
  if (key === "labelFontSize") {
    const size = Number(value);
    if (!LABEL_FONT_SIZES.includes(size)) throw fail(`labelFontSize must be one of ${LABEL_FONT_SIZES.join(", ")}`);
    return size;
  }
  if (key === "labelFontWeight") {
    const weight = String(value);
    if (!LABEL_FONT_WEIGHTS.some((item) => item.value === weight)) throw fail("labelFontWeight must be 400, 500, 600, or 700");
    return weight;
  }
  if (key === "labelFontStyle") {
    const style = String(value);
    if (!LABEL_FONT_STYLES.some((item) => item.value === style)) throw fail("labelFontStyle must be normal or italic");
    return style;
  }
  if (isTextFormatKey(key) && !optionSpec(type, key)) {
    if (!listChartTextControls().formatKeys.includes(key)) throw fail(`Unknown text format key ${key}`);
    const role = key.slice(0, -"Format".length);
    const parsed = typeof value === "string" ? safeJson(value) : value;
    if (!parsed || typeof parsed !== "object") throw fail(`${key} must be a text format object`);
    return textFormatPatch(role, { ...defaultTextFormat(role), ...parsed })[key];
  }
  const spec = optionSpec(type, key);
  if (!spec) throw fail(`Chart type ${type} has no control ${key}`, { followUp: "Ask which chart controls are available." });
  if (spec.kind === "boolean") {
    if (typeof value !== "boolean") throw fail(`${key} must be true or false`);
    return value;
  }
  if (spec.kind === "number") {
    if (value === "" && spec.optional) return "";
    const n = Number(value);
    if (!Number.isFinite(n)) throw fail(`${key} must be a finite number`);
    return Math.min(spec.max ?? Infinity, Math.max(spec.min ?? -Infinity, n));
  }
  if (spec.kind === "text") {
    if (typeof value !== "string" && typeof value !== "number") throw fail(`${key} must be text`);
    return safePlainText(value, 200);
  }
  if (spec.kind === "color") {
    if (value === "") return "";
    const exact = exactChartColor(value);
    if (!exact) throw fail(`${key} must be an exact #rrggbb color`);
    return exact;
  }
  if (spec.kind === "select") {
    if (!spec.choices.some((choice) => choice.value === value)) {
      throw fail(`${key} must be one of ${spec.choices.map((choice) => choice.value).join(", ")}`);
    }
    return value;
  }
  if (spec.kind === "columns") {
    if (!Array.isArray(value)) throw fail(`${key} must be a list of column indexes`);
    return [...new Set(value.filter((item) => Number.isInteger(item) && item >= 0 && item < 80))].slice(0, 80);
  }
  throw fail(`Unsupported control kind for ${key}`);
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function mappingColorEntries(args) {
  if (args?.mapping && typeof args.mapping === "object" && !Array.isArray(args.mapping)) {
    return Object.entries(args.mapping);
  }
  const field = args?.field || args?.key;
  if (!field) return [];
  return [[field, args.value ?? args.color]];
}

/** Line and similar charts store series color as an option, not a mapping field. */
export function colorOptionPatchesFromMappingArgs(design, args) {
  const current = canonicalizeChartDesign(design);
  if (!current) return null;
  const entries = mappingColorEntries(args);
  if (!entries.length) return null;
  const patches = [];
  for (const [fieldKey, raw] of entries) {
    if (mappingField(current.type, fieldKey)) return null;
    const key = resolveChartOptionKey(current.type, fieldKey);
    const spec = optionSpec(current.type, key);
    if (!knownChartOptionKey(current.type, key) || spec?.kind !== "color") return null;
    patches.push({ field: key, value: raw });
  }
  return patches.length ? patches : null;
}

export function applyChartOptionPatch(design, patches) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  const nextOptions = { ...(current.options || {}) };
  const changed = [];
  for (const patch of patches) {
    const key = resolveChartOptionKey(current.type, patch.field || patch.key);
    if (!key) throw fail("Each chart patch needs a field");
    if (!knownChartOptionKey(current.type, key)) {
      throw fail(`Chart type ${current.type} does not support ${key}`);
    }
    nextOptions[key] = validateCatalogValue(current.type, key, patch.value);
    changed.push(key);
  }
  let nextDesign = { ...current, options: nextOptions };
  if (changed.includes("overlays")) {
    nextDesign = withChartOverlays(nextDesign, nextOptions.overlays);
  } else if (changed.includes("annotations")) {
    const overlays = readChartOverlays(nextDesign).filter((overlay) => overlay.kind !== "annotation");
    const items = nextOptions.annotations || [];
    if (items.length) {
      overlays.unshift({
        ...(annotationOverlay(current) || newChartOverlay("annotation")),
        kind: "annotation",
        items,
      });
    }
    nextDesign = withChartOverlays(nextDesign, overlays);
  }
  const next = canonicalizeChartDesign(nextDesign);
  if (!next) throw fail("Patched chart design was rejected");
  return { design: next, changed };
}

function bindAnnotationSource(items, sheet) {
  const sourceId = String(sheet?.id || "");
  const sourceTabId = String(sheet?.tabId || "");
  const datasetId = String(sheet?.datasetId || "");
  return cleanChartAnnotations(items).map((item) => {
    const given = String(item.sourceId || "");
    if (given && given !== sourceId && given !== datasetId) {
      throw fail("Annotation source must be the bound sheet or its canonical dataset id", {
        followUp: "Use the chart's source sheet id or dataset id.",
      });
    }
    return {
      ...item,
      sourceId: sourceId || item.sourceId,
      ...(sourceTabId ? { sourceTabId } : {}),
    };
  });
}

function parseAnnotationValue(value) {
  if (typeof value !== "string") return value;
  const raw = value.trim();
  if (!raw) return value;
  try {
    return JSON.parse(raw);
  } catch {
    return value;
  }
}

function columnLetter(index) {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function plottedYIndexes(design, sheet) {
  const columns = describeColumns(sheet);
  const mapping = resolveMapping(design, columns);
  const y = mapping?.y;
  if (Array.isArray(y)) return y.map(Number).filter((item) => Number.isInteger(item) && item >= 0);
  return Number.isInteger(y) ? [y] : [];
}

function annotationSeriesModel(design, sheet) {
  const columns = describeColumns(sheet);
  const mapping = resolveMapping(design, columns);
  const rows = (Array.isArray(sheet?.rows) ? sheet.rows : []).map((cells, index) => ({
    cells: Array.isArray(cells) ? cells : [],
    index,
  }));
  return {
    def: { id: design?.type },
    mapping,
    rows,
    titleOf: (column) => columns[column]?.title || sheet?.columns?.[column]?.title || `Column ${column + 1}`,
  };
}

function resolveAnnotationSeriesId(design, sheet, hint) {
  const ys = plottedYIndexes(design, sheet);
  const columns = Array.isArray(sheet?.columns) ? sheet.columns : [];
  const series = listChartSeries(annotationSeriesModel(design, sheet));
  const raw = String(hint || "").trim();
  if (!raw) {
    if (series.length === 1) return series[0].id;
    throw fail("Annotation needs the plotted series", {
      followUp: "Send the series column title, column letter, group name, or series id.",
    });
  }
  const exact = series.find((item) => item.id === raw);
  if (exact) return exact.id;
  const needle = raw.toLowerCase();
  const named = series.filter((item) => (
    String(item.label || "").toLowerCase() === needle
    || (item.group != null && String(item.group).toLowerCase() === needle)
  ));
  if (named.length === 1) return named[0].id;
  if (named.length > 1) {
    throw fail(`Annotation series ${raw} matches more than one plotted series`, {
      followUp: "Send the plotted series id.",
    });
  }
  if (ys.some((y) => chartSeriesId(y) === raw) && series.some((item) => item.id === raw)) return raw;
  const columnIndex = columns.findIndex((column, index) => (
    String(column?.title || "").toLowerCase() === needle
    || String(column?.id || "").toLowerCase() === needle
    || columnLetter(index).toLowerCase() === needle
  ));
  if (columnIndex >= 0 && ys.includes(columnIndex)) {
    const matches = series.filter((item) => item.y === columnIndex && item.overlayId == null);
    if (matches.length === 1) return matches[0].id;
    if (matches.length > 1) {
      throw fail(`Annotation series ${raw} matches more than one plotted series`, {
        followUp: "Send the group name or the plotted series id.",
      });
    }
  }
  throw fail(`Annotation series ${raw} is not a plotted series`, {
    followUp: "Use the chart's plotted series id, its sheet column, or its group name.",
  });
}

function spokenAnnotationRecords(value, sheet) {
  let parsed = parseAnnotationValue(value);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    if (Array.isArray(parsed.annotations)) parsed = parsed.annotations;
    else if (Array.isArray(parsed.items)) parsed = parsed.items;
    else if (parsed.mode || parsed.rows || parsed.cells || parsed.columns) return annotationsFromDraft(parsed, sheet);
    else if (parsed.x || parsed.timestamp || parsed.time || parsed.label) parsed = [parsed];
  }
  if (!Array.isArray(parsed)) throw fail("annotations must be a list or a sheet-row draft");
  return parsed.map((item) => {
    if (!item || typeof item !== "object") return item;
    const x = item.x || item.timestamp || item.time;
    return {
      ...item,
      ...(x != null && x !== "" ? { x: String(x) } : {}),
      seriesHint: item.seriesId || item.series || item.seriesName || "",
    };
  });
}

export function applyChartAnnotationPatch(design, value, sheet) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  if (!sheet?.id) throw fail("Annotations need the bound sheet.", { status: "no_data", code: "CHART_NO_DATA" });
  const drafted = spokenAnnotationRecords(value, sheet).map((item) => ({
    ...item,
    sourceId: item?.sourceId || sheet.id,
    seriesId: resolveAnnotationSeriesId(current, sheet, item?.seriesHint || item?.seriesId || ""),
  }));
  const items = bindAnnotationSource(drafted, sheet);
  return applyChartOptionPatch(current, [{ field: "annotations", value: items }]);
}

export function applyChartOverlayPatch(design, value, sheet) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  if (!Array.isArray(value)) throw fail("overlays must be a list of overlay records");
  const sourceId = String(sheet?.id || "");
  const datasetId = String(sheet?.datasetId || "");
  const overlays = cleanChartOverlays(value).map((overlay) => {
    const given = String(overlay.sourceId || "");
    if (given && sourceId && given !== sourceId && given !== datasetId) {
      throw fail("Overlay source must be the bound sheet or its canonical dataset id");
    }
    if (overlay.kind === "annotation") {
      return {
        ...overlay,
        ...(sourceId ? { sourceId } : {}),
        items: bindAnnotationSource(overlay.items || [], sheet || { id: overlay.sourceId }),
      };
    }
    return sourceId ? { ...overlay, sourceId: overlay.sourceId || sourceId } : overlay;
  });
  if (!overlays.some((overlay) => overlay.kind === "annotation")) {
    const existing = annotationOverlay(current);
    if (existing) overlays.unshift(existing);
  }
  return applyChartOptionPatch(current, [{ field: "overlays", value: overlays }]);
}

export function applyChartTextPatch(design, args) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  const role = resolveChartTextRole(args.role);
  const controls = listChartTextControls();
  if (!controls.formatRoles.includes(role) && role !== "sourceCaption") {
    throw fail(`Unknown chart text role ${role || "(missing)"}`);
  }
  const nextOptions = { ...(current.options || {}) };
  const changed = [];
  if (args.text != null) {
    const option = role === "sourceCaption" ? "sourceCaption" : controls.textFields.includes(role) ? role : "";
    if (!option) throw fail(`${role} is format-only; send a format patch`);
    if (option !== "sourceCaption" && !optionSpec(current.type, option) && option !== "title" && option !== "subtitle") {
      // title/subtitle are common; other text fields must exist on this type or be sourceCaption
      if (!knownChartOptionKey(current.type, option) && option !== "sourceCaption") {
        throw fail(`Chart type ${current.type} has no text field ${option}`);
      }
    }
    if (option !== "sourceCaption" && !optionSpec(current.type, option) && !["title", "subtitle"].includes(option)) {
      throw fail(`Chart type ${current.type} has no text field ${option}`);
    }
    nextOptions[option] = safePlainText(args.text, 200);
    changed.push(option);
  }
  if (args.format && typeof args.format === "object") {
    const format = { ...args.format };
    if (format.fontWeight != null) format.fontWeight = resolveChartFontWeight(format.fontWeight);
    Object.assign(nextOptions, textFormatPatch(role === "sourceCaption" ? "sourceCaption" : role, {
      ...readTextFormat(nextOptions, role === "sourceCaption" ? "sourceCaption" : role),
      ...format,
    }));
    changed.push(textFormatKey(role === "sourceCaption" ? "sourceCaption" : role));
  }
  if (!changed.length) throw fail("Text patch needs text and/or format");
  const next = canonicalizeChartDesign({ ...current, options: nextOptions });
  return { design: next, changed };
}

function columnIndexById(sheet, columnId) {
  const id = String(columnId || "").trim();
  if (!id) return null;
  const columns = sheet?.columns || [];
  const index = columns.findIndex((column, i) => String(column.id || i) === id || String(column.title) === id);
  return index >= 0 ? index : null;
}

export function applyChartMappingPatch(design, args, sheet) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  if (!sheet) throw fail("Chart mapping needs the bound sheet", { status: "no_data", code: "CHART_NO_DATA" });
  const columns = chartMappingColumns(sheet, { selected: true, columns: (sheet.columns || []).map((_, i) => i) }, current);
  const described = columns.length ? columns : describeColumns(sheet);
  const mapping = { ...(current.mapping || {}) };
  const entries = args.mapping && typeof args.mapping === "object" && !Array.isArray(args.mapping)
    ? Object.entries(args.mapping)
    : args.field
      ? [[args.field, args.columnIndex ?? args.columnId ?? args.value]]
      : [];
  if (!entries.length) throw fail("Mapping patch needs field and column");
  for (const [fieldKey, raw] of entries) {
    const field = mappingField(current.type, fieldKey);
    if (!field) throw fail(`Chart type ${current.type} has no mapping field ${fieldKey}`);
    const resolveOne = (value) => {
      if (value === "" || value == null) return "";
      if (typeof value === "string" && !/^\d+$/.test(value)) {
        const index = columnIndexById(sheet, value);
        if (index == null) throw fail(`Column ${value} is not on the bound sheet`);
        return index;
      }
      const index = Number(value);
      if (!Number.isInteger(index) || index < 0) throw fail(`${fieldKey} needs a column index or column id`);
      return index;
    };
    const allowed = new Set(compatibleColumns(field, described).map((column) => column.index));
    if (field.multi) {
      const list = Array.isArray(raw) ? raw : [raw];
      const indexes = list.map(resolveOne).filter((item) => item !== "");
      const incompatible = indexes.filter((index) => !allowed.has(index));
      if (incompatible.length) {
        throw fail(`Mapping ${fieldKey} is incompatible with the selected columns`, {
          code: "CHART_MAPPING_INCOMPATIBLE",
          followUp: "Pick a numeric column for this field.",
          data: { field: fieldKey, accepts: field.accepts, alternatives: [...allowed] },
        });
      }
      mapping[fieldKey] = indexes;
    } else {
      const index = resolveOne(raw);
      if (index !== "" && !allowed.has(index)) {
        throw fail(`Mapping ${fieldKey} is incompatible with column ${index}`, {
          code: "CHART_MAPPING_INCOMPATIBLE",
          followUp: `This field accepts ${field.accepts} columns.`,
          data: { field: fieldKey, accepts: field.accepts, alternatives: [...allowed] },
        });
      }
      mapping[fieldKey] = index;
    }
  }
  const next = canonicalizeChartDesign({ ...current, mapping });
  return { design: next, changed: entries.map(([key]) => key), resolved: resolveMapping(next, described) };
}

export function changeChartType(design, nextType, nextStyle) {
  const def = getChartType(nextType);
  if (!def) throw fail(`Unknown chart type ${nextType}`);
  const style = getChartStyle(def.id, nextStyle || def.styles[0].id);
  const preserved = {};
  for (const [key, value] of Object.entries(design?.options || {})) {
    if (keepPreservedOption(key)) preserved[key] = value;
  }
  const next = canonicalizeChartDesign({
    type: def.id,
    style: style.id,
    mapping: {},
    options: preserved,
  });
  return { design: next, changed: ["type", "style"] };
}

export function changeChartStyle(design, nextStyle) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  const styles = getChartType(current.type)?.styles || [];
  if (!styles.some((item) => item.id === nextStyle)) {
    throw fail(`Chart type ${current.type} has no style ${nextStyle}`);
  }
  const style = getChartStyle(current.type, nextStyle);
  const preserved = {};
  for (const [key, value] of Object.entries(current.options || {})) {
    if (keepPreservedOption(key)) preserved[key] = value;
  }
  const next = canonicalizeChartDesign({
    ...current,
    style: style.id,
    options: preserved,
  });
  return { design: next, changed: ["style"] };
}

export function defaultDesignForSheet(type, style, sheet, title) {
  const def = getChartType(type);
  if (!def) throw fail(`Unknown chart type ${type}`);
  const chosenStyle = getChartStyle(def.id, style || def.styles[0].id);
  const columns = describeColumns(sheet);
  const mapping = autoMapping({ type: def.id, style: chosenStyle.id }, columns);
  const options = title ? { title: safePlainText(title, 200) } : {};
  return canonicalizeChartDesign({ type: def.id, style: chosenStyle.id, mapping, options });
}

export function applyChartCitationPatch(design, citation) {
  const current = canonicalizeChartDesign(design);
  if (!current) throw fail("Chart design is missing or uses an unknown type");
  const existing = readCitations(current.options);
  const cleaned = cleanCitation(
    {
      ...citation,
      n: citation?.n || nextCitationNumber(existing),
    },
    existing.length + 1,
  );
  if (!cleaned) throw fail("A citation needs a role, quote, and source name");
  const next = canonicalizeChartDesign({
    ...current,
    options: { ...current.options, citations: [...existing, cleaned] },
  });
  return { design: next, changed: ["citations"], citation: cleaned };
}

export function readResolvedChart(design) {
  const clean = canonicalizeChartDesign(design);
  if (!clean) return null;
  return {
    design: clean,
    options: { ...resolveOptions(clean), ...extraOptions(clean.options) },
  };
}

export { extraOptions };
