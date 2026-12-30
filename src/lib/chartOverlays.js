import { cleanChartAnnotations, readChartAnnotations } from "@/lib/chartAnnotations";

const KINDS = new Set(["annotation", "line", "area", "bar"]);
const MARKERS = new Set(["avatar", "letter"]);
const PLACEMENTS = new Set(["align", "drag"]);
const COMPOSE = new Set(["line", "area", "bar"]);

function text(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function index(value) {
  return Number.isInteger(value) && value >= 0 && value < 2000;
}

function indexes(value, max = 40) {
  return Array.isArray(value) ? [...new Set(value.filter(index))].slice(0, max) : [];
}

/** Charts that can sit on top of the current chart. Annotation is always available. */
export function overlayChoices(type) {
  const choices = [{ id: "annotation", label: "Annotation" }];
  if (COMPOSE.has(type)) {
    choices.push({ id: "line", label: "Line" }, { id: "area", label: "Area" }, { id: "bar", label: "Bar" });
  } else if (["liveline", "price", "market", "candlestick", "indicator", "histogram", "portfolio"].includes(type)) {
    choices.push({ id: "line", label: "Line" }, { id: "bar", label: "Bar" });
  }
  return choices;
}

export function overlayFits(type, kind) {
  return overlayChoices(type).some((choice) => choice.id === kind);
}

export function overlayLabel(overlay) {
  if (!overlay) return "Overlay";
  if (overlay.kind === "annotation") return "Annotation";
  if (overlay.kind === "line") return "Line";
  if (overlay.kind === "area") return "Area";
  if (overlay.kind === "bar") return "Bar";
  return "Overlay";
}

function cleanOverlay(item, order) {
  if (!item || typeof item !== "object" || !KINDS.has(item.kind)) return null;
  const id = text(item.id, 80) || `overlay-${order + 1}`;
  if (item.kind === "annotation") {
    const items = cleanChartAnnotations(item.items);
    return {
      id,
      kind: "annotation",
      marker: MARKERS.has(item.marker) ? item.marker : "avatar",
      placement: PLACEMENTS.has(item.placement) ? item.placement : "align",
      legend: item.legend !== false,
      columns: indexes(item.columns),
      legendColumns: indexes(item.legendColumns),
      ...(text(item.seriesId, 120) ? { seriesId: text(item.seriesId, 120) } : {}),
      ...(text(item.sourceId, 80) ? { sourceId: text(item.sourceId, 80) } : {}),
      ...(text(item.sourceTabId, 80) ? { sourceTabId: text(item.sourceTabId, 80) } : {}),
      ...(index(item.xColumn) || item.xColumn === 0 ? { xColumn: item.xColumn } : {}),
      items,
    };
  }
  return {
    id,
    kind: item.kind,
    ...(index(item.y) || item.y === 0 ? { y: item.y } : {}),
    ...(text(item.sourceId, 80) ? { sourceId: text(item.sourceId, 80) } : {}),
    ...(text(item.color, 16) && /^#[0-9a-f]{6}$/i.test(item.color) ? { color: item.color } : {}),
  };
}

export function cleanChartOverlays(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 6).map(cleanOverlay).filter(Boolean);
}

function legacyAnnotationOverlay(design) {
  const items = readChartAnnotations(design);
  if (!items.length) return null;
  return {
    id: "annotation-legacy",
    kind: "annotation",
    marker: "avatar",
    placement: "align",
    legend: true,
    columns: [],
    legendColumns: [],
    items,
  };
}

export function readChartOverlays(design) {
  const overlays = cleanChartOverlays(design?.options?.overlays);
  if (overlays.length) return overlays;
  const legacy = legacyAnnotationOverlay(design);
  return legacy ? [legacy] : [];
}

export function annotationOverlay(design) {
  return readChartOverlays(design).find((overlay) => overlay.kind === "annotation") || null;
}

export function chartSeriesOverlays(design) {
  return readChartOverlays(design).filter((overlay) => overlay.kind !== "annotation");
}

/** Write overlays and keep annotation items mirrored for older saved charts. */
export function withChartOverlays(design, overlays) {
  const cleaned = cleanChartOverlays(overlays);
  const annotations = cleaned.find((overlay) => overlay.kind === "annotation")?.items || [];
  const options = { ...(design?.options || {}) };
  if (cleaned.length) options.overlays = cleaned;
  else delete options.overlays;
  if (annotations.length) options.annotations = annotations;
  else delete options.annotations;
  return { ...design, options };
}

export function newChartOverlay(kind, extras = {}) {
  const id = `overlay-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  if (kind === "annotation") {
    return cleanOverlay({
      id,
      kind,
      marker: "avatar",
      placement: "align",
      legend: true,
      columns: [],
      legendColumns: [],
      items: [],
      ...extras,
    }, 0);
  }
  return cleanOverlay({ id, kind, ...extras }, 0);
}

export function annotationValues(item, columns) {
  const wanted = indexes(columns);
  const values = Array.isArray(item?.values) ? item.values : [];
  if (!wanted.length) return values;
  return wanted.map((column) => values.find((entry) => entry.column === column)).filter(Boolean);
}

export function annotationMarkText(item, overlay) {
  const values = annotationValues(item, overlay?.columns);
  const selected = values[0]?.value || item?.label || item?.x || "";
  return String(selected).trim();
}
