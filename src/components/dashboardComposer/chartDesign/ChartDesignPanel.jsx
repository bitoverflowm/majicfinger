"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  Activity, AreaChart, ArrowLeft, BarChart2, BarChart3, CalendarDays, CandlestickChart,
  ChevronDown, CircleGauge, Grid3x3, LayoutGrid, LineChart, ListOrdered, PieChart, Radar,
  RotateCcw, Search, Sparkles, TrendingUp, Wallet, Waves, LayoutDashboard,
} from "lucide-react";
import {
  CHART_BASE_COLOR, CHART_CATEGORIES, CHART_TYPES, chartOptions, chartPalette, compatibleColumns,
  chartMappingColumns, getChartStyle, getChartType, resolveMapping, resolveOptions,
} from "@/lib/chartDesign";
import { cn } from "@/lib/utils";

const ICONS = {
  market: TrendingUp,
  candlestick: CandlestickChart,
  price: LineChart,
  indicator: Activity,
  depth: Waves,
  orderbook: ListOrdered,
  portfolio: Wallet,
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

const INPUT = "h-8 w-full min-w-0 rounded-lg border border-[#D6DEE7] bg-white px-2 text-[12px] text-[#17212E] outline-none focus-visible:border-[#f6339a] focus-visible:ring-1 focus-visible:ring-[#f6339a] disabled:opacity-50 dark:border-[#2B3746] dark:bg-[#161310] dark:text-[#E6EDF5]";
const MUTED = "text-[11px] leading-4 text-[#526174] dark:text-[#A7B4C4]";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#f6339a]";

function Row({ label, children, id }) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-2">
      <label htmlFor={id} className="min-w-0 text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]">{label}</label>
      {children}
    </div>
  );
}

function Section({ title, children, defaultOpen = false, forceOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const expanded = forceOpen || open;
  const id = useId();
  return (
    <section className="border-t border-[#e4ddd4] dark:border-[#2c2824]">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={cn("flex w-full items-center justify-between py-3 text-left text-[12px] font-medium", FOCUS)}
      >
        {title}
        <ChevronDown className={cn("size-3.5 text-[#526174] transition-transform dark:text-[#A7B4C4]", expanded && "rotate-180")} aria-hidden />
      </button>
      {expanded ? <div id={id} className="flex flex-col gap-2.5 pb-3">{children}</div> : null}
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

function OptionControl({ option, value, onChange, columns, options }) {
  const id = useId();
  if (option.kind === "boolean") {
    return (
      <Row label={option.label} id={id}>
        <div className="flex justify-end">
          <button
            id={id}
            type="button"
            role="switch"
            aria-checked={!!value}
            onClick={() => onChange(!value)}
            className={cn("relative h-[18px] w-8 shrink-0 rounded-full transition-colors", FOCUS, value ? "bg-[#f6339a]" : "bg-[#d6dee7] dark:bg-[#3a342e]")}
          >
            <span className={cn("absolute top-[2px] size-[14px] rounded-full bg-white shadow transition-transform", value ? "translate-x-[16px]" : "translate-x-[2px]")} />
          </button>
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
                    active ? "border-[#f6339a] bg-[#f6339a]/10 text-[#c21875] dark:text-[#ff8ac2]" : "border-[#D6DEE7] dark:border-[#2B3746]",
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
      <select id={id} className={INPUT} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
        {option.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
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
    control = (
      <div className="flex min-w-0 items-center gap-1.5">
        <input
          id={id}
          type="color"
          value={value || fallback}
          onChange={(e) => onChange(e.target.value)}
          className="h-8 w-8 shrink-0 cursor-pointer rounded-md border border-[#D6DEE7] bg-transparent p-0.5 dark:border-[#2B3746]"
        />
        <span className={cn(MUTED, "min-w-0 flex-1 truncate font-mono")}>{value || "Automatic"}</span>
        {option.key === "color" ? (
          value !== CHART_BASE_COLOR ? (
            <button type="button" aria-label="Reset base color" title="Reset base color" onClick={() => onChange(CHART_BASE_COLOR)} className={cn("rounded p-1", FOCUS)}>
              <RotateCcw className="size-3" />
            </button>
          ) : null
        ) : value ? (
          <button type="button" aria-label={`Reset ${option.label.toLowerCase()}`} title="Reset color" onClick={() => onChange("")} className={cn("rounded p-1", FOCUS)}>
            <RotateCcw className="size-3" />
          </button>
        ) : null}
      </div>
    );
  } else {
    control = (
      <input
        id={id}
        type="text"
        maxLength={200}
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
          <select
            id={id}
            className={INPUT}
            disabled={!hasSource || !choices.length}
            value={selected.length ? String(selected[0]) : ""}
            onChange={(e) => {
              if (e.target.value === "") onChange([]);
              else {
                const next = Number(e.target.value);
                onChange([next, ...selected.slice(1).filter((i) => i !== next)]);
              }
            }}
          >
            <option value="">{!hasSource ? "Select data first" : !columns.length ? "Select columns or rows on the left" : choices.length ? "None" : "No compatible columns"}</option>
            {choices.map((c) => <option key={c.index} value={c.index}>{c.title}</option>)}
          </select>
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
                    active ? "border-[#f6339a] bg-[#f6339a]/10 text-[#c21875] dark:text-[#ff8ac2]" : "border-[#D6DEE7] text-[#526174] dark:border-[#2B3746] dark:text-[#A7B4C4]",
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
        <select
          id={id}
          className={INPUT}
          disabled={!hasSource || !choices.length}
          value={value === "" || value == null ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        >
          <option value="">{!hasSource ? "Select data first" : !columns.length ? "Select columns or rows on the left" : !choices.length ? "No compatible columns" : "None"}</option>
          {choices.map((c) => <option key={c.index} value={c.index}>{c.title}</option>)}
        </select>
      </Row>
    </div>
  );
}

const PRESERVE_ON_STYLE = new Set([
  "title", "subtitle", "color", "color2", "color3", "color4", "color5", "color6", "palette", "background",
]);

export default function ChartDesignPanel({
  design, onChange, sheet, selection, loadingData = false,
  tip = "", dataSectionRef, mappingRef, onCatalog,
}) {
  const [catalog, setCatalog] = useState(!design);
  useEffect(() => {
    onCatalog?.(catalog || !getChartType(design?.type));
  }, [catalog, design?.type, onCatalog]);
  const [search, setSearch] = useState("");
  const styleId = useId();
  const def = getChartType(design?.type);
  const columns = useMemo(
    () => (selection?.selected?.kind === "sheet" ? chartMappingColumns(sheet, selection, design) : []),
    [sheet, selection, design],
  );
  const options = useMemo(() => resolveOptions(design), [design]);
  const mapping = useMemo(() => (def ? resolveMapping(design, columns) : {}), [def, design, columns]);
  const groups = useMemo(() => {
    if (!def) return [];
    const map = new Map();
    for (const o of chartOptions(def.id)) {
      if (!map.has(o.group)) map.set(o.group, []);
      map.get(o.group).push(o);
    }
    return [...map.entries()];
  }, [def]);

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
              <p className={cn(MUTED, "mb-2 mt-0.5")}>{cat.description}</p>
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
                            if (PRESERVE_ON_STYLE.has(k) || k.startsWith("tooltip")) preserved[k] = v;
                          }
                          onChange({ type: c.id, style: c.styles[0].id, mapping: {}, options: preserved });
                        }
                        setSearch("");
                        setCatalog(false);
                      }}
                      className={cn(
                        "group flex min-h-[82px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border px-1.5 py-2.5 text-center transition-colors",
                        FOCUS,
                        active
                          ? "border-[#f6339a] bg-[#f6339a]/[0.08]"
                          : "border-[#e4ddd4] bg-white hover:border-[#f6339a]/60 hover:bg-[#f7f4ef] dark:border-[#2c2824] dark:bg-[#161310] dark:hover:bg-[#221e1a]",
                      )}
                    >
                      <Icon
                        aria-hidden
                        strokeWidth={1.6}
                        className={cn("size-6 shrink-0 transition-colors group-hover:text-[#f6339a]", active ? "text-[#f6339a]" : "text-[#1c1916] dark:text-[#f4efe8]")}
                      />
                      <span className="w-full break-words text-[11px] leading-[13px]">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  const Icon = ICONS[def.id];
  const category = CHART_CATEGORIES.find((c) => c.id === def.category);
  const style = getChartStyle(def.id, design.style);
  const hasSource = selection?.selected?.kind === "sheet" && !!sheet;
  const query = search.trim().toLowerCase();

  const setOption = (key, value) => onChange({ ...design, options: { ...(design.options || {}), [key]: value } });
  const setMapping = (key, value) => onChange({ ...design, mapping: { ...(design.mapping || {}), [key]: value } });

  const standard = def.styles.filter((s) => !s.group);
  const spectrum = def.styles.filter((s) => s.group === "Spectrum");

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
            <Icon className="size-4 shrink-0 text-[#f6339a]" aria-hidden />
            {def.label}
          </h3>
          <p className={MUTED}>{category?.label}</p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...design, options: {} })}
          disabled={!Object.keys(design.options || {}).length}
          title="Reset chart options"
          aria-label="Reset chart options"
          className={cn("rounded-md p-1.5 text-[#526174] hover:bg-[#f7f4ef] disabled:opacity-30 dark:text-[#A7B4C4] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          <RotateCcw className="size-3.5" aria-hidden />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pr-0.5" data-visual-scroll="">
        <div className="pb-3">
          <Row label="Style" id={styleId}>
            <select
              id={styleId}
              data-chart-style-select=""
              className={INPUT}
              value={style.id}
              onChange={(e) => {
                const preserved = {};
                for (const [k, v] of Object.entries(design.options || {})) {
                  if (PRESERVE_ON_STYLE.has(k) || k.startsWith("tooltip")) preserved[k] = v;
                }
                onChange({ ...design, style: e.target.value, options: preserved });
              }}
            >
              {spectrum.length ? (
                <>
                  <optgroup label="shadcn">
                    {standard.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </optgroup>
                  <optgroup label="Spectrum">
                    {spectrum.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </optgroup>
                </>
              ) : def.styles.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Row>
        </div>

        <Section title="Data" defaultOpen key={`${def.id}-data`}>
          <div
            ref={dataSectionRef}
            data-chart-data-section=""
            className={cn(tip === "data" && "rounded-lg ring-2 ring-[#f6339a] ring-offset-2 ring-offset-white dark:ring-offset-[#0B0A09]")}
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
            className={cn("flex flex-col gap-2.5", tip === "mapping" && "rounded-lg p-1 ring-2 ring-[#f6339a]")}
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

        <div className="border-t border-[#e4ddd4] py-3 dark:border-[#2c2824]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[#526174] dark:text-[#A7B4C4]" aria-hidden />
            <input
              type="search"
              aria-label="Search chart options"
              placeholder="Search options"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={cn(INPUT, "pl-7")}
            />
          </div>
        </div>

        {groups.map(([group, list]) => {
          const filtered = query
            ? list.filter((o) => `${o.label} ${group}`.toLowerCase().includes(query))
            : list;
          if (!filtered.length) return null;
          return (
            <Section key={`${def.id}-${group}`} title={group} defaultOpen={group === def.options[0]?.group} forceOpen={!!query}>
              {filtered.map((o) => (
                <div key={o.key} data-chart-option={o.key}>
                  <OptionControl option={o} value={options[o.key]} onChange={(v) => setOption(o.key, v)} columns={columns} options={options} />
                </div>
              ))}
            </Section>
          );
        })}
        {query && !groups.some(([group, list]) => list.some((o) => `${o.label} ${group}`.toLowerCase().includes(query))) ? (
          <p className={MUTED}>No matching options.</p>
        ) : null}
      </div>
    </div>
  );
}
