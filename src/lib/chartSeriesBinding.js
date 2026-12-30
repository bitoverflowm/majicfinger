import { placeAnnotations } from "@/lib/chartAnnotations";

function index(value) {
  return Number.isInteger(value) && value >= 0 && value < 2000;
}

function text(value, max = 80) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function token(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, (char) => `_${char.charCodeAt(0).toString(16)}`);
}

/** Stable series id from the mapped column, and the group value when the chart splits series. */
export function chartSeriesId(y, group) {
  if (!index(y) && y !== 0) return "";
  if (group == null || group === "") return `y-${y}`;
  return `y-${y}-g-${token(group)}`;
}

/** Stable series id for an overlay chart. Overlay ids are persisted with the design. */
export function chartOverlaySeriesId(overlayId) {
  const id = text(overlayId, 80);
  return id ? `overlay-${id}` : "";
}

/** CSS class stamped on the rendered series. Lookup uses this id, never color or order. */
export function chartSeriesClass(seriesId) {
  const id = text(seriesId, 120);
  return id ? `chart-series-${token(id)}` : "";
}

function yIndexes(model) {
  const y = model?.mapping?.y;
  if (Array.isArray(y)) return y.filter((value) => index(value) || value === 0);
  return index(y) || y === 0 ? [y] : [];
}

/**
 * Series the chart model actually plots.
 * Ids stay the same when a series is recolored, reordered in the legend, or drawn in another theme.
 */
export function listChartSeries(model) {
  const ys = yIndexes(model);
  const type = model?.def?.id;
  const grouped = index(model?.mapping?.group) && ["area", "bar", "line"].includes(type) && ys.length;
  const series = [];
  if (grouped) {
    const groups = [...new Set((model.rows || []).map((row) => String(row.cells?.[model.mapping.group] ?? "")))].slice(0, 12);
    for (const group of groups) {
      for (const y of ys) {
        const id = chartSeriesId(y, group);
        series.push({
          id,
          dataKey: id,
          y,
          group,
          axis: "price",
          label: ys.length > 1 ? `${group || "(Empty)"} · ${model.titleOf?.(y) || `Column ${y + 1}`}` : (group || "(Empty)"),
        });
      }
    }
  } else {
    for (const y of ys) {
      const id = chartSeriesId(y);
      series.push({
        id,
        dataKey: id,
        y,
        axis: "price",
        label: model?.titleOf?.(y) || `Column ${y + 1}`,
      });
    }
  }
  for (const overlay of model?.overlays || []) {
    if (!overlay || overlay.kind === "annotation" || !index(overlay.y) && overlay.y !== 0) continue;
    const id = chartOverlaySeriesId(overlay.id);
    if (!id) continue;
    series.push({
      id,
      dataKey: id,
      y: overlay.y,
      overlayId: overlay.id,
      axis: "overlay",
      label: model?.titleOf?.(overlay.y) || `Column ${overlay.y + 1}`,
    });
  }
  return series;
}

/** The original primary series is unambiguous only when the chart plots exactly one series. */
export function unambiguousPrimarySeries(series) {
  return Array.isArray(series) && series.length === 1 ? series[0] : null;
}

/**
 * Resolve an annotation onto a series.
 * A saved series id must match. A legacy annotation binds to the primary series only when that is the only series.
 */
export function resolveAnnotationSeries(annotation, series) {
  const list = Array.isArray(series) ? series : [];
  const seriesId = text(annotation?.seriesId, 120);
  if (seriesId) {
    const hit = list.find((item) => item.id === seriesId) || null;
    return hit
      ? { status: "bound", series: hit }
      : { status: "missing", series: null, seriesId };
  }
  const primary = unambiguousPrimarySeries(list);
  if (primary) return { status: "legacy", series: primary };
  return { status: list.length ? "needs-selection" : "missing", series: null };
}

export function seriesValueAt(model, series, x) {
  if (!model || !series) return null;
  const rows = model.rows || [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const label = String(model.labelOf?.(row, i) ?? "");
    const hit = placeAnnotations([{ id: "probe", sourceId: "probe", x: String(x ?? "") }], [label], model.def?.id)[0];
    if (!hit?.matched) continue;
    if (series.group != null && String(row.cells?.[model.mapping?.group] ?? "") !== String(series.group)) continue;
    const value = model.valueOf?.(row, series.y);
    return value != null && Number.isFinite(value) ? value : null;
  }
  return null;
}

/**
 * Place one annotation on its bound series and timestamp.
 * Missing series and out-of-range timestamps return unmatched instead of another series.
 */
export function annotationAnchor(annotation, model, chartXs) {
  const series = listChartSeries(model);
  const resolved = resolveAnnotationSeries(annotation, series);
  const labels = chartXs || (model?.rows || []).map((row, i) => model.labelOf(row, i));
  const placed = placeAnnotations([annotation], labels, model?.def?.id)[0] || { matched: false, fraction: 0.5 };
  if (!resolved.series) {
    return { ...placed, matched: false, status: resolved.status, seriesId: annotation?.seriesId || "", series: null, value: null };
  }
  if (!placed.matched) {
    return { ...placed, matched: false, status: "out-of-range", seriesId: resolved.series.id, series: resolved.series, value: null };
  }
  const value = seriesValueAt(model, resolved.series, annotation?.x);
  return {
    ...placed,
    status: resolved.status,
    seriesId: resolved.series.id,
    series: resolved.series,
    value,
    matched: value != null,
  };
}

/** Write the primary series onto legacy annotations only when the chart has one series. */
export function migrateLegacyAnnotationSeries(annotations, series) {
  const primary = unambiguousPrimarySeries(series);
  if (!primary) return { annotations: annotations || [], changed: false };
  let changed = false;
  const next = (annotations || []).map((item) => {
    if (text(item?.seriesId, 120)) return item;
    changed = true;
    return { ...item, seriesId: primary.id };
  });
  return { annotations: next, changed };
}
