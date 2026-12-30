"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { chartPalette } from "@/lib/chartDesign";
import ChartEditableText from "./ChartEditableText";
import ChartLabelFormatPopover from "./ChartLabelFormatPopover";
import ChartTextCiteControls from "./ChartTextCiteControls";
import {
  chartTextSelection,
  decorateChartCitations,
  highlightChartCitation,
  nextCitationNumber,
  readCitations,
} from "./chartCitations";
import {
  CHART_TEXT_FIELDS,
  editableTextRole,
  readLabelFormat,
  readTextFormat,
  readTextFormats,
  textCss,
  textFormatPatch,
} from "./chartLabelFormat";
import { retryImport } from "@/lib/retryImport";
import { chartSourceCaption } from "@/lib/chartSources";
import { buildChartModel, hasIndex } from "./chartModel";
import ChartAnnotationLayer from "./ChartAnnotationLayer";
import { readChartOverlays } from "@/lib/chartOverlays";
import { useSize } from "./shared";

const loading = () => <div className="h-full w-full" aria-busy="true" />;
const PrimitiveCharts = dynamic(() => retryImport(() => import("./PrimitiveCharts")), { ssr: false, loading });
const SpectrumCharts = dynamic(() => retryImport(() => import("./SpectrumCharts")), { ssr: false, loading });
const CustomCharts = dynamic(() => retryImport(() => import("./CustomCharts")), { ssr: false, loading });
const ChartLiveline = dynamic(() => retryImport(() => import("./ChartLiveline")), { ssr: false, loading });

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

const SOURCE_CAPTION = "ml-auto min-w-0 max-w-[48%] shrink-0 break-words text-right text-[#526174] dark:text-[#A7B4C4]";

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

const CHART_CITE_CSS = `
.chart-design-render [data-chart-cite-quote][data-chart-cite-hot] {
  background-color: #d946ef;
  color: #ffffff;
  border-radius: 2px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
.chart-design-render svg [data-chart-cite-quote][data-chart-cite-hot] {
  fill: #d946ef;
}
`;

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

  const model = useMemo(() => {
    const built = buildChartModel(design, sheet, selection);
    return built ? { ...built, overlays: readChartOverlays(design) } : null;
  }, [design, sheet, selection]);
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
  const [textEdit, setTextEdit] = useState(null);
  const [citeMenu, setCiteMenu] = useState(null);
  const savedCiteSelection = useRef(null);
  const citations = useMemo(() => readCitations(design?.options), [design?.options]);
  const hoveredCitation = useRef(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    let observer;
    const apply = () => {
      observer?.disconnect();
      decorateChartCitations(root, citations);
      highlightChartCitation(root, hoveredCitation.current);
      observer?.observe(root, { childList: true, subtree: true, characterData: true });
    };
    observer = new MutationObserver(apply);
    apply();
    return () => observer.disconnect();
  }, [citations, ref]);
  const hoverCitation = (number) => {
    hoveredCitation.current = number;
    highlightChartCitation(ref.current, number);
  };
  const rememberCiteSelection = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0).cloneRange();
    savedCiteSelection.current = {
      isCollapsed: false,
      rangeCount: 1,
      getRangeAt: () => range,
      toString: () => range.toString(),
    };
  };
  const openCiteMenu = (event) => {
    if (!onDesignChange) return;
    if (event.target instanceof Element && event.target.closest("[data-chart-cite-trigger]")) return;
    const picked = chartTextSelection(ref.current, savedCiteSelection.current);
    if (!picked?.role) return;
    event.preventDefault();
    event.stopPropagation();
    setCiteMenu({ ...picked, x: event.clientX, y: event.clientY });
  };
  const addCitation = (draft) => {
    commitOptions({
      citations: [...citations, { ...draft, n: nextCitationNumber(citations) }],
    });
    savedCiteSelection.current = null;
    window.getSelection()?.removeAllRanges();
  };
  const textFormats = readTextFormats(design?.options);
  const labelFormat = readLabelFormat(design?.options);
  const commitOptions = (patch) => {
    if (!onDesignChange || !design) return;
    onDesignChange({ ...design, options: { ...(design.options || {}), ...patch } });
  };
  const openTextEdit = (event, role, index = -1) => {
    if (!onDesignChange) return;
    event.preventDefault();
    event.stopPropagation();
    setTextEdit({ role, index, x: event.clientX, y: event.clientY });
  };
  const textValue = (role) => {
    if (role === "sourceCaption") return sourceCaption;
    const field = CHART_TEXT_FIELDS.find((item) => item.role === role);
    const saved = field ? design?.options?.[field.option] : "";
    return typeof saved === "string" ? saved : "";
  };
  const commitText = (role, value) => {
    if (role === "sourceCaption") {
      commitSourceCaption(value);
      return;
    }
    const field = CHART_TEXT_FIELDS.find((item) => item.role === role);
    if (!field) return;
    commitOptions({ [field.option]: value });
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
        textFormats,
        activeLabelIndex: textEdit?.role === "chartLabel" ? textEdit.index : -1,
        onLabelFormat: onDesignChange
          ? (event, index) => openTextEdit(event, "chartLabel", index)
          : null,
        onChartText: onDesignChange ? openTextEdit : null,
      };
      const animate = motionDuration > 0 || (o.animation && !reduced);
      const chartKey = `${type}:${design.style}:${replayKey}`;
      if (["area", "bar", "line", "pie", "radar", "radial"].includes(type)) {
        body = <PrimitiveCharts key={chartKey} model={sized} animate={animate} />;
      } else if (["heatmap", "animated"].includes(type)) {
        body = <CustomCharts key={chartKey} model={sized} animate={animate} />;
      } else if (type === "liveline") {
        body = <ChartLiveline key={chartKey} model={sized} />;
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
      className="chart-design-render relative flex h-full min-h-0 w-full flex-col overflow-visible rounded-xl bg-[#f7f4ef] text-[#1c1916] [--chart-design-grid:#e4ddd4] [--chart-design-muted:#526174] [--chart-design-surface:#f7f4ef] dark:bg-[#161310] dark:text-[#f4efe8] dark:[--chart-design-grid:#3a342e] dark:[--chart-design-muted:#A7B4C4] dark:[--chart-design-surface:#161310]"
      style={vars}
      onMouseUp={rememberCiteSelection}
      onContextMenu={openCiteMenu}
      onDoubleClick={(event) => {
        const node = event.target instanceof Element ? event.target.closest("[data-chart-text]") : null;
        const role = node?.getAttribute("data-chart-text");
        if (!role || role === "title" || role === "subtitle") return;
        openTextEdit(event, role);
      }}
    >
      <style>{CHART_CITE_CSS}</style>
      {o.background ? <style>{CHART_INK_CSS}</style> : null}
      {(o.title || o.subtitle || textEdit?.role === "title" || textEdit?.role === "subtitle") && o.showHeader ? (
        <div className="min-w-0 shrink-0 px-1 pb-2" data-chart-heading="">
          {o.title || textEdit?.role === "title" ? (
            <ChartEditableText
              role="title"
              text={o.title || ""}
              format={compact ? { ...textFormats.title, fontSize: Math.min(textFormats.title.fontSize, 12) } : textFormats.title}
              editable={!!onDesignChange}
              onEdit={openTextEdit}
              onCommit={(value) => commitText("title", value)}
              onClose={() => setTextEdit(null)}
              open={textEdit?.role === "title"}
            />
          ) : null}
          {o.subtitle || textEdit?.role === "subtitle" ? (
            <ChartEditableText
              role="subtitle"
              text={o.subtitle || ""}
              format={textFormats.subtitle}
              editable={!!onDesignChange}
              className="text-[#526174] dark:text-[#A7B4C4]"
              onEdit={openTextEdit}
              onCommit={(value) => commitText("subtitle", value)}
              onClose={() => setTextEdit(null)}
              open={textEdit?.role === "subtitle"}
            />
          ) : null}
        </div>
      ) : null}
      <div className="relative min-h-0 flex-1 overflow-visible" style={o.height > 0 ? { flex: "0 0 auto", height: o.height } : undefined}>
        <ChartErrorBoundary resetKey={resetKey}>{body}</ChartErrorBoundary>
        {!loadingData && !error && model.rows.length ? <ChartAnnotationLayer design={design} model={model} onDesignChange={onDesignChange} /> : null}
      </div>
      {onDesignChange ? (
        <ChartLabelFormatPopover
          anchor={textEdit}
          role={textEdit?.role}
          label={CHART_TEXT_FIELDS.find((field) => field.role === textEdit?.role)?.label || (textEdit?.role === "chartLabel" ? "Chart labels" : "Text format")}
          text={textEdit ? textValue(textEdit.role) : ""}
          editableText={!!textEdit && editableTextRole(textEdit.role)}
          format={textEdit ? readTextFormat(design?.options, textEdit.role) : labelFormat}
          onFormat={(patch) => {
            if (!textEdit) return;
            const current = readTextFormat(design?.options, textEdit.role);
            commitOptions(textFormatPatch(textEdit.role, { ...current, ...patch }));
          }}
          onText={(value) => {
            if (textEdit) commitText(textEdit.role, value);
          }}
          onClose={() => setTextEdit(null)}
        />
      ) : null}
      <div data-chart-footer="" className="mt-1 flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <ChartTextCiteControls
            menu={citeMenu}
            citations={citations}
            onAdd={addCitation}
            onCloseMenu={() => setCiteMenu(null)}
            onHoverCitation={hoverCitation}
          />
        </div>
        {model.sample ? (
          <div
            className="ml-auto min-w-0 max-w-[48%] shrink-0 break-words text-right text-[#526174] dark:text-[#A7B4C4]"
            data-chart-sample=""
            data-chart-text="sample"
            style={textCss(textFormats.sample)}
          >
            Sample data
          </div>
        ) : sourceCaption ? (
          <ChartEditableText
            role="sourceCaption"
            text={sourceCaption}
            format={textFormats.sourceCaption}
            editable={!!onDesignChange}
            className={SOURCE_CAPTION}
            onEdit={openTextEdit}
            onCommit={(value) => commitText("sourceCaption", value)}
            onClose={() => setTextEdit(null)}
            open={textEdit?.role === "sourceCaption"}
          />
        ) : null}
      </div>
    </div>
  );
}
