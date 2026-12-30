"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  annotationAnchor, annotationSpanValue, chartSeriesClass, listChartSeries, migrateLegacyAnnotationSeries,
} from "@/lib/chartSeriesBinding";
import {
  annotationMarkText, annotationOverlay, annotationValues, readChartOverlays, withChartOverlays,
} from "@/lib/chartOverlays";
import { UserAvatar } from "@/components/ui/user-avatar";

const RING = "#28CC95";

function plotBox(root) {
  const host = root?.parentElement;
  if (!root || !host) return null;
  const target = host.querySelector(".recharts-cartesian-grid, .recharts-polar-grid, canvas, svg");
  if (!target) return null;
  const overlay = root.getBoundingClientRect();
  const plot = target.getBoundingClientRect();
  if (plot.width < 8 || plot.height < 8) return null;
  return {
    left: plot.left - overlay.left,
    top: plot.top - overlay.top,
    width: plot.width,
    height: plot.height,
  };
}

function visibleRows(model, host) {
  const rows = model?.rows || [];
  const chart = host?.querySelector("[data-chart-visible-start]");
  const startRaw = chart?.getAttribute("data-chart-visible-start");
  const endRaw = chart?.getAttribute("data-chart-visible-end");
  if (startRaw == null || startRaw === "" || endRaw == null || endRaw === "") return rows;
  const start = Number(startRaw);
  const end = Number(endRaw);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) return rows;
  return rows.slice(start, end + 1);
}

function seriesCurves(host, seriesId) {
  const className = chartSeriesClass(seriesId);
  if (!host || !className) return [];
  const series = host.querySelector(`.${className}`);
  return [...(series?.querySelectorAll(".recharts-line-curve, .recharts-area-curve") || [])];
}

function pointOnCurve(curve, clientX) {
  const svg = curve?.ownerSVGElement;
  const ctm = svg?.getScreenCTM?.();
  if (!curve || !svg || !ctm || typeof curve.getTotalLength !== "function") return null;
  const length = curve.getTotalLength();
  if (!(length > 0)) return null;
  const screenAt = (distance) => {
    const point = curve.getPointAtLength(distance);
    const mapped = svg.createSVGPoint();
    mapped.x = point.x;
    mapped.y = point.y;
    return mapped.matrixTransform(ctm);
  };
  let low = 0;
  let high = length;
  const start = screenAt(0);
  const end = screenAt(length);
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  if (clientX < minX - 1 || clientX > maxX + 1) return null;
  const ascending = end.x >= start.x;
  for (let i = 0; i < 28; i += 1) {
    const mid = (low + high) / 2;
    const screen = screenAt(mid);
    if ((screen.x < clientX) === ascending) low = mid;
    else high = mid;
  }
  return screenAt((low + high) / 2);
}

function pointOnBars(host, seriesId, clientX) {
  const className = chartSeriesClass(seriesId);
  const series = className ? host?.querySelector(`.${className}`) : null;
  const bars = [...(series?.querySelectorAll(".recharts-bar-rectangle") || [])];
  if (!bars.length) return null;
  let best = null;
  for (const bar of bars) {
    const rect = bar.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const distance = Math.abs(cx - clientX);
    if (!best || distance < best.distance) best = { distance, x: cx, y: rect.top };
  }
  return best;
}

function yDomain(model, series) {
  const plotted = listChartSeries(model).filter((item) => item.axis === series?.axis);
  const values = [];
  for (const item of plotted.length ? plotted : series ? [series] : []) {
    for (const row of model?.rows || []) {
      const value = model.valueOf(row, item.y);
      if (value != null && Number.isFinite(value)) values.push(value);
    }
  }
  if (!values.length) return null;
  const options = model.options || {};
  let min = options.yAuto || series?.axis === "overlay" ? Math.min(...values) : Math.min(0, ...values);
  let max = options.yAuto || series?.axis === "overlay" ? Math.max(...values) : Math.max(0, ...values);
  if (series?.axis !== "overlay") {
    if (options.yMin !== "" && options.yMin != null && Number.isFinite(Number(options.yMin))) min = Number(options.yMin);
    if (options.yMax !== "" && options.yMax != null && Number.isFinite(Number(options.yMax))) max = Number(options.yMax);
  }
  if (max === min) max = min + 1;
  return { min, max };
}

function legendLines(item, overlay) {
  const columns = overlay?.legendColumns?.length ? overlay.legendColumns : overlay?.columns;
  const values = annotationValues(item, columns);
  if (values.length) return values;
  return item.label ? [{ column: -1, title: "Value", value: item.label }] : [];
}

export default function ChartAnnotationLayer({ design, model, onDesignChange }) {
  const rootRef = useRef(null);
  const dragRef = useRef(null);
  const [box, setBox] = useState(null);
  const [anchors, setAnchors] = useState({});
  const [plotted, setPlotted] = useState(false);
  const [hoverId, setHoverId] = useState("");
  const [rangeKey, setRangeKey] = useState("");
  const overlay = annotationOverlay(design);
  const annotations = overlay?.items || [];
  const series = listChartSeries(model);
  const hostRows = model?.rows || [];
  const chartXs = hostRows.map((row, index) => model.labelOf(row, index));
  const placed = annotations.length && chartXs.length
    ? annotations.map((item) => annotationAnchor(item, model, chartXs)).filter((item) => item.matched && item.seriesId)
    : [];

  useEffect(() => {
    if (!onDesignChange || !annotations.length) return;
    const migrated = migrateLegacyAnnotationSeries(annotations, series);
    if (!migrated.changed) return;
    const overlays = readChartOverlays(design).map((entry) => (
      entry.kind === "annotation" ? { ...entry, items: migrated.annotations } : entry
    ));
    onDesignChange(withChartOverlays(design, overlays));
  }, [annotations, design, onDesignChange, series.map((item) => item.id).join("|")]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !placed.length) {
      setBox(null);
      return undefined;
    }
    const sync = () => {
      const host = root.parentElement;
      const nextBox = plotBox(root);
      setBox((current) => (JSON.stringify(current) === JSON.stringify(nextBox) ? current : nextBox));
      setPlotted(!!host?.querySelector("svg, canvas, [data-chart-liveline]"));
      const chart = host?.querySelector("[data-chart-visible-start]");
      const nextRange = `${chart?.getAttribute("data-chart-visible-start") || ""}:${chart?.getAttribute("data-chart-visible-end") || ""}`;
      setRangeKey((current) => (current === nextRange ? current : nextRange));
      if (!nextBox) {
        setAnchors((current) => (Object.keys(current).length ? {} : current));
        return;
      }
      const rows = visibleRows(model, host);
      const labels = rows.map((row, index) => model.labelOf(row, index));
      const overlayRect = root.getBoundingClientRect();
      const next = {};
      for (const item of annotations) {
        const anchor = annotationAnchor(item, { ...model, rows }, labels);
        if (!anchor.matched || !anchor.seriesId) continue;
        const left = nextBox.left + anchor.fraction * nextBox.width;
        const clientX = overlayRect.left + left;
        const curves = seriesCurves(host, anchor.seriesId);
        let hit = null;
        for (const curve of curves) {
          hit = pointOnCurve(curve, clientX);
          if (hit) break;
        }
        if (!hit) hit = pointOnBars(host, anchor.seriesId, clientX);
        let top = null;
        if (hit) top = hit.y - overlayRect.top;
        else {
          const drawn = anchor.value != null ? anchor.value : annotationSpanValue(anchor.span);
          const domain = yDomain(model, anchor.series);
          if (domain && drawn != null) {
            const t = (drawn - domain.min) / (domain.max - domain.min);
            const yFraction = model.options?.yReversed ? t : 1 - t;
            top = nextBox.top + yFraction * nextBox.height;
          }
        }
        if (top == null) continue;
        next[item.id] = { left, top, seriesId: anchor.seriesId, fraction: anchor.fraction, value: anchor.value };
      }
      setAnchors((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(root);
    if (root.parentElement) observer.observe(root.parentElement);
    const mutations = new MutationObserver(sync);
    const chartRoot = root.parentElement?.querySelector("svg, canvas, [data-chart-liveline], [data-chart-visible-start]");
    if (chartRoot) mutations.observe(chartRoot, { childList: true, subtree: true, attributes: true });
    const timer = window.setTimeout(sync, 500);
    return () => {
      observer.disconnect();
      mutations.disconnect();
      window.clearTimeout(timer);
    };
  }, [annotations, model, placed.length, rangeKey, chartXs.join("|")]);

  const moveAnnotation = (id, clientX) => {
    if (!onDesignChange || !box || !rootRef.current || !model?.rows?.length) return;
    const rect = rootRef.current.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (clientX - rect.left - box.left) / box.width));
    const rows = visibleRows(model, rootRef.current.parentElement);
    const index = Math.round(fraction * Math.max(0, rows.length - 1));
    const row = rows[index];
    if (!row) return;
    const x = String(model.labelOf(row, index));
    const overlays = readChartOverlays(design).map((entry) => {
      if (entry.kind !== "annotation") return entry;
      return {
        ...entry,
        items: entry.items.map((item) => (item.id === id ? { ...item, x } : item)),
      };
    });
    onDesignChange(withChartOverlays(design, overlays));
  };

  if (!annotations.length) return null;
  if (!plotted) {
    return <div ref={rootRef} data-chart-annotations="" className="pointer-events-none absolute inset-0 z-10" />;
  }

  const visible = placed.filter((item) => anchors[item.id]);
  const hover = visible.find((item) => item.id === hoverId) || null;
  const draggable = overlay?.placement === "drag" && !!onDesignChange;

  return (
    <div
      ref={rootRef}
      data-chart-annotations=""
      data-chart-annotation-kind="marker"
      className="pointer-events-none absolute inset-0 z-10"
    >
      {visible.map((item) => {
        const anchor = anchors[item.id];
        const mark = annotationMarkText(item, overlay);
        const letter = (mark || "?").slice(0, 1).toUpperCase();
        return (
          <button
            key={item.id}
            type="button"
            data-chart-annotation=""
            data-chart-annotation-x={item.x}
            data-chart-annotation-series-id={item.seriesId}
            data-chart-annotation-kind="marker"
            data-chart-annotation-marker={overlay?.marker === "letter" ? "letter" : "avatar"}
            data-chart-annotation-matched="true"
            aria-label={mark || item.label || "Annotation"}
            className="pointer-events-auto absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full border-2 bg-[#f7f4ef] text-[11px] font-semibold text-[#1c1916] shadow-sm dark:bg-[#161310] dark:text-[#f4efe8]"
            style={{ left: anchor.left, top: anchor.top, borderColor: RING, cursor: draggable ? "grab" : "pointer" }}
            onMouseEnter={() => setHoverId(item.id)}
            onMouseLeave={() => setHoverId((current) => (current === item.id ? "" : current))}
            onFocus={() => setHoverId(item.id)}
            onBlur={() => setHoverId((current) => (current === item.id ? "" : current))}
            onPointerDown={(event) => {
              if (!draggable) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              dragRef.current = item.id;
            }}
            onPointerUp={(event) => {
              if (dragRef.current !== item.id) return;
              dragRef.current = null;
              moveAnnotation(item.id, event.clientX);
            }}
          >
            {overlay?.marker === "letter" ? (
              <span>{letter}</span>
            ) : (
              <UserAvatar handle={mark || item.id} name={mark || item.label} size={24} className="size-full" />
            )}
            <span
              className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full border border-[#f7f4ef] dark:border-[#161310]"
              style={{ backgroundColor: RING }}
              aria-hidden
            />
          </button>
        );
      })}

      {hover ? (
        <div
          data-chart-annotation-hover=""
          className="pointer-events-none absolute z-20 w-[min(14rem,calc(100%-1rem))] rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] p-2.5 text-[#1c1916] shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916] dark:text-[#f4efe8]"
          style={{
            left: box ? Math.min(Math.max(8, (anchors[hover.id]?.left ?? 12) + 16), Math.max(8, (box.left + box.width) - 180)) : 12,
            top: Math.max(8, (anchors[hover.id]?.top ?? 20) - 36),
          }}
        >
          {legendLines(hover, overlay).map((entry) => (
            <p key={`${entry.column}-${entry.title}`} className="text-[11px] leading-4">
              <span className="text-[#526174] dark:text-[#A7B4C4]">{entry.title}</span>
              {" "}
              {entry.value}
            </p>
          ))}
        </div>
      ) : null}

      {overlay?.legend !== false && visible.length ? (
        <div
          data-chart-annotation-legend=""
          className="absolute bottom-8 left-2 right-2 z-20 flex max-h-16 flex-wrap gap-1.5 overflow-hidden"
        >
          {visible.map((item) => (
            <div
              key={item.id}
              data-chart-annotation-legend-item=""
              className="flex max-w-full items-center gap-1 rounded-full border border-[#ddd4c8] bg-[#f7f4ef]/95 px-1.5 py-0.5 text-[10px] dark:border-[#3a342e] dark:bg-[#161310]/95"
            >
              <span className="size-2.5 shrink-0 rounded-full border-2" style={{ borderColor: RING }} />
              <span className="truncate">
                {legendLines(item, overlay).map((entry) => entry.value).join(" · ") || item.label}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
