"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { placeAnnotations, readChartAnnotations } from "@/lib/chartAnnotations";

function showLabel(item) {
  const label = String(item.label || "").trim();
  const x = String(item.x || "").trim();
  const when = /^\d{13}$/.test(x) ? new Date(Number(x)) : (/^\d{4}-\d{2}-\d{2}T/.test(x) ? new Date(x) : null);
  const stamp = when && !Number.isNaN(when.getTime())
    ? when.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "";
  if (label && label !== x) return stamp ? `${label} · ${stamp}` : label;
  return stamp || label || x;
}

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

export default function ChartAnnotationLayer({ design, model }) {
  const rootRef = useRef(null);
  const [box, setBox] = useState(null);
  const [plotted, setPlotted] = useState(false);
  const annotations = readChartAnnotations(design);
  const chartXs = (model?.rows || []).map((row, index) => model.labelOf(row, index));
  const placed = annotations.length && chartXs.length
    ? placeAnnotations(annotations, chartXs, model.def?.id)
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

  if (!placed.length) return null;
  const needsPlot = placed[0]?.kind === "pin" || placed[0]?.kind === "bar" || placed[0]?.kind === "price";
  if (needsPlot && !plotted) {
    return (
      <div ref={rootRef} data-chart-annotations="" className="pointer-events-none absolute inset-0 z-10" />
    );
  }

  return (
    <div
      ref={rootRef}
      data-chart-annotations=""
      data-chart-annotation-kind={placed[0]?.kind || "pin"}
      className="pointer-events-none absolute inset-0 z-10"
    >
      {placed.map((item) => {
        const left = box ? box.left + item.fraction * box.width : `${8 + item.fraction * 84}%`;
        const top = box ? box.top : 8;
        const height = box ? box.height : undefined;
        const pin = item.kind === "pin" || item.kind === "price";
        return (
          <div
            key={item.id}
            data-chart-annotation=""
            data-chart-annotation-x={item.x}
            data-chart-annotation-kind={item.kind}
            data-chart-annotation-matched={item.matched ? "true" : "false"}
            className="absolute"
            style={{ left, top, height: height ?? "72%" }}
          >
            {pin ? <div className="absolute inset-y-0 left-0 w-px bg-[#f6339a]/80" /> : null}
            <div
              className={
                item.kind === "bar"
                  ? "absolute left-0 top-0 -translate-x-1/2 rounded-sm bg-[#f6339a] px-1 py-0.5 text-[10px] leading-3 text-white"
                  : item.kind === "slice" || item.kind === "tile" || item.kind === "card"
                    ? "absolute left-0 top-1 -translate-x-1/2 rounded-full border border-[#f6339a] bg-[#161310]/90 px-1.5 py-0.5 text-[10px] leading-3 text-[#f4efe8]"
                    : "absolute left-0 top-0 size-2.5 -translate-x-1/2 rounded-full border border-white bg-[#f6339a]"
              }
            >
              {pin ? null : showLabel(item)}
            </div>
            {pin ? (
              <div className="absolute left-1 top-3 max-w-[120px] truncate rounded bg-[#161310]/85 px-1 text-[10px] leading-4 text-[#f4efe8]">
                {showLabel(item)}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
