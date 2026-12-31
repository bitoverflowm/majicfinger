function index(value) {
  return Number.isInteger(value) && value >= 0 && value < 2000;
}

function text(value, max = 80) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function parseNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function parseTime(value) {
  if (value == null || value === "") return null;
  const raw = String(value).trim();
  if (/^\d{10}(\.\d+)?$/.test(raw) || /^\d{13}$/.test(raw)) {
    const n = Number(raw);
    return n < 1e12 ? n * 1000 : n;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(raw) || /^\d{1,2}\/\d{1,2}\/\d{4}/.test(raw) || /[A-Za-z]{3}/.test(raw) || /\d{1,2}:\d{2}/.test(raw)) {
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

function sameX(left, right) {
  const a = String(left ?? "").trim();
  const b = String(right ?? "").trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const at = parseTime(a);
  const bt = parseTime(b);
  if (at != null && bt != null) return at === bt;
  const an = parseNumber(a);
  const bn = parseNumber(b);
  return an != null && bn != null && an === bn;
}

/** Collision-safe token. Underscore is escaped so "A B" and "A_20B" stay distinct. */
function token(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9-]/g, (char) => `_${char.charCodeAt(0).toString(16)}`);
}

/** Encoding used before underscores were escaped. Saved ids may still use it. */
function legacyToken(value) {
  return String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, (char) => `_${char.charCodeAt(0).toString(16)}`);
}

/** Stable series id from the mapped column, and the group value when the chart splits series. */
export function chartSeriesId(y, group) {
  if (!index(y) && y !== 0) return "";
  if (group == null || group === "") return `y-${y}`;
  return `y-${y}-g-${token(group)}`;
}

function legacyChartSeriesId(y, group) {
  if (!index(y) && y !== 0) return "";
  if (group == null || group === "") return `y-${y}`;
  return `y-${y}-g-${legacyToken(group)}`;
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

function legacySeriesHits(seriesId, list) {
  return list.filter((item) => item.group != null && legacyChartSeriesId(item.y, item.group) === seriesId);
}

function annotationRowIndexes(annotation) {
  const rows = [];
  if (Array.isArray(annotation?.rows)) {
    for (const row of annotation.rows) if (index(row)) rows.push(row);
  }
  if (Array.isArray(annotation?.cells)) {
    for (const cell of annotation.cells) if (index(cell?.row)) rows.push(cell.row);
  }
  return [...new Set(rows)];
}

/** Group named by the annotation's sheet rows, when every referenced row agrees. */
function groupFromAnnotationRows(annotation, model) {
  const groupIndex = model?.mapping?.group;
  if (!index(groupIndex) && groupIndex !== 0) return null;
  const indexes = annotationRowIndexes(annotation);
  if (!indexes.length) return null;
  const groups = new Set();
  for (const rowIndex of indexes) {
    const row = (model.rows || []).find((item) => item?.index === rowIndex) || model.rows?.[rowIndex];
    if (!row) continue;
    groups.add(String(row.cells?.[groupIndex] ?? ""));
  }
  if (groups.size !== 1) return null;
  return [...groups][0];
}

/**
 * Resolve an annotation onto a series.
 * A saved series id must match. A legacy annotation binds to the primary series only when that is the only series.
 * A pre-escape grouped id binds only when exactly one plotted series could have produced it.
 * When a current id is also another series' pre-escape id, the annotation's sheet row picks the group.
 * With no row, the current id stays bound so a newly chosen series is not dropped.
 */
export function resolveAnnotationSeries(annotation, series, model) {
  const list = Array.isArray(series) ? series : [];
  const seriesId = text(annotation?.seriesId, 120);
  if (seriesId) {
    const exact = list.find((item) => item.id === seriesId) || null;
    const legacyHits = legacySeriesHits(seriesId, list).filter((item) => item.id !== seriesId);
    if (exact && legacyHits.length) {
      const group = groupFromAnnotationRows(annotation, model);
      if (group != null) {
        const candidates = [exact, ...legacyHits];
        const hits = candidates.filter((item) => String(item.group ?? "") === group);
        if (hits.length === 1) {
          return {
            status: "bound",
            series: hits[0],
            ...(hits[0].id !== seriesId ? { migratedFrom: seriesId } : {}),
          };
        }
      }
      return { status: "bound", series: exact };
    }
    if (exact) return { status: "bound", series: exact };
    if (legacyHits.length === 1) return { status: "bound", series: legacyHits[0], migratedFrom: seriesId };
    if (legacyHits.length > 1) {
      const group = groupFromAnnotationRows(annotation, model);
      const hits = group == null ? [] : legacyHits.filter((item) => String(item.group ?? "") === group);
      if (hits.length === 1) return { status: "bound", series: hits[0], migratedFrom: seriesId };
      return { status: "ambiguous", series: null, seriesId };
    }
    return { status: "missing", series: null, seriesId };
  }
  const primary = unambiguousPrimarySeries(list);
  if (primary) return { status: "legacy", series: primary };
  return { status: list.length ? "needs-selection" : "missing", series: null };
}

/** True when the chart splits line, area, or bar rows into one series per group. */
export function chartPlotsGroupedSeries(model) {
  const ys = yIndexes(model);
  return (index(model?.mapping?.group) || model?.mapping?.group === 0)
    && ["area", "bar", "line"].includes(model?.def?.id)
    && ys.length > 0;
}

/**
 * X labels the chart plots, in plot order.
 * A grouped line, area, or bar chart draws one slot per distinct x label.
 * Other charts draw one slot per row.
 */
export function chartPlotLabels(model, rows = model?.rows || []) {
  const labels = (rows || []).map((row, i) => rowLabel(model, row, i));
  if (!chartPlotsGroupedSeries(model)) return labels;
  const seen = new Set();
  const unique = [];
  for (const label of labels) {
    if (seen.has(label)) continue;
    seen.add(label);
    unique.push(label);
  }
  return unique;
}

function rowLabel(model, row, i) {
  return String(model.labelOf?.(row, i) ?? "");
}

function seriesValue(model, series, row) {
  if (!row) return null;
  if (series.group != null && String(row.cells?.[model.mapping?.group] ?? "") !== String(series.group)) return null;
  const value = model.valueOf?.(row, series.y);
  return value != null && Number.isFinite(value) ? value : null;
}

export function seriesValueAt(model, series, x) {
  if (!model || !series) return null;
  const rows = model.rows || [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!sameX(rowLabel(model, row, i), x)) continue;
    if (series.group != null && String(row.cells?.[model.mapping?.group] ?? "") !== String(series.group)) continue;
    return seriesValue(model, series, row);
  }
  return null;
}

function slotFraction(index, count, band) {
  if (count <= 1) return 0.5;
  if (band) return (index + 0.5) / count;
  return index / (count - 1);
}

function numericScale(model) {
  return model?.options?.xScale === "number" && model?.xColumn?.type === "number";
}

function interpolates(model) {
  return ["line", "area", "liveline"].includes(model?.def?.id);
}

function scaleValue(label, model) {
  if (numericScale(model)) return parseNumber(label);
  return parseTime(label) ?? parseNumber(label);
}

/**
 * X fraction on the chart's own scale.
 * Category axes space points by plot order. A timestamp between observations
 * interpolates between those two plotted slots. Values outside the plotted
 * domain stay unmatched instead of clamping to an edge.
 */
export function annotationPlotPosition(annotation, model, chartXs) {
  const labels = (chartXs || (model?.rows || []).map((row, i) => rowLabel(model, row, i))).map((value) => String(value ?? ""));
  const x = String(annotation?.x ?? "");
  const band = ["bar", "histogram"].includes(model?.def?.id);
  const exact = labels.findIndex((label) => sameX(label, x));
  if (exact >= 0 && labels.length) {
    return { matched: true, fraction: slotFraction(exact, labels.length, band), index: exact, interpolated: false };
  }
  if (!interpolates(model) || labels.length < 2) {
    return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };
  }
  const at = scaleValue(x, model);
  if (at == null) return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };

  if (numericScale(model)) {
    const numbers = labels.map((label) => parseNumber(label)).filter((value) => value != null);
    if (numbers.length < 2) return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };
    const min = Math.min(...numbers);
    const max = Math.max(...numbers);
    if (!(max > min) || at < min || at > max) {
      return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };
    }
    const ordered = labels
      .map((label, i) => ({ i, value: parseNumber(label) }))
      .filter((point) => point.value != null)
      .sort((a, b) => a.value - b.value);
    let left = ordered[0];
    let right = ordered[ordered.length - 1];
    for (let i = 0; i < ordered.length - 1; i += 1) {
      if (at >= ordered[i].value && at <= ordered[i + 1].value) {
        left = ordered[i];
        right = ordered[i + 1];
        break;
      }
    }
    const span = right.value - left.value;
    return {
      matched: true,
      fraction: (at - min) / (max - min),
      interpolated: true,
      leftIndex: left.i,
      rightIndex: right.i,
      t: span ? (at - left.value) / span : 0,
    };
  }

  const points = labels.map((label, i) => ({ i, value: scaleValue(label, model) }));
  const known = points.filter((point) => point.value != null);
  if (known.length < 2) return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };
  const min = Math.min(...known.map((point) => point.value));
  const max = Math.max(...known.map((point) => point.value));
  if (at < min || at > max) return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };

  for (let i = 0; i < points.length - 1; i += 1) {
    const left = points[i];
    const right = points[i + 1];
    if (left.value == null || right.value == null || left.value === right.value) continue;
    const t = (at - left.value) / (right.value - left.value);
    if (t < 0 || t > 1) continue;
    const from = slotFraction(left.i, labels.length, false);
    const to = slotFraction(right.i, labels.length, false);
    return {
      matched: true,
      fraction: from + (to - from) * t,
      interpolated: true,
      leftIndex: left.i,
      rightIndex: right.i,
      t,
    };
  }
  return { matched: false, fraction: 0.5, status: "out-of-range", interpolated: false };
}

function drawableSpan(model, series, labels, leftIndex, rightIndex) {
  const connect = model.options?.connectNulls === true;
  if (!connect) {
    return seriesValueAt(model, series, labels[leftIndex]) != null
      && seriesValueAt(model, series, labels[rightIndex]) != null;
  }
  let before = null;
  let after = null;
  for (let i = leftIndex; i >= 0; i -= 1) {
    const value = seriesValueAt(model, series, labels[i]);
    if (value != null) { before = value; break; }
  }
  for (let i = rightIndex; i < labels.length; i += 1) {
    const value = seriesValueAt(model, series, labels[i]);
    if (value != null) { after = value; break; }
  }
  return before != null && after != null;
}

/**
 * Place one annotation on its bound series and timestamp.
 * A timestamp between observations stays on that series. Missing series, gaps,
 * and out-of-range timestamps return unmatched instead of another series.
 */
export function annotationAnchor(annotation, model, chartXs) {
  const series = listChartSeries(model);
  const resolved = resolveAnnotationSeries(annotation, series, model);
  const labels = chartXs || chartPlotLabels(model);
  const placed = annotationPlotPosition(annotation, model, labels);
  if (!resolved.series) {
    return { ...annotation, ...placed, matched: false, status: resolved.status, seriesId: annotation?.seriesId || "", series: null, value: null };
  }
  if (!placed.matched) {
    return { ...annotation, ...placed, matched: false, status: placed.status || "out-of-range", seriesId: resolved.series.id, series: resolved.series, value: null };
  }
  if (!placed.interpolated) {
    const value = seriesValueAt(model, resolved.series, annotation?.x);
    if (value == null) {
      return { ...annotation, ...placed, matched: false, status: "gap", seriesId: resolved.series.id, series: resolved.series, value: null };
    }
    return {
      ...annotation,
      ...placed,
      status: resolved.status,
      seriesId: resolved.series.id,
      series: resolved.series,
      value,
      matched: true,
    };
  }
  if (!drawableSpan(model, resolved.series, labels, placed.leftIndex, placed.rightIndex)) {
    return { ...annotation, ...placed, matched: false, status: "gap", seriesId: resolved.series.id, series: resolved.series, value: null };
  }
  return {
    ...annotation,
    ...placed,
    status: resolved.status,
    seriesId: resolved.series.id,
    series: resolved.series,
    value: null,
    matched: true,
    span: {
      t: placed.t,
      from: seriesValueAt(model, resolved.series, labels[placed.leftIndex]),
      to: seriesValueAt(model, resolved.series, labels[placed.rightIndex]),
      curve: model.options?.curve || "monotone",
    },
  };
}

/** Y on a series span when the rendered curve is not available yet. Not a trade price. */
export function annotationSpanValue(span) {
  if (!span || span.from == null || span.to == null || !Number.isFinite(span.t)) return null;
  const curve = span.curve || "monotone";
  if (curve === "step") return span.t < 0.5 ? span.from : span.to;
  if (curve === "stepBefore") return span.t <= 0 ? span.from : span.to;
  if (curve === "stepAfter") return span.t >= 1 ? span.to : span.from;
  return span.from + (span.to - span.from) * span.t;
}

/** Write the primary series onto legacy annotations only when the chart has one series. */
export function migrateLegacyAnnotationSeries(annotations, series, model) {
  const primary = unambiguousPrimarySeries(series);
  let changed = false;
  const next = (annotations || []).map((item) => {
    const seriesId = text(item?.seriesId, 120);
    if (!seriesId) {
      if (!primary) return item;
      changed = true;
      return { ...item, seriesId: primary.id };
    }
    const resolved = resolveAnnotationSeries(item, series, model);
    if (resolved.series && resolved.series.id !== seriesId) {
      changed = true;
      return { ...item, seriesId: resolved.series.id };
    }
    return item;
  });
  if (!primary && !changed) return { annotations: annotations || [], changed: false };
  return { annotations: next, changed };
}
