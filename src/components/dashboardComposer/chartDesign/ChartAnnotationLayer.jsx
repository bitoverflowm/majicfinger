"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { placeAnnotations } from "@/lib/chartAnnotations";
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

function yDomain(model) {
  const y = Array.isArray(model?.mapping?.y) ? model.mapping.y[0] : model?.mapping?.y;
  const values = (model?.rows || []).map((row) => model.valueOf(row, y)).filter((value) => value != null && Number.isFinite(value));
  if (!values.length) return null;
  const options = model.options || {};
  let min = options.yAuto ? Math.min(...values) : Math.min(0, ...values);
  let max = options.yAuto ? Math.max(...values) : Math.max(0, ...values);
  if (options.yMin !== "" && options.yMin != null && Number.isFinite(Number(options.yMin))) min = Number(options.yMin);
  if (options.yMax !== "" && options.yMax != null && Number.isFinite(Number(options.yMax))) max = Number(options.yMax);
  if (max === min) max = min + 1;
  return { min, max, y };
}

function pointFor(item, model, chartXs) {
  const placed = placeAnnotations([item], chartXs, model?.def?.id)[0];
  const domain = yDomain(model);
  const rows = model?.rows || [];
  let row = null;
  for (let index = 0; index < rows.length; index += 1) {
    const hit = placeAnnotations([item], [model.labelOf(rows[index], index)], model?.def?.id)[0];
    if (hit?.matched) {
      row = rows[index];
      break;
    }
  }
  if (!row && rows.length) row = rows[Math.round((placed?.fraction || 0) * Math.max(0, rows.length - 1))];
  const value = row && domain ? model.valueOf(row, domain.y) : null;
  let yFraction = 0.5;
  if (domain && value != null && Number.isFinite(value)) {
    const t = (value - domain.min) / (domain.max - domain.min);
    yFraction = model.options?.yReversed ? t : 1 - t;
  }
  return { ...placed, yFraction, value };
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
  const [plotted, setPlotted] = useState(false);
  const [hoverId, setHoverId] = useState("");
  const overlay = annotationOverlay(design);
  const annotations = overlay?.items || [];
  const chartXs = (model?.rows || []).map((row, index) => model.labelOf(row, index));
  const placed = annotations.length && chartXs.length
    ? annotations.map((item) => pointFor(item, model, chartXs))
    : [];

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !placed.length) {
      setBox(null);
      return undefined;
    }
    const sync = () => {
      setBox(plotBox(root));
      setPlotted(!!root.parentElement?.querySelector("svg, canvas, [data-chart-liveline]"));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(root);
    if (root.parentElement) observer.observe(root.parentElement);
    return () => observer.disconnect();
  }, [placed.length, model?.def?.id, chartXs.join("|")]);

  const moveAnnotation = (id, clientX) => {
    if (!onDesignChange || !box || !rootRef.current || !model?.rows?.length) return;
    const rect = rootRef.current.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (clientX - rect.left - box.left) / box.width));
    const index = Math.round(fraction * Math.max(0, model.rows.length - 1));
    const row = model.rows[index];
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

  if (!placed.length) return null;
  if (!plotted) {
    return <div ref={rootRef} data-chart-annotations="" className="pointer-events-none absolute inset-0 z-10" />;
  }

  const hover = placed.find((item) => item.id === hoverId) || null;
  const draggable = overlay?.placement === "drag" && !!onDesignChange;

  return (
    <div
      ref={rootRef}
      data-chart-annotations=""
      data-chart-annotation-kind="marker"
      className="pointer-events-none absolute inset-0 z-10"
    >
      {placed.map((item) => {
        const rawLeft = box ? box.left + item.fraction * box.width : null;
        const rawTop = box ? box.top + item.yFraction * box.height : null;
        const left = box ? Math.min(Math.max(rawLeft, box.left + 14), box.left + box.width - 14) : `${8 + item.fraction * 84}%`;
        const top = box ? Math.min(Math.max(rawTop, box.top + 14), box.top + box.height - 14) : "50%";
        const mark = annotationMarkText(item, overlay);
        const letter = (mark || "?").slice(0, 1).toUpperCase();
        return (
          <button
            key={item.id}
            type="button"
            data-chart-annotation=""
            data-chart-annotation-x={item.x}
            data-chart-annotation-kind="marker"
            data-chart-annotation-marker={overlay?.marker === "letter" ? "letter" : "avatar"}
            data-chart-annotation-matched={item.matched ? "true" : "false"}
            aria-label={mark || item.label || "Annotation"}
            className="pointer-events-auto absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full border-2 bg-[#f7f4ef] text-[11px] font-semibold text-[#1c1916] shadow-sm dark:bg-[#161310] dark:text-[#f4efe8]"
            style={{ left, top, borderColor: RING, cursor: draggable ? "grab" : "pointer" }}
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
            left: box ? Math.min(Math.max(8, box.left + hover.fraction * box.width + 16), Math.max(8, (box.left + box.width) - 180)) : 12,
            top: box ? Math.max(8, box.top + hover.yFraction * box.height - 12) : 12,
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

      {overlay?.legend !== false ? (
        <div
          data-chart-annotation-legend=""
          className="absolute bottom-8 left-2 right-2 z-20 flex max-h-16 flex-wrap gap-1.5 overflow-hidden"
        >
          {placed.map((item) => (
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
