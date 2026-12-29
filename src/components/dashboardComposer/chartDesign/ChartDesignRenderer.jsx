"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { chartPalette } from "@/lib/chartDesign";
import ChartLabelFormatPopover from "./ChartLabelFormatPopover";
import { readLabelFormat } from "./chartLabelFormat";
import { retryImport } from "@/lib/retryImport";
import { chartSourceCaption } from "@/lib/chartSources";
import { buildChartModel, hasIndex } from "./chartModel";
import { useSize } from "./shared";

const loading = () => <div className="h-full w-full" aria-busy="true" />;
const PrimitiveCharts = dynamic(() => retryImport(() => import("./PrimitiveCharts")), { ssr: false, loading });
const SpectrumCharts = dynamic(() => retryImport(() => import("./SpectrumCharts")), { ssr: false, loading });
const CustomCharts = dynamic(() => retryImport(() => import("./CustomCharts")), { ssr: false, loading });

class ChartErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    if (this.state.error) {
      return <Message>Could not display this chart. Check the selected data and chart options.</Message>;
    }
    return this.props.children;
  }
}

const SOURCE_CAPTION = "shrink-0 pt-1 text-right text-[10px] text-[#526174] dark:text-[#A7B4C4]";

function ChartSourceCaption({ text, editable, onCommit }) {
  const [editing, setEditing] = useState(false);
  const nodeRef = useRef(null);
  const skipBlur = useRef(false);

  useEffect(() => {
    if (!editing || !nodeRef.current) return;
    const node = nodeRef.current;
    node.textContent = text;
    node.focus();
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editing, text]);

  const finish = (value) => {
    setEditing(false);
    onCommit?.(String(value || "").replace(/\s+/g, " ").trim().slice(0, 200));
  };

  return (
    <div
      ref={nodeRef}
      className={`${SOURCE_CAPTION} outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0d99ff]`}
      data-chart-source=""
      contentEditable={editing}
      suppressContentEditableWarning
      role={editing ? "textbox" : undefined}
      aria-label={editing ? "Chart source" : undefined}
      onDoubleClick={editable && !editing ? () => setEditing(true) : undefined}
      onBlur={(event) => {
        if (!editing) return;
        if (skipBlur.current) {
          skipBlur.current = false;
          return;
        }
        finish(event.currentTarget.textContent);
      }}
      onKeyDown={(event) => {
        if (!editing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          skipBlur.current = true;
          finish(event.currentTarget.textContent);
        } else if (event.key === "Escape") {
          event.preventDefault();
          skipBlur.current = true;
          event.currentTarget.textContent = text;
          setEditing(false);
        }
      }}
    >
      {editing ? null : text}
    </div>
  );
}

function Message({ children }) {
  return (
    <div className="flex h-full w-full items-center justify-center p-4 text-center text-[12px] text-[#526174] dark:text-[#A7B4C4]" data-chart-message="">
      {children}
    </div>
  );
}

function hexLuminance(value) {
  const hex = String(value || "").trim();
  const full = /^#([0-9a-f]{6})$/i.exec(hex);
  const short = /^#([0-9a-f]{3})$/i.exec(hex);
  if (!full && !short) return null;
  const raw = full ? full[1] : short[1].split("").map((c) => c + c).join("");
  const channel = (part) => {
    const s = parseInt(part, 16) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(raw.slice(0, 2)) + 0.7152 * channel(raw.slice(2, 4)) + 0.0722 * channel(raw.slice(4, 6));
}

function useDarkTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

const CHART_INK_CSS = `
.chart-design-render[data-chart-ink="dark"] [data-spectrum-root] :is(.dark\\:text-white, .dark\\:text-neutral-100, .dark\\:text-neutral-200, .dark\\:text-neutral-300, .text-neutral-950, .text-neutral-900):not([style*="color"]):not([role="tab"]) {
  color: #171717;
}
.chart-design-render[data-chart-ink="dark"] [data-spectrum-root] :is(.dark\\:text-neutral-400, .dark\\:text-neutral-500, .text-neutral-500, .text-neutral-400, .text-neutral-600):not([role="tab"]) {
  color: #525252;
}
.chart-design-render[data-chart-ink="dark"] [data-spectrum-root] button.dark\\:text-white {
  color: #171717;
  background-color: #fff;
  border-color: rgba(0, 0, 0, 0.1);
}
.chart-design-render[data-chart-ink="light"] [data-spectrum-root] :is(.text-neutral-950, .text-neutral-900, .dark\\:text-white, .dark\\:text-neutral-100):not([style*="color"]):not([role="tab"]) {
  color: #f8f4ef;
}
.chart-design-render[data-chart-ink="light"] [data-spectrum-root] :is(.text-neutral-500, .text-neutral-400, .text-neutral-600, .dark\\:text-neutral-400, .dark\\:text-neutral-500):not([role="tab"]) {
  color: #d4d4d4;
}
`;

export default function ChartDesignRenderer({ design, sheet, selection, sourceSheets = [], loadingData = false, error = "", compact = false, onDesignChange, replayKey = 0, motionDuration = 0 }) {
  const [ref, size] = useSize();
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const model = useMemo(() => buildChartModel(design, sheet, selection), [design, sheet, selection]);
  const defaultSourceCaption = model && !model.sample ? chartSourceCaption(sheet, sourceSheets) : "";
  const savedSourceCaption = typeof design?.options?.sourceCaption === "string" ? design.options.sourceCaption.trim() : "";
  const sourceCaption = savedSourceCaption || defaultSourceCaption;
  const commitSourceCaption = (value) => {
    if (!onDesignChange || !design) return;
    const options = { ...(design.options || {}) };
    if (!value || value === defaultSourceCaption) delete options.sourceCaption;
    else options.sourceCaption = value;
    onDesignChange({ ...design, options });
  };
  const [labelAnchor, setLabelAnchor] = useState(null);
  const [labelIndex, setLabelIndex] = useState(-1);
  const labelFormat = readLabelFormat(design?.options);
  const commitLabelFormat = (patch) => {
    if (!onDesignChange || !design) return;
    onDesignChange({ ...design, options: { ...(design.options || {}), ...patch } });
  };
  const darkTheme = useDarkTheme();
  if (!model) return null;
  const o = model.options;
  const palette = chartPalette(o);
  const type = model.def.id;

  let body;
  if (loadingData) body = <Message>Loading data…</Message>;
  else if (error) body = <Message>{error}</Message>;
  else if (!model.source) {
    body = <Message>{selection?.selected?.kind === "integration"
      ? "This integration has not provided chart data yet. Select a data sheet to map its columns."
      : "The selected data sheet is unavailable."}</Message>;
  } else {
    const missing = model.def.fields.filter((f) => {
      if (f.optional) return false;
      const v = model.mapping[f.key];
      return Array.isArray(v) ? !v.length : !hasIndex(v);
    });
    if (!model.sample && !model.columns.length) {
      body = <Message>Select one or more columns or rows on the left, then choose which column or row each chart field uses.</Message>;
    } else if (missing.length) {
      body = <Message>Select a compatible column for {missing.map((f) => f.label).join(", ")}.</Message>;
    } else if (!model.rows.length) {
      body = <Message>The selected data has no rows that can be displayed in this chart.</Message>;
    } else {
      const sized = {
        ...model,
        width: size.width,
        height: size.height,
        options: motionDuration > 0 ? { ...o, animation: true, animationDuration: motionDuration } : o,
        labelFormat,
        activeLabelIndex: labelAnchor ? labelIndex : -1,
        onLabelFormat: onDesignChange
          ? (event, index) => {
              event.preventDefault();
              event.stopPropagation();
              setLabelIndex(index);
              setLabelAnchor({ x: event.clientX, y: event.clientY });
            }
          : null,
      };
      const animate = motionDuration > 0 || (o.animation && !reduced);
      const chartKey = `${type}:${design.style}:${replayKey}`;
      if (["area", "bar", "line", "pie", "radar", "radial"].includes(type)) {
        body = <PrimitiveCharts key={chartKey} model={sized} animate={animate} />;
      } else if (["heatmap", "animated"].includes(type)) {
        body = <CustomCharts key={chartKey} model={sized} animate={animate} />;
      } else {
        body = <SpectrumCharts key={chartKey} model={sized} design={design} animate={animate} compact={compact} />;
      }
    }
  }

  const directional = o.palette === "directional";
  const up = directional ? "#2fbf71" : palette[0];
  const down = directional ? (o.color2 || "#f43f5e") : palette[1];
  const vars = {
    "--spectrum-chart-up": up,
    "--spectrum-chart-down": down,
    padding: compact ? Math.min(o.padding, 8) : o.padding,
    ...(o.background ? { backgroundColor: o.background, "--chart-design-surface": o.background } : {}),
  };
  palette.forEach((c, i) => {
    vars[`--spectrum-chart-${i + 1}`] = c;
    vars[`--spectrum-series-${i + 1}`] = c;
  });

  const resetKey = JSON.stringify(design);
  const backgroundLuma = o.background ? hexLuminance(o.background) : null;
  const ink = backgroundLuma == null ? (darkTheme ? "light" : "dark") : backgroundLuma > 0.45 ? "dark" : "light";
  if (o.background) {
    vars.color = ink === "dark" ? "#1c1916" : "#f4efe8";
    vars["--chart-design-muted"] = ink === "dark" ? "#526174" : "#A7B4C4";
    vars["--chart-design-grid"] = ink === "dark" ? "#e4ddd4" : "#3a342e";
  }
  return (
    <div
      ref={ref}
      data-chart-design-render={type}
      data-chart-design-style={design.style}
      data-chart-ink={ink}
      className="chart-design-render relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-xl bg-[#f7f4ef] text-[#1c1916] [--chart-design-grid:#e4ddd4] [--chart-design-muted:#526174] [--chart-design-surface:#f7f4ef] dark:bg-[#161310] dark:text-[#f4efe8] dark:[--chart-design-grid:#3a342e] dark:[--chart-design-muted:#A7B4C4] dark:[--chart-design-surface:#161310]"
      style={vars}
    >
      {o.background ? <style>{CHART_INK_CSS}</style> : null}
      {(o.title || o.subtitle) && o.showHeader ? (
        <div className="shrink-0 px-1 pb-2">
          {o.title ? <div className={compact ? "truncate text-[12px] font-medium" : "truncate text-[16px] font-medium"}>{o.title}</div> : null}
          {o.subtitle ? <div className="truncate text-[11px] text-[#526174] dark:text-[#A7B4C4]">{o.subtitle}</div> : null}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto" style={o.height > 0 ? { flex: "0 0 auto", height: o.height } : undefined}>
        <ChartErrorBoundary resetKey={resetKey}>{body}</ChartErrorBoundary>
      </div>
      {onDesignChange ? (
        <ChartLabelFormatPopover
          anchor={labelAnchor}
          format={labelFormat}
          onChange={commitLabelFormat}
          onClose={() => {
            setLabelAnchor(null);
            setLabelIndex(-1);
          }}
        />
      ) : null}
      {model.sample ? (
        <div className="shrink-0 pt-1 text-right text-[10px] text-[#526174] dark:text-[#A7B4C4]" data-chart-sample="">
          Sample data
        </div>
      ) : sourceCaption ? (
        <ChartSourceCaption text={sourceCaption} editable={!!onDesignChange} onCommit={commitSourceCaption} />
      ) : null}
    </div>
  );
}
