"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { chartPalette, formatChartValue, parseNumber } from "@/lib/chartDesign";
import { cn } from "@/lib/utils";
import { textCss } from "./chartLabelFormat";

export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => {
      const width = Math.floor(node.clientWidth);
      const height = Math.floor(node.clientHeight);
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

export function TooltipCard({ model, title, items = [], rows = [], totalBase = null }) {
  const o = model.options;
  if (!o.tooltip) return null;
  const palette = chartPalette(o);
  const format = (v) => formatChartValue(v, o, o.tooltipFormat);
  const numeric = items.map((i) => (typeof i.value === "number" ? i.value : parseNumber(i.value))).filter((v) => v != null);
  const base = totalBase;
  const extras = (o.tooltipColumns || []).filter((i) => model.columns.some((c) => c.index === i));
  return (
    <div
      role="tooltip"
      data-chart-tooltip=""
      className="pointer-events-none min-w-[140px] max-w-[280px] rounded-lg border border-[#e4ddd4] bg-white px-2.5 py-2 text-left text-[#17212E] shadow-xl dark:border-[#3a342e] dark:bg-[#0B0A09] dark:text-[#f4efe8]"
      style={{
        fontSize: o.tooltipFontSize,
        ...(o.tooltipBackground ? { backgroundColor: o.tooltipBackground } : {}),
        ...(o.tooltipColor ? { color: o.tooltipColor } : {}),
      }}
    >
      {o.tooltipLabel && (o.tooltipTitle || (title != null && title !== "")) ? (
        <div className="mb-1.5 font-medium" data-chart-text="tooltipTitle" style={model.textFormats?.tooltipTitle ? textCss(model.textFormats.tooltipTitle) : undefined}>{o.tooltipTitle || String(title)}</div>
      ) : null}
      <div className="grid gap-1">
        {items.filter((item) => item && item.value != null && item.value !== "").map((item, index) => {
          const c = item.color || palette[index % palette.length];
          const n = typeof item.value === "number" ? item.value : parseNumber(item.value);
          return (
            <div key={`${item.label}-${index}`} className="flex items-center gap-2">
              {o.tooltipIndicator !== "none" ? (
                <span
                  aria-hidden
                  className="shrink-0 rounded-[2px]"
                  style={
                    o.tooltipIndicator === "dot"
                      ? { width: 8, height: 8, background: c }
                      : {
                          width: 0,
                          alignSelf: "stretch",
                          borderLeft: `3px ${o.tooltipIndicator === "dashed" ? "dashed" : "solid"} ${c}`,
                        }
                  }
                />
              ) : null}
              <span className="min-w-0 flex-1 truncate opacity-75">{item.label}</span>
              <span className="ml-2 font-mono tabular-nums">
                {item.formatted ?? format(item.value)}
                {o.tooltipPercent && base && n != null ? ` (${((n / base) * 100).toFixed(1)}%)` : ""}
              </span>
            </div>
          );
        })}
        {o.tooltipTotal && numeric.length ? (
          <div className="mt-0.5 flex justify-between gap-3 border-t border-current/15 pt-1 font-medium">
            <span>Total</span>
            <span className="font-mono tabular-nums">{format(numeric.reduce((a, b) => a + b, 0))}</span>
          </div>
        ) : null}
        {extras.map((index) => {
          const values = [...new Set(rows.map((r) => r?.cells?.[index]).filter((v) => v != null && v !== ""))];
          if (!values.length) return null;
          return (
            <div key={`extra-${index}`} className="flex justify-between gap-3 border-t border-current/10 pt-1">
              <span className="opacity-75">{model.titleOf(index)}</span>
              <span className="truncate font-mono">{values.slice(0, 3).join(", ")}{values.length > 3 ? "…" : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function tooltipPositionStyle(o) {
  switch (o.tooltipPosition) {
    case "topLeft": return { left: 8, top: 8 };
    case "topRight": return { right: 8, top: 8 };
    case "bottomLeft": return { left: 8, bottom: 8 };
    case "bottomRight": return { right: 8, bottom: 8 };
    default: return null;
  }
}

/** A consistent tooltip for charts that draw their own SVG or HTML. */
export function HoverTooltip({ model, children, onProbe, className = "" }) {
  const ref = useRef(null);
  const tipRef = useRef(null);
  const [tip, setTip] = useState(null);
  const o = model.options;

  const move = (event) => {
    if (!o.tooltip || !onProbe) return;
    const root = ref.current;
    if (!root) return;
    const content = onProbe(event, root);
    if (!content) {
      setTip(null);
      return;
    }
    const box = root.getBoundingClientRect();
    const sx = box.width / (root.offsetWidth || box.width || 1) || 1;
    const sy = box.height / (root.offsetHeight || box.height || 1) || 1;
    setTip({ content, x: (event.clientX - box.left) / sx, y: (event.clientY - box.top) / sy });
  };

  let style = null;
  if (tip && ref.current) {
    style = tooltipPositionStyle(o);
    if (!style) {
      const w = tipRef.current?.offsetWidth || 200;
      const h = tipRef.current?.offsetHeight || 100;
      const root = ref.current;
      const left = tip.x + 12 + w > root.clientWidth ? Math.max(0, tip.x - w - 12) : tip.x + 12;
      const top = tip.y + 12 + h > root.clientHeight ? Math.max(0, tip.y - h - 12) : tip.y + 12;
      style = { left, top };
    }
  }
  return (
    <div
      ref={ref}
      className={cn("relative", className)}
      onPointerMove={move}
      onPointerDown={move}
      onPointerLeave={() => setTip(null)}
    >
      {children}
      {tip && o.tooltip ? (
        <div ref={tipRef} className="pointer-events-none absolute z-30" style={style}>
          <TooltipCard model={model} {...tip.content} />
        </div>
      ) : null}
    </div>
  );
}

export function ChartLegendList({ items, position = "bottom", align = "center", model }) {
  if (!items?.length) return null;
  const format = model?.textFormats?.legend;
  return (
    <ul
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1",
        position === "top" ? "pb-2" : "pt-2",
        align === "left" ? "justify-start" : align === "right" ? "justify-end" : "justify-center",
      )}
      style={format ? {
        fontSize: format.fontSize,
        fontWeight: format.fontWeight,
        fontStyle: format.fontStyle,
        textDecoration: format.underline ? "underline" : undefined,
      } : { fontSize: 11 }}
    >
      {items.map((item, i) => (
        <li key={`${item.label}-${i}`} className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-[2px]" style={{ background: item.color }} aria-hidden />
          <span data-chart-text="legend">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
