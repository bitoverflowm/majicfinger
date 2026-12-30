"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  Activity, AreaChart, ArrowLeft, BarChart2, BarChart3, CalendarDays, CandlestickChart,
  ChevronDown, CircleGauge, Grid3x3, LayoutGrid, LineChart, ListOrdered, MapPin, PieChart, Radar,
  RotateCcw, Radio, Sparkles, TrendingUp, Wallet, Waves, LayoutDashboard, X,
} from "lucide-react";
import {
  CHART_BASE_COLOR, CHART_CATEGORIES, CHART_TYPES, chartOptions, chartPalette, compatibleColumns,
  chartMappingColumns, getChartStyle, getChartType, resolveMapping, resolveOptions,
} from "@/lib/chartDesign";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import ChartColorPicker from "@/components/dashboardComposer/chartDesign/ChartColorPicker";
import ChartAnnotationMenu from "@/components/dashboardComposer/chartDesign/ChartAnnotationMenu";
import ChartSeriesOverlayMenu from "@/components/dashboardComposer/chartDesign/ChartSeriesOverlayMenu";
import { isTextFormatKey } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { buildChartModel } from "@/components/dashboardComposer/chartDesign/chartModel";
import { listChartSeries } from "@/lib/chartSeriesBinding";
import {
  newChartOverlay, overlayChoices, overlayLabel, readChartOverlays, withChartOverlays,
} from "@/lib/chartOverlays";

const ICONS = {
  market: TrendingUp,
  candlestick: CandlestickChart,
  price: LineChart,
  indicator: Activity,
  depth: Waves,
  orderbook: ListOrdered,
  portfolio: Wallet,
  liveline: Radio,
  area: AreaChart,
  bar: BarChart3,
  line: LineChart,
  pie: PieChart,
  radar: Radar,
  radial: CircleGauge,
  histogram: BarChart2,
  heatmap: LayoutGrid,
  animated: Sparkles,
  stats: LayoutDashboard,
  cohort: Grid3x3,
  calendar: CalendarDays,
};

const INPUT = "h-8 w-full min-w-0 rounded-lg border border-[#D6DEE7] bg-white px-2 text-[12px] text-[#17212E] outline-none focus-visible:border-[#0d99ff] focus-visible:ring-1 focus-visible:ring-[#0d99ff] disabled:opacity-50 dark:border-[#2B3746] dark:bg-[#161310] dark:text-[#E6EDF5]";
const SELECT_TRIGGER = "h-8 w-full min-w-0 rounded-lg border-[#D6DEE7] bg-white px-2 text-[12px] text-[#17212E] shadow-none focus:ring-1 focus:ring-[#0d99ff] focus:ring-offset-0 dark:border-[#2B3746] dark:bg-[#161310] dark:text-[#E6EDF5] [&>span]:min-w-0 [&>span]:truncate [&>svg]:ml-1 [&>svg]:shrink-0";
const MUTED = "text-[11px] leading-4 text-[#526174] dark:text-[#A7B4C4]";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0d99ff]";
const NONE = "__chart_none__";

function PanelSelect({ id, value, onValueChange, disabled, placeholder, children, ...props }) {
  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger id={id} className={SELECT_TRIGGER} data-chart-select="" {...props}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="z-[740] max-h-72 text-[12px]" position="popper">
        {children}
      </SelectContent>
    </Select>
  );
}

function Row({ label, children, id }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-2">
      <label htmlFor={id} className="min-w-0 text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]">{label}</label>
      {children}
    </div>
  );
}

function Section({ title, children, open, onToggle }) {
  const id = useId();
  return (
    <section className="border-t border-[#e4ddd4] dark:border-[#2c2824]" data-chart-design-section={title}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className={cn("flex w-full items-center justify-between py-3 text-left text-[12px] font-medium", FOCUS)}
      >
        {title}
        <ChevronDown className={cn("size-3.5 text-[#526174] transition-transform dark:text-[#A7B4C4]", open && "rotate-180")} aria-hidden />
      </button>
      {open ? <div id={id} className="flex flex-col gap-2.5 pb-3">{children}</div> : null}
    </section>
  );
}

function NumberInput({ id, option, value, onChange }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      id={id}
      type="number"
      className={INPUT}
      min={option.min}
      max={option.max}
      step={option.step || "any"}
      placeholder={option.optional ? "Automatic" : undefined}
      value={draft ?? value ?? ""}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw === "") {
          if (option.optional) onChange("");
          return;
        }
        const n = Number(raw);
        if (Number.isFinite(n) && (option.min == null || n >= option.min) && (option.max == null || n <= option.max)) onChange(n);
      }}
      onBlur={() => {
        if (draft != null && draft !== "") {
          const n = Number(draft);
          if (Number.isFinite(n)) onChange(Math.min(option.max ?? Infinity, Math.max(option.min ?? -Infinity, n)));
        }
        setDraft(null);
      }}
    />
  );
}

function ColorControl({ id, label, value, fallback, onChange, onReset, canReset }) {
  const current = value || fallback;
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-w-0 flex-col gap-2" data-chart-color={label}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-2">
        <label htmlFor={id} className="min-w-0 text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]">{label}</label>
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            id={id}
            type="button"
            aria-label={label}
            aria-expanded={open}
            data-chart-color-swatch=""
            onClick={() => setOpen((next) => !next)}
            className={cn("size-8 shrink-0 cursor-pointer rounded-md", FOCUS)}
            style={{ backgroundColor: current }}
          />
          <span className={cn(MUTED, "min-w-0 flex-1 truncate font-mono")}>{value || "Automatic"}</span>
          {canReset ? (
            <button type="button" aria-label={`Reset ${label.toLowerCase()}`} title="Reset color" onClick={onReset} className={cn("rounded p-1", FOCUS)}>
              <RotateCcw className="size-3" />
            </button>
          ) : null}
        </div>
      </div>
      {open ? <ChartColorPicker key={open ? "open" : "closed"} value={current} onChange={onChange} /> : null}
    </div>
  );
}

function OptionControl({ option, value, onChange, columns, options }) {
  const id = useId();
  if (option.kind === "boolean") {
    return (
      <Row label={option.label} id={id}>
        <div className="flex justify-end">
          <Switch
            id={id}
            size="sm"
            checked={!!value}
            onCheckedChange={onChange}
            data-chart-switch=""
            className="focus-visible:ring-[#0d99ff] focus-visible:ring-offset-0 data-[state=checked]:bg-[#0d99ff] data-[state=unchecked]:bg-[#d6dee7] dark:focus-visible:ring-[#0d99ff] dark:focus-visible:ring-offset-[#161310] dark:data-[state=checked]:bg-[#0d99ff] dark:data-[state=unchecked]:bg-[#3a342e] [&>span]:bg-white dark:[&>span]:bg-white"
          />
        </div>
      </Row>
    );
  }
  if (option.kind === "columns") {
    return (
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-[12px] text-[#526174] dark:text-[#A7B4C4]">{option.label}</legend>
        {columns.length ? (
          <div className="flex flex-wrap gap-1">
            {columns.map((c) => {
              const active = (value || []).includes(c.index);
              return (
                <button
                  key={c.index}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange(active ? value.filter((i) => i !== c.index) : [...(value || []), c.index])}
                  className={cn(
                    "max-w-full truncate rounded-full border px-2 py-0.5 text-[11px]",
                    FOCUS,
                    active ? "border-[#0d99ff] bg-[#0d99ff]/10 text-[#0b6fc2] dark:text-[#5cb8ff]" : "border-[#D6DEE7] dark:border-[#2B3746]",
                  )}
                >
                  {c.title}
                </button>
              );
            })}
          </div>
        ) : <p className={MUTED}>Select a data sheet to add columns.</p>}
      </fieldset>
    );
  }
  let control;
  if (option.kind === "select") {
    control = (
      <PanelSelect id={id} value={String(value ?? option.choices[0]?.value ?? "")} onValueChange={onChange}>
        {option.choices.map((c) => <SelectItem key={c.value} value={String(c.value)} className="text-[12px]">{c.label}</SelectItem>)}
      </PanelSelect>
    );
  } else if (option.kind === "number") {
    control = <NumberInput id={id} option={option} value={value} onChange={onChange} />;
  } else if (option.kind === "color") {
    const palette = chartPalette(options);
    const seriesIndex = /^color(\d)$/.exec(option.key);
    let fallback = CHART_BASE_COLOR;
    if (seriesIndex) {
      const c = palette[Number(seriesIndex[1]) - 1];
      fallback = /^#[0-9a-f]{6}$/i.test(c) ? c : CHART_BASE_COLOR;
    } else if (option.key === "background") fallback = "#161310";
    else if (option.key === "tooltipBackground") fallback = "#0B0A09";
    else if (option.key === "tooltipColor") fallback = "#f4efe8";
    else if (option.key === "gridColor") fallback = "#3a342e";
    const canReset = option.key === "color" ? value !== CHART_BASE_COLOR : !!value;
    return (
      <ColorControl
        id={id}
        label={option.label}
        value={value}
        fallback={fallback}
        onChange={onChange}
        canReset={canReset}
        onReset={() => onChange(option.key === "color" ? CHART_BASE_COLOR : "")}
      />
    );
  } else {
    control = (
      <input
        id={id}
        type="text"
        maxLength={option.key === "title" || option.key === "subtitle" || option.key === "sourceCaption" ? 1000 : 200}
        className={INPUT}
        value={value ?? ""}
        placeholder={option.placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return <Row label={option.label} id={id}>{control}</Row>;
}

function MappingControl({ field, columns, value, onChange, hasSource }) {
  const id = useId();
  const choices = compatibleColumns(field, columns);
  if (field.multi) {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="flex flex-col gap-1.5" data-chart-mapping={field.key}>
        <Row label={field.label} id={id}>
          <PanelSelect
            id={id}
            disabled={!hasSource || !choices.length}
            value={selected.length ? String(selected[0]) : NONE}
            onValueChange={(next) => {
              if (next === NONE) onChange([]);
              else {
                const index = Number(next);
                onChange([index, ...selected.slice(1).filter((i) => i !== index)]);
              }
            }}
          >
            <SelectItem value={NONE} className="text-[12px]">{!hasSource ? "Select data first" : !columns.length ? "Select columns or rows on the left" : choices.length ? "None" : "No compatible columns"}</SelectItem>
            {choices.map((c) => <SelectItem key={c.index} value={String(c.index)} className="text-[12px]">{c.title}</SelectItem>)}
          </PanelSelect>
        </Row>
        {hasSource && choices.length > 1 ? (
          <div className="flex flex-wrap justify-end gap-1" role="group" aria-label={`${field.label} series`}>
            {choices.map((c) => {
              const active = selected.includes(c.index);
              return (
                <button
                  key={c.index}
                  type="button"
                  aria-pressed={active}
                  title={c.title}
                  onClick={() => onChange(active ? selected.filter((i) => i !== c.index) : [...selected, c.index])}
                  className={cn(
                    "max-w-full truncate rounded-full border px-2 py-0.5 text-[11px]",
                    FOCUS,
                    active ? "border-[#0d99ff] bg-[#0d99ff]/10 text-[#0b6fc2] dark:text-[#5cb8ff]" : "border-[#D6DEE7] text-[#526174] dark:border-[#2B3746] dark:text-[#A7B4C4]",
                  )}
                >
                  {c.title}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div data-chart-mapping={field.key}>
      <Row label={field.label} id={id}>
        <PanelSelect
          id={id}
          disabled={!hasSource || !choices.length}
          value={value === "" || value == null ? NONE : String(value)}
          onValueChange={(next) => onChange(next === NONE ? "" : Number(next))}
        >
          <SelectItem value={NONE} className="text-[12px]">{!hasSource ? "Select data first" : !columns.length ? "Select columns or rows on the left" : !choices.length ? "No compatible columns" : "None"}</SelectItem>
          {choices.map((c) => <SelectItem key={c.index} value={String(c.index)} className="text-[12px]">{c.title}</SelectItem>)}
        </PanelSelect>
      </Row>
    </div>
  );
}

const PRESERVE_ON_STYLE = new Set([
  "title", "subtitle", "color", "color2", "color3", "color4", "color5", "color6", "palette", "background", "sourceCaption",
  "labelFontSize", "labelFontWeight", "labelFontStyle",
]);

function keepChartOption(key) {
  return PRESERVE_ON_STYLE.has(key) || key === "annotations" || key === "overlays" || key.startsWith("tooltip") || isTextFormatKey(key);
}

export default function ChartDesignPanel({
  design, onChange, sheet, selection, sheets = [], loadingData = false,
  tip = "", dataSectionRef, mappingRef, onCatalog, onClose,
}) {
  const [catalog, setCatalog] = useState(!design);
  const [overlayPicker, setOverlayPicker] = useState(false);
  const [openSection, setOpenSection] = useState("Data");
  const [mainOpen, setMainOpen] = useState(true);
  const [openOverlays, setOpenOverlays] = useState(() => new Set());
  useEffect(() => {
    if (design?.type) setCatalog(false);
  }, [design?.type]);
  useEffect(() => {
    onCatalog?.(catalog || !getChartType(design?.type));
  }, [catalog, design?.type, onCatalog]);
  const styleId = useId();
  const def = getChartType(design?.type);
  const columns = useMemo(
    () => (selection?.selected?.kind === "sheet" ? chartMappingColumns(sheet, selection, design) : []),
    [sheet, selection, design],
  );
  const options = useMemo(() => resolveOptions(design), [design]);
  const mapping = useMemo(() => (def ? resolveMapping(design, columns) : {}), [def, design, columns]);
  const chartModel = useMemo(() => {
    const model = buildChartModel(design, sheet, selection);
    return model ? { ...model, overlays: readChartOverlays(design) } : null;
  }, [design, sheet, selection]);
  const series = useMemo(() => (chartModel ? listChartSeries(chartModel) : []), [chartModel]);
  const groups = useMemo(() => {
    if (!def) return [];
    const map = new Map();
    for (const o of chartOptions(def.id)) {
      if (!map.has(o.group)) map.set(o.group, []);
      map.get(o.group).push(o);
    }
    return [...map.entries()];
  }, [def]);
  useEffect(() => {
    setOpenSection("Data");
  }, [def?.id]);
  const toggleSection = (title) => setOpenSection((current) => (current === title ? "" : title));

  if (catalog || !def) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <h3 className="text-[14px] font-medium">Chart type</h3>
          {def ? (
            <button type="button" onClick={() => setCatalog(false)} className={cn("rounded-md px-1.5 py-1 text-[11px] text-[#526174] hover:underline dark:text-[#A7B4C4]", FOCUS)}>
              Back to options
            </button>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden overscroll-contain pr-0.5" data-visual-scroll="">
          {CHART_CATEGORIES.map((cat) => (
            <section key={cat.id} aria-label={cat.label} data-chart-category={cat.id}>
              <h4 className="text-[12px] font-medium">{cat.label}</h4>
              <p className={cn(MUTED, "mb-2 mt-0.5")}>
                {cat.id === "blocks" ? "Ready-made charts, including live charts" : cat.description}
              </p>
              {cat.id === "annotations" ? (
                <div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-chart-annotation-option=""
                      aria-pressed={readChartOverlays(design).some((overlay) => overlay.kind === "annotation")}
                      onClick={() => {
                        if (!design) return;
                        const overlays = readChartOverlays(design);
                        if (!overlays.some((overlay) => overlay.kind === "annotation")) {
                          const overlay = newChartOverlay("annotation");
                          onChange(withChartOverlays(design, [...overlays, overlay]));
                          setOpenOverlays((current) => new Set(current).add(overlay.id));
                        }
                        setCatalog(false);
                      }}
                      className={cn(
                        "group flex min-h-[82px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border px-1.5 py-2.5 text-center transition-colors",
                        FOCUS,
                        readChartOverlays(design).some((overlay) => overlay.kind === "annotation")
                          ? "border-[#0d99ff] bg-[#0d99ff]/[0.08]"
                          : "border-[#e4ddd4] bg-white hover:border-[#0d99ff]/60 hover:bg-[#f7f4ef] dark:border-[#2c2824] dark:bg-[#161310] dark:hover:bg-[#221e1a]",
                      )}
                    >
                      <MapPin
                        aria-hidden
                        strokeWidth={1.6}
                        className={cn("size-6 shrink-0 transition-colors group-hover:text-[#0d99ff]", readChartOverlays(design).some((overlay) => overlay.kind === "annotation") ? "text-[#0d99ff]" : "text-[#1c1916] dark:text-[#f4efe8]")}
                      />
                      <span className="w-full break-words text-[11px] leading-[13px]">Annotations</span>
                    </button>
                  </div>
                  {!design ? <p className={cn(MUTED, "mt-2")}>Choose a chart first, then overlay annotations.</p> : null}
                </div>
              ) : (
              <div className="grid grid-cols-3 gap-2">
                {CHART_TYPES.filter((c) => c.category === cat.id).map((c) => {
                  const Icon = ICONS[c.id];
                  const active = def?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-chart-type={c.id}
                      aria-pressed={active}
                      onClick={() => {
                        if (!active) {
                          const preserved = {};
                          for (const [k, v] of Object.entries(design?.options || {})) {
                            if (keepChartOption(k)) preserved[k] = v;
                          }
                          onChange({ type: c.id, style: c.styles[0].id, mapping: {}, options: preserved });
                        }
                        setCatalog(false);
                      }}
                      className={cn(
                        "group flex min-h-[82px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border px-1.5 py-2.5 text-center transition-colors",
                        FOCUS,
                        active
                          ? "border-[#0d99ff] bg-[#0d99ff]/[0.08]"
                          : "border-[#e4ddd4] bg-white hover:border-[#0d99ff]/60 hover:bg-[#f7f4ef] dark:border-[#2c2824] dark:bg-[#161310] dark:hover:bg-[#221e1a]",
                      )}
                    >
                      <Icon
                        aria-hidden
                        strokeWidth={1.6}
                        className={cn("size-6 shrink-0 transition-colors group-hover:text-[#0d99ff]", active ? "text-[#0d99ff]" : "text-[#1c1916] dark:text-[#f4efe8]")}
                      />
                      <span className="w-full break-words text-[11px] leading-[13px]">{c.label}</span>
                      {c.id === "liveline" ? (
                        <span className="w-full break-words text-[10px] leading-[12px] text-[#526174] dark:text-[#A7B4C4]">
                          Optimized for live charts
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              )}
            </section>
          ))}
        </div>
      </div>
    );
  }

  const Icon = ICONS[def.id];
  const style = getChartStyle(def.id, design.style);
  const hasSource = selection?.selected?.kind === "sheet" && !!sheet;
  const setOption = (key, value) => onChange({ ...design, options: { ...(design.options || {}), [key]: value } });
  const setMapping = (key, value) => onChange({ ...design, mapping: { ...(design.mapping || {}), [key]: value } });
  const chartTextOn = (role) => String(options[role] || "").trim().length > 0;
  const setChartText = (role, value) => {
    const next = { ...(design.options || {}), [role]: value };
    if (value) next.showHeader = true;
    onChange({ ...design, options: next });
  };

  const standard = def.styles.filter((s) => !s.group);
  const spectrum = def.styles.filter((s) => s.group === "Spectrum");
  const overlays = readChartOverlays(design);
  const choices = overlayChoices(def.id);
  const saveOverlays = (next) => onChange(withChartOverlays(design, next));
  const addOverlay = (kind) => {
    if (kind === "annotation" && overlays.some((overlay) => overlay.kind === "annotation")) {
      const existing = overlays.find((overlay) => overlay.kind === "annotation");
      setOpenOverlays((current) => new Set(current).add(existing.id));
      setOverlayPicker(false);
      return;
    }
    const overlay = newChartOverlay(kind);
    saveOverlays([...overlays, overlay]);
    setOpenOverlays((current) => new Set(current).add(overlay.id));
    setOverlayPicker(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setCatalog(true)}
          aria-label="All chart types"
          title="All chart types"
          className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[#ddd4c8] hover:bg-[#efe8df] dark:border-[#3a342e] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          <ArrowLeft className="size-3.5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 truncate text-[14px] font-medium">
            <Icon className="size-4 shrink-0 text-[#0d99ff]" aria-hidden />
            {def.label}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            const kept = {};
            if (design.options?.overlays) kept.overlays = design.options.overlays;
            if (design.options?.annotations) kept.annotations = design.options.annotations;
            onChange({ ...design, options: kept });
          }}
          disabled={!Object.keys(design.options || {}).some((key) => key !== "annotations" && key !== "overlays")}
          title="Reset chart options"
          aria-label="Reset chart options"
          className={cn("rounded-md p-1.5 text-[#526174] hover:bg-[#f7f4ef] disabled:opacity-30 dark:text-[#A7B4C4] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          <RotateCcw className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chart"
          title="Close chart"
          data-chart-close=""
          className={cn("rounded-md p-1.5 text-[#526174] hover:bg-[#f7f4ef] dark:text-[#A7B4C4] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      <div className="mb-2 shrink-0">
        <button
          type="button"
          data-chart-overlay-add=""
          aria-expanded={overlayPicker}
          onClick={() => setOverlayPicker((open) => !open)}
          className={cn("h-8 w-full rounded-lg border border-[#ddd4c8] bg-white text-[12px] font-medium hover:bg-[#f7f4ef] dark:border-[#3a342e] dark:bg-[#161310] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          Overlay another chart
        </button>
        {overlayPicker ? (
          <div data-chart-overlay-picker="" className="mt-2 grid grid-cols-2 gap-1.5">
            {choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                data-chart-overlay-choice={choice.id}
                onClick={() => addOverlay(choice.id)}
                className={cn("rounded-lg border border-[#e4ddd4] px-2 py-1.5 text-left text-[12px] hover:border-[#0d99ff] dark:border-[#2c2824]", FOCUS)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pr-0.5" data-visual-scroll="">
        {overlays.length ? (
          <Section title="Main chart" open={mainOpen} onToggle={() => setMainOpen((open) => !open)}>
            {MainChartControls()}
          </Section>
        ) : (
          MainChartControls()
        )}
        {overlays.map((overlay) => (
          <Section
            key={overlay.id}
            title={overlayLabel(overlay)}
            open={openOverlays.has(overlay.id) || openOverlays.size === 0}
            onToggle={() => setOpenOverlays((current) => {
              const next = new Set(current.size ? current : overlays.map((item) => item.id));
              if (next.has(overlay.id)) next.delete(overlay.id);
              else next.add(overlay.id);
              return next;
            })}
          >
            <div data-chart-overlay-section={overlay.kind}>
              {overlay.kind === "annotation" ? (
                <>
                  <ChartAnnotationMenu
                    overlay={overlay}
                    sheets={sheets}
                    selection={selection}
                    series={series}
                    model={chartModel}
                    onChange={(next) => saveOverlays(overlays.map((item) => (item.id === overlay.id ? next : item)))}
                  />
                  <button
                    type="button"
                    data-chart-overlay-remove=""
                    onClick={() => saveOverlays(overlays.filter((item) => item.id !== overlay.id))}
                    className={cn("mt-2 text-[11px] text-[#526174] hover:underline dark:text-[#A7B4C4]", FOCUS)}
                  >
                    Remove overlay
                  </button>
                </>
              ) : (
                <ChartSeriesOverlayMenu
                  overlay={overlay}
                  sheet={sheet}
                  onChange={(next) => saveOverlays(next ? overlays.map((item) => (item.id === overlay.id ? next : item)) : overlays.filter((item) => item.id !== overlay.id))}
                />
              )}
            </div>
          </Section>
        ))}
      </div>
    </div>
  );

  function MainChartControls() {
    return (
      <>
        <div className="pb-3">
          <Row label="Style" id={styleId}>
            <PanelSelect
              id={styleId}
              data-chart-style-select=""
              value={style.id}
              onValueChange={(next) => {
                const preserved = {};
                for (const [k, v] of Object.entries(design.options || {})) {
                  if (keepChartOption(k)) preserved[k] = v;
                }
                onChange({ ...design, style: next, options: preserved });
              }}
            >
              {spectrum.length ? (
                <>
                  <SelectGroup>
                    <SelectLabel className="text-[11px]">shadcn</SelectLabel>
                    {standard.map((s) => <SelectItem key={s.id} value={s.id} className="text-[12px]">{s.label}</SelectItem>)}
                  </SelectGroup>
                  <SelectGroup>
                    <SelectLabel className="text-[11px]">Spectrum</SelectLabel>
                    {spectrum.map((s) => <SelectItem key={s.id} value={s.id} className="text-[12px]">{s.label}</SelectItem>)}
                  </SelectGroup>
                </>
              ) : def.styles.map((s) => <SelectItem key={s.id} value={s.id} className="text-[12px]">{s.label}</SelectItem>)}
            </PanelSelect>
          </Row>
        </div>

        <Section title="Data" open={openSection === "Data"} onToggle={() => toggleSection("Data")} key={`${def.id}-data`}>
          <div
            ref={dataSectionRef}
            data-chart-data-section=""
            className={cn(tip === "data" && "rounded-lg ring-2 ring-[#0d99ff] ring-offset-2 ring-offset-white dark:ring-offset-[#0B0A09]")}
          >
          {!hasSource ? (
            <p className={MUTED}>
              {loadingData ? "Loading data…" : selection?.selected?.kind === "integration"
                ? "This integration has not provided chart data yet. Select a data sheet to map its columns."
                : "Select data from this dashboard, another project, or a new integration to add real data to this chart."}
            </p>
          ) : hasSource && !columns.length ? (
            <p className={MUTED}>Select one or more columns or rows on the left. Only those columns and rows appear here.</p>
          ) : null}
          <div
            ref={mappingRef}
            data-chart-mapping-list=""
            className={cn("flex flex-col gap-2.5", tip === "mapping" && "rounded-lg p-1 ring-2 ring-[#0d99ff]")}
          >
          {def.fields.map((f) => (
            <MappingControl
              key={f.key}
              field={f}
              columns={columns}
              value={mapping[f.key]}
              onChange={(v) => setMapping(f.key, v)}
              hasSource={hasSource}
            />
          ))}
          </div>
          </div>
          {hasSource ? (
            <div className="flex items-center justify-between gap-2">
              <span className={cn(MUTED, "truncate")}>{sheet.title}</span>
              <button
                type="button"
                disabled={!Object.keys(design.mapping || {}).length}
                onClick={() => onChange({ ...design, mapping: {} })}
                className={cn("shrink-0 rounded text-[11px] underline underline-offset-2 disabled:no-underline disabled:opacity-40", FOCUS)}
              >
                Automatic mapping
              </button>
            </div>
          ) : null}
        </Section>

        <Section title="Text" open={openSection === "Text"} onToggle={() => toggleSection("Text")}>
          {[
            { role: "title", label: "Chart title", add: "Chart title" },
            { role: "subtitle", label: "Subtitle", add: "Subtitle" },
          ].map((field) => {
            const on = chartTextOn(field.role);
            return (
              <div key={field.role} className="flex items-center justify-between gap-2" data-chart-text-field={field.role}>
                <span className="text-[12px] font-medium">{field.label}</span>
                <button
                  type="button"
                  data-chart-text-toggle={field.role}
                  aria-label={`${on ? "Remove" : "Add"} ${field.label}`}
                  onClick={() => setChartText(field.role, on ? "" : field.add)}
                  className={cn("rounded-md px-2 py-1 text-[11px] font-medium text-[#0d99ff] hover:bg-[#0d99ff]/10", FOCUS)}
                >
                  {on ? "Remove" : "Add"}
                </button>
              </div>
            );
          })}
        </Section>

        {groups.map(([group, list]) => (
          <Section key={`${def.id}-${group}`} title={group} open={openSection === group} onToggle={() => toggleSection(group)}>
            {list.filter((o) => o.kind !== "text" || o.key === "prefix" || o.key === "suffix").map((o) => (
              <div key={o.key} data-chart-option={o.key}>
                <OptionControl option={o} value={options[o.key]} onChange={(v) => setOption(o.key, v)} columns={columns} options={options} />
              </div>
            ))}
          </Section>
        ))}
      </>
    );
  }
}
