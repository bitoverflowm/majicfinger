"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import {
  Activity, Check, ChevronDown, Database, Download, FolderOpen, Grid3x3, History,
  LayoutDashboard, MoreHorizontal, Newspaper, Radio, Table2, Users, X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FeatureTip, useFeatureTipDismissal } from "@/components/ui/feature-tip";
import "@glideapps/glide-data-grid/dist/index.css";
import { buildIntegrationPickerRows } from "@/lib/connectIntegrationPickerRows";
import { chartSheetsFromTabs } from "@/lib/chartSources";
import { chartDesignForSheet } from "@/lib/visualizations/sheetCharts";
import { CHART_ROW_LIMIT } from "@/components/dashboardComposer/chartDesign/useChartSheet";
import { retryImport } from "@/lib/retryImport";
import { cn } from "@/lib/utils";
import { EmptyChartAxes } from "@/components/dashboardComposer/emptyChartAxes";
import { CHART_EXPORT_FORMATS, exportChart } from "@/components/dashboardComposer/chartMotionExport";
import { useChartSheet } from "@/components/dashboardComposer/chartDesign/useChartSheet";
import { ChartIntegrationConnectDialog } from "@/components/dashboardComposer/integrationConnectDialog";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";

const ChartSourceGrid = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/chartSourceGridInner")),
  { ssr: false, loading: () => <div className="h-24 rounded-lg bg-black/5 dark:bg-white/5" /> },
);
const ChartBlankGrid = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/chartBlankGridInner")),
  { ssr: false, loading: () => <div className="h-40 rounded-lg bg-black/5 dark:bg-white/5" /> },
);

const ChartDesignPanel = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/chartDesign/ChartDesignPanel")),
  { ssr: false, loading: () => <div className="text-[12px] text-muted-foreground">Loading chart types…</div> },
);
const ChartDesignRenderer = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/chartDesign/ChartDesignRenderer")),
  { ssr: false, loading: () => <div className="h-full w-full" aria-busy="true" /> },
);

const MUTED = "text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]";
const CHART_DATA_TIPS_ID = "chart-data-tips";
const HEADING = "text-[12px] font-medium text-[#17212E] dark:text-[#E6EDF5]";
const PANEL = "min-h-0 min-w-0 rounded-[22px] border border-[#e4ddd4] shadow-2xl dark:border-[#2c2824]";
const SIDE = "bg-white text-[#17212E] dark:bg-[#0B0A09] dark:text-[#E6EDF5]";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0d99ff]";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const EMPTY_DATA = { projects: [], selected: null, picked: [], columns: [], rows: [] };

const HISTORICAL = ["kalshiHistorical", "kalshiHistoricalV2", "polymarketHistorical"];
const PRESENT = ["kalshiLive", "polymarket", "chainlink", "binance"];
const NEWS_IDS = ["historicalNews", "newsLive"];
const SOURCE_OPTIONS = [
  { id: "dashboard", label: "This dashboard", icon: LayoutDashboard },
  {
    id: "empty",
    label: "blank sheet",
    icon: Grid3x3,
  },
  { id: "projects", label: "Other projects", icon: FolderOpen },
  { id: "historical", label: "Historical", icon: History },
  { id: "present", label: "The Present", icon: Radio },
  { id: "news", label: "News", icon: Newspaper },
  { id: "holders", label: "Holders", icon: Users },
  { id: "signal", label: "Signal", icon: Activity },
];
const PRIMARY_SOURCE_IDS = ["dashboard", "empty", "projects"];
const INTEGRATE_SOURCE_IDS = ["historical", "present", "news", "holders", "signal"];
const SIGNAL_MARKS = [
  { id: "x", name: "X", logoPath: "/x.png" },
  { id: "polymarket", name: "Polymarket", logoPath: "/polymarket.png" },
  { id: "kalshi", name: "Kalshi", logoPath: "/kalshi.png" },
];
const NEWS = [
  {
    id: "historicalNews",
    name: "Historical News",
    description: "Every headline from 2019 - now from major news outlets",
    available: true,
    news: true,
  },
  {
    id: "newsLive",
    name: "News Live",
    description: "Live headlines with keyword filters",
    available: true,
    news: true,
  },
];

function integrationGroups() {
  const all = [...buildIntegrationPickerRows(), ...NEWS].filter((item) => item.available);
  const pick = (ids) => ids.map((id) => all.find((item) => item.id === id)).filter(Boolean);
  return [
    { id: "historical", label: "Historical", items: pick(HISTORICAL) },
    { id: "present", label: "The Present", items: [...pick(PRESENT), ...all.filter((item) => !HISTORICAL.includes(item.id) && !PRESENT.includes(item.id) && !NEWS_IDS.includes(item.id))] },
    { id: "news", label: "News", items: pick(NEWS_IDS) },
  ].filter((group) => group.items.length > 0);
}

function sourceViewForChart(chart) {
  const selected = chart?.chartData?.selected;
  if (!selected) return "grid";
  if (selected.kind === "integration") {
    if (NEWS_IDS.includes(selected.id)) return "news";
    if (HISTORICAL.includes(selected.id)) return "historical";
    return "present";
  }
  if (selected.projectId) return "projects";
  return "dashboard";
}

function VenueMarks({ items, source }) {
  if (!items?.length) return null;
  return (
    <span className="mt-0.5 flex flex-wrap items-center justify-center gap-1" data-chart-source-venues={source}>
      {items.map((item) => (
        <span
          key={item.id}
          title={item.name}
          className="relative flex size-5 items-center justify-center rounded-md bg-white ring-1 ring-[#e4ddd4] dark:ring-[#2c2824]"
          style={
            String(item.id).startsWith("kalshi") || item.id === "kalshi"
              ? { backgroundColor: "#28CC95" }
              : String(item.id).includes("polymarket")
                ? { backgroundColor: "#2E5CFF" }
                : item.id === "binance" || item.id === "chainlink" || item.id === "x"
                  ? { backgroundColor: "#111111" }
                  : undefined
          }
        >
          {item.logoPath ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.logoPath} alt="" className="size-full rounded-md object-contain p-0.5" />
          ) : (
            <Database className="size-2.5 text-[#526174]" aria-hidden />
          )}
          {item.id === "kalshiHistoricalV2" ? (
            <span className="absolute -right-0.5 -top-0.5 rounded-sm bg-[#17212E] px-0.5 text-[7px] font-semibold leading-3 text-white dark:bg-[#E6EDF5] dark:text-[#171E27]">2</span>
          ) : null}
        </span>
      ))}
    </span>
  );
}

const SOURCE_ICON = 32;
const SOURCE_ICON_GAP = 4;

function SourceIconBar({ value, onChange }) {
  const rowRef = useRef(null);
  const [visibleCount, setVisibleCount] = useState(SOURCE_OPTIONS.length);

  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    const measure = () => {
      const width = el.clientWidth;
      const all = SOURCE_OPTIONS.length;
      const allWidth = all * SOURCE_ICON + (all - 1) * SOURCE_ICON_GAP;
      if (allWidth <= width) {
        setVisibleCount(all);
        return;
      }
      const available = Math.max(0, width - SOURCE_ICON - SOURCE_ICON_GAP);
      const count = Math.max(1, Math.floor((available + SOURCE_ICON_GAP) / (SOURCE_ICON + SOURCE_ICON_GAP)));
      setVisibleCount(Math.min(all - 1, count));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visible = SOURCE_OPTIONS.slice(0, visibleCount);
  const overflow = SOURCE_OPTIONS.slice(visibleCount);
  const overflowSelected = overflow.some((option) => option.id === value);

  const iconButton = (option, selected) => {
    const Icon = option.icon;
    return (
      <button
        key={option.id}
        type="button"
        aria-label={option.label}
        aria-pressed={selected}
        title={option.label}
        data-chart-source-tab={option.id}
        onClick={() => onChange(option.id)}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-lg",
          FOCUS,
          selected
            ? "bg-[#0d99ff] text-white"
            : "text-[#526174] hover:bg-[#efe8df] hover:text-[#17212E] dark:text-[#A7B4C4] dark:hover:bg-[#221e1a] dark:hover:text-[#E6EDF5]",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
      </button>
    );
  };

  return (
    <div
      ref={rowRef}
      className="flex min-w-0 flex-1 flex-nowrap items-center justify-end gap-1 overflow-hidden"
      data-chart-source-tabs=""
      role="toolbar"
      aria-label="Chart data sources"
    >
      <div className="ml-auto flex flex-nowrap items-center justify-end gap-1">
      {visible.map((option) => iconButton(option, option.id === value))}
      {overflow.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="More sources"
              title="More sources"
              data-chart-source-more=""
              className={cn(
                "inline-flex size-8 shrink-0 items-center justify-center rounded-lg",
                FOCUS,
                overflowSelected
                  ? "bg-[#0d99ff] text-white"
                  : "text-[#526174] hover:bg-[#efe8df] hover:text-[#17212E] dark:text-[#A7B4C4] dark:hover:bg-[#221e1a] dark:hover:text-[#E6EDF5]",
              )}
            >
              <MoreHorizontal className="size-3.5" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[760] min-w-[10.5rem] dark:border-[#2c2824] dark:bg-[#161310]">
            {overflow.map((option) => {
              const Icon = option.icon;
              const selected = option.id === value;
              return (
                <DropdownMenuItem
                  key={option.id}
                  data-chart-source-tab={option.id}
                  aria-label={option.label}
                  onSelect={() => onChange(option.id)}
                  className={cn(
                    "gap-2 text-[12px] dark:focus:bg-[#221e1a]",
                    selected && "bg-[#0d99ff] text-white focus:bg-[#0d99ff] focus:text-white dark:focus:bg-[#0d99ff]",
                  )}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {option.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      </div>
    </div>
  );
}

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function findChart(id) {
  if (typeof document === "undefined") return null;
  return (
    [...document.querySelectorAll(`[data-block-id="${CSS.escape(id)}"]`)].find(
      (el) => el.getClientRects().length > 0,
    ) || null
  );
}

function scrollChartIntoView(el) {
  if (!el) return;
  let scroller = el.parentElement;
  while (scroller && scroller !== document.body) {
    const style = window.getComputedStyle(scroller);
    if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
    scroller = scroller.parentElement;
  }
  if (!scroller || scroller === document.body) return;
  const rect = el.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  const topLimit = view.top + 56;
  const bottomLimit = view.bottom - 80;
  if (rect.top < topLimit || rect.bottom > bottomLimit) {
    const offset = Math.max(56, (view.height - rect.height) / 2);
    scroller.scrollTop += rect.top - view.top - offset;
  }
  if (rect.left < view.left || rect.right > view.right) {
    scroller.scrollLeft += rect.left - view.left - 24;
  }
}

function transformToSource(source, target) {
  if (!source || !target || !target.width || !target.height) return "none";
  return `translate(${source.left - target.left}px, ${source.top - target.top}px) scale(${source.width / target.width}, ${source.height / target.height})`;
}

async function getJson(url, signal) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.success) {
    throw new Error(json?.message || "Could not load data.");
  }
  return json.data;
}

function useRemote(url) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ url: null, data: null, error: "", loading: !!url });
  useEffect(() => {
    if (!url) {
      setState({ url: null, data: null, error: "", loading: false });
      return undefined;
    }
    const controller = new AbortController();
    setState({ url, data: null, error: "", loading: true });
    getJson(url, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ url, data, error: "", loading: false });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setState({ url, data: null, error: error.message || "Could not load data.", loading: false });
        }
      });
    return () => controller.abort();
  }, [url, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const current = state.url === url ? state : { data: null, error: "", loading: !!url };
  return { ...current, retry };
}

function ErrorLine({ message, onRetry }) {
  return (
    <div role="alert" className={cn(MUTED, "py-2")}>
      {message}{" "}
      <button type="button" onClick={onRetry} className={cn("font-medium underline underline-offset-2", FOCUS)}>
        Retry
      </button>
    </div>
  );
}

function toggle(list, value) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value].sort((a, b) => a - b);
}

function sameSelection(a, b) {
  return !!a && !!b && a.kind === b.kind && a.id === b.id && (a.projectId || "") === (b.projectId || "") && (a.tabId || "") === (b.tabId || "");
}

function sheetSelection(sheet, projectId = "") {
  return {
    kind: "sheet",
    id: sheet.id,
    ...(projectId ? { projectId } : {}),
    ...(sheet.tabId ? { tabId: sheet.tabId } : {}),
  };
}

function effectivePicked(data) {
  if (Array.isArray(data?.picked) && data.picked.length) return data.picked;
  if (data?.selected?.kind === "sheet") return [data.selected];
  return [];
}

function sheetHaystack(sheet) {
  return `${sheet?.title || ""} ${sheet?.table || ""} ${sheet?.integrationId || ""} ${sheet?.provenance?.table || ""}`.toLowerCase();
}

function isHolderSheet(sheet) {
  return sheetHaystack(sheet).includes("holder");
}

function isNewsSheet(sheet) {
  const text = sheetHaystack(sheet);
  return NEWS_IDS.includes(sheet?.integrationId) || text.includes("news") || text.includes("headline");
}

function isSignalSheet(sheet) {
  return sheetHaystack(sheet).includes("signal");
}

function findSheetBlock(pages, id) {
  for (const list of Object.values(pages || {})) {
    if (!Array.isArray(list)) continue;
    const block = list.find((item) => item?.type === "sheet" && String(item.id) === String(id));
    if (block) return block;
  }
  return null;
}

function SheetMeta({ sheet, showTabs, className }) {
  return (
    <span className={cn(MUTED, "block truncate text-[11px]", className)}>
      {showTabs && sheet.tabName ? `${sheet.tabName} · ` : ""}
      {sheet.rowCount} {sheet.rowCount === 1 ? "row" : "rows"} · {sheet.columns.length}{" "}
      {sheet.columns.length === 1 ? "column" : "columns"}
    </span>
  );
}

function SheetList({ sheets, projectId = "", data, onSelect, onData, onRenameColumn, showTabs }) {
  const picked = effectivePicked(data);
  const inList = (sheet) => picked.some((item) => sameSelection(item, sheetSelection(sheet, projectId)));
  const listed = picked.length ? sheets.filter(inList) : sheets;
  const hidden = picked.length ? sheets.filter((sheet) => !inList(sheet)) : [];

  const choose = (sheet) => {
    const selection = sheetSelection(sheet, projectId);
    const active = sameSelection(data.selected, selection);
    if (active) {
      const nextPicked = picked.filter((item) => !sameSelection(item, selection));
      const fallback = nextPicked.find((item) => sheets.some((row) => sameSelection(item, sheetSelection(row, projectId))));
      onSelect(fallback || null, nextPicked);
      return;
    }
    const nextPicked = picked.some((item) => sameSelection(item, selection)) ? picked : [...picked, selection];
    onSelect(selection, nextPicked);
  };

  return (
    <div data-chart-sheet-list={picked.length ? "selected" : "all"}>
      {listed.map((sheet) => {
        const selection = sheetSelection(sheet, projectId);
        const active = sameSelection(data.selected, selection);
        const chosen = picked.some((item) => sameSelection(item, selection));
        return (
          <div
            key={`${sheet.tabId}:${sheet.id}`}
            className="border-b border-[#D6DEE7] last:border-b-0 dark:border-[#2B3746]"
            data-chart-sheet={sheet.id}
            data-chart-sheet-picked={chosen ? "" : undefined}
          >
            <button
              type="button"
              aria-pressed={active}
              onClick={() => choose(sheet)}
              className={cn(
                "my-1 flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors",
                FOCUS,
                active || chosen
                  ? "bg-[#0d99ff]/15 dark:bg-[#0d99ff]/20"
                  : "hover:bg-[#f7f4ef] dark:hover:bg-[#1c1916]",
              )}
            >
              <Table2 className="size-3.5 shrink-0 text-[#526174] dark:text-[#A7B4C4]" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium" title={sheet.title}>{sheet.title}</span>
                <SheetMeta sheet={sheet} showTabs={showTabs} />
              </span>
              {chosen ? <Check className="size-3.5 shrink-0 text-[#0d99ff]" aria-hidden /> : null}
            </button>
            {active ? (
              <div className="flex flex-col gap-2 px-1 pb-2.5 pt-1" data-chart-sheet-details="">
                {sheet.columns.length && sheet.rows.length ? (
                  <>
                    <p className={MUTED}>Select one or more columns or rows. Only those columns and rows appear in chart mapping.</p>
                    <ChartSourceGrid
                      sheet={sheet}
                      columns={data.columns}
                      rows={data.rows}
                      onToggleColumn={(index) => onData({ ...data, columns: toggle(data.columns, index) })}
                      onToggleRow={(index) => onData({ ...data, rows: toggle(data.rows, index) })}
                      onRenameColumn={!projectId && onRenameColumn ? (index, title) => onRenameColumn(sheet.id, index, title) : undefined}
                    />
                  </>
                ) : (
                  <p className={MUTED}>This sheet has no data yet.</p>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
      {hidden.length ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              data-chart-sheet-more=""
              aria-label="Other sheets"
              className={cn(
                "mt-2 flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-[#D6DEE7] bg-white px-2.5 text-left text-[12px] hover:border-[#0d99ff] hover:bg-[#f7f4ef] dark:border-[#2B3746] dark:bg-[#161310] dark:hover:bg-[#221e1a]",
                FOCUS,
              )}
            >
              <span className="truncate">Other sheets</span>
              <ChevronDown className="size-3.5 shrink-0" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="z-[760] max-h-56 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto dark:border-[#2c2824] dark:bg-[#161310]">
            {hidden.map((sheet) => (
              <DropdownMenuItem
                key={`${sheet.tabId}:${sheet.id}`}
                data-chart-sheet-option={sheet.id}
                onSelect={() => choose(sheet)}
                className="group items-start gap-2 text-[12px] focus:bg-[#0d99ff] focus:text-white dark:focus:bg-[#0d99ff] dark:focus:text-white"
              >
                <Table2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium" title={sheet.title}>{sheet.title}</span>
                  <SheetMeta sheet={sheet} showTabs={showTabs} className="group-focus:text-white/80" />
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

function IntegrationList({ items, data, onSelect }) {
  return items.map((item) => {
    const selection = { kind: "integration", id: item.id };
    const selected = sameSelection(data.selected, selection);
    return (
      <div key={item.id} className="border-b border-[#D6DEE7] last:border-b-0 dark:border-[#2B3746]">
        <button
          type="button"
          aria-pressed={selected}
          data-chart-integration={item.id}
          onClick={() => onSelect(selected ? null : selection)}
          className={cn(
            "flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors",
            FOCUS,
            selected ? "bg-[#e8f1ec] dark:bg-[#1b2b24]" : "hover:bg-[#f7f4ef] dark:hover:bg-[#1c1916]",
          )}
        >
          <span
            className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f7f4ef] text-[#526174] dark:bg-[#221e1a] dark:text-[#A7B4C4]"
            style={
              item.id.startsWith("kalshi")
                ? { backgroundColor: "#28CC95" }
                : item.id === "chainlink"
                  ? { backgroundColor: "#375BD2" }
                  : undefined
            }
          >
            {item.logoPath ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.logoPath} alt="" className="size-full object-contain" />
            ) : item.news ? (
              <Newspaper className="size-3.5" aria-hidden />
            ) : (
              <Database className="size-3.5" aria-hidden />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-medium">{item.name}</span>
            {selected ? (
              <span className={cn(MUTED, "mt-0.5 block")}>{item.description}</span>
            ) : null}
          </span>
          {selected ? <Check className="size-3.5 shrink-0 text-[#0f7a58] dark:text-[#9ee0c4]" aria-hidden /> : null}
        </button>
      </div>
    );
  });
}

function ConnectedProject({ id, name, data, onSelect, onData, onRemove }) {
  const remote = useRemote(`/api/workspace-dashboards/chart-sources?project=${encodeURIComponent(id)}`);
  const title = remote.data?.name || name || "Project";
  const sheets = remote.data?.sheets || [];
  return (
    <div className="mt-2 rounded-lg border border-[#e4ddd4] p-2 dark:border-[#2c2824]" data-chart-project={id}>
      <div className="flex min-w-0 items-center gap-1.5">
        <FolderOpen className="size-3.5 shrink-0 text-[#526174] dark:text-[#A7B4C4]" aria-hidden />
        <span className={cn(HEADING, "min-w-0 flex-1 truncate")} title={title}>{title}</span>
        <button
          type="button"
          aria-label={`Remove project ${title}`}
          onClick={onRemove}
          className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[#526174] hover:bg-[#efe8df] dark:text-[#A7B4C4] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          <X className="size-3" aria-hidden />
        </button>
      </div>
      {remote.loading ? <p className={cn(MUTED, "py-2")}>Loading data sheets…</p> : null}
      {remote.error ? <ErrorLine message={remote.error} onRetry={remote.retry} /> : null}
      {!remote.loading && !remote.error ? (
        sheets.length ? (
          <SheetList
            sheets={sheets}
            projectId={id}
            data={data}
            onSelect={onSelect}
            onData={onData}
            showTabs={new Set(sheets.map((sheet) => sheet.tabId)).size > 1}
          />
        ) : (
          <p className={cn(MUTED, "py-2")}>No data sheets in this project.</p>
        )
      ) : null}
    </div>
  );
}

export default function ChartCreationMode({
  chart,
  initial,
  startedAt,
  projectId,
  pages,
  tabs,
  tables,
  loadingSheets,
  onChange,
  onDesignChange,
  onClosed,
  onAddBlankSheet,
  onUpdateBlankSheet,
  onRenameSheetColumn,
}) {
  const [focused, setFocused] = useState(!initial);
  const chartId = chart.id;
  const rootRef = useRef(null);
  const centerRef = useRef(null);
  const replayWaiters = useRef([]);
  const [exporting, setExporting] = useState(false);
  const [exportReplay, setExportReplay] = useState(0);
  const [motionDuration, setMotionDuration] = useState(0);
  const backdropRef = useRef(null);
  const closingRef = useRef(false);
  const hiddenRef = useRef(null);
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);
  const dropdownButtonRef = useRef(null);
  const [sourceView, setSourceView] = useState(() => sourceViewForChart(chart));
  const [blankSheetId, setBlankSheetId] = useState("");
  const [connectSurface, setConnectSurface] = useState(null);

  const data = useMemo(
    () => ({
      projects: chart.chartData?.projects || EMPTY_DATA.projects,
      selected: chart.chartData?.selected || null,
      picked: Array.isArray(chart.chartData?.picked) ? chart.chartData.picked : EMPTY_DATA.picked,
      columns: chart.chartData?.columns || EMPTY_DATA.columns,
      rows: chart.chartData?.rows || EMPTY_DATA.rows,
    }),
    [chart.chartData],
  );
  const design = chart.chartDesign || null;
  const designRef = useRef(design);
  designRef.current = design;
  useEffect(() => {
    const waiters = replayWaiters.current;
    replayWaiters.current = [];
    waiters.forEach((resolve) => resolve());
  }, [exportReplay, motionDuration]);
  const replayChartLoad = () => new Promise((resolve) => {
    replayWaiters.current.push(() => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    setMotionDuration(1600);
    setExportReplay((count) => count + 1);
  });
  const runExport = async (format) => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportChart(centerRef.current, format, chart.title || design?.type || "chart", {
        replay: format === "gif" || format === "mp4" ? replayChartLoad : undefined,
      });
    } catch (error) {
      console.error("Chart export failed", error);
    } finally {
      setMotionDuration(0);
      setExporting(false);
    }
  };
  const resetMapping = useCallback(() => {
    const current = designRef.current;
    if (current && (Object.keys(current.mapping || {}).length || current.options?.tooltipColumns?.length)) {
      const options = { ...(current.options || {}) };
      delete options.tooltipColumns;
      onDesignChange?.({ ...current, mapping: {}, options });
    }
  }, [onDesignChange]);
  const onSelect = useCallback(
    (selected, picked) => {
      resetMapping();
      const current = effectivePicked(data);
      const nextPicked = Array.isArray(picked)
        ? picked
        : selected?.kind === "sheet" && !current.some((item) => sameSelection(item, selected))
          ? [...current, selected]
          : current;
      onChange({ ...data, selected, picked: nextPicked, columns: [], rows: [] });
    },
    [data, onChange, resetMapping],
  );
  const onSheetData = useCallback((next) => {
    if (JSON.stringify(next.columns) !== JSON.stringify(data.columns) || JSON.stringify(next.rows) !== JSON.stringify(data.rows)) {
      resetMapping();
    }
    onChange(next);
  }, [data.columns, data.rows, onChange, resetMapping]);

  // Let the new container finish appearing on the dashboard before moving it to the center.
  useEffect(() => {
    if (focused) return undefined;
    let frame = 0;
    let timer = 0;
    const start = Date.now();
    const wait = () => {
      const el = findChart(chartId);
      if (!el && Date.now() - start < 3000) {
        frame = window.requestAnimationFrame(wait);
        return;
      }
      scrollChartIntoView(el);
      const duration = reducedMotion() ? 0 : 850;
      const elapsed = startedAt ? Date.now() - startedAt : 0;
      // Start counting once the container is visible; a slow first render should still show the pop.
      const delay = el ? Math.max(duration - Math.min(elapsed, 200), reducedMotion() ? 0 : 650) : 0;
      timer = window.setTimeout(() => setFocused(true), delay);
    };
    frame = window.requestAnimationFrame(wait);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [chartId, focused, startedAt]);

  const restoreChart = useCallback(() => {
    if (hiddenRef.current) {
      hiddenRef.current.el.style.visibility = hiddenRef.current.visibility;
      hiddenRef.current = null;
    }
  }, []);

  useLayoutEffect(() => {
    if (!focused) return undefined;
    const previousFocus = document.activeElement;
    const source = findChart(chartId);
    scrollChartIntoView(source);
    const target = centerRef.current;
    const animations = [];
    if (source) {
      hiddenRef.current = { el: source, visibility: source.style.visibility };
      source.style.visibility = "hidden";
    }
    if (!reducedMotion()) {
      if (target) {
        const from = transformToSource(source?.getBoundingClientRect(), target.getBoundingClientRect());
        animations.push(
          target.animate(
            source
              ? [
                  { transform: from, opacity: 1 },
                  { transform: "none", opacity: 1 },
                ]
              : [
                  { transform: "scale(0.96)", opacity: 0 },
                  { transform: "none", opacity: 1 },
                ],
            { duration: 520, easing: EASE },
          ),
        );
      }
      if (backdropRef.current) {
        animations.push(backdropRef.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-out" }));
      }
      rootRef.current?.querySelectorAll("[data-chart-panel]").forEach((panel) => {
        const side = panel.getAttribute("data-chart-panel");
        if (side === "center") return;
        const x = side === "left" ? -16 : side === "right" ? 16 : 0;
        animations.push(
          panel.animate(
            [
              { opacity: 0, transform: `translateX(${x}px)` },
              { opacity: 1, transform: "none" },
            ],
            { duration: 420, delay: 100, easing: EASE, fill: "backwards" },
          ),
        );
      });
    }
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      animations.forEach((animation) => animation.cancel());
      restoreChart();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [chartId, focused, restoreChart]);

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setDropdownOpen(false);
    const target = centerRef.current;
    const source = findChart(chartId);
    if (reducedMotion() || !target) {
      onClosedRef.current();
      return;
    }
    const to = transformToSource(source?.getBoundingClientRect(), target.getBoundingClientRect());
    const current = window.getComputedStyle(target).transform;
    target.getAnimations().forEach((animation) => animation.cancel());
    const options = { duration: 380, easing: EASE, fill: "forwards" };
    target.animate(
      [
        { transform: current === "none" ? "none" : current, opacity: 1 },
        { transform: source ? to : "scale(0.96)", opacity: source ? 1 : 0 },
      ],
      options,
    );
    backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], options);
    rootRef.current?.querySelectorAll("[data-chart-panel]").forEach((panel) => {
      panel.animate([{ opacity: window.getComputedStyle(panel).opacity }, { opacity: 0 }], {
        duration: 240,
        easing: "ease-out",
        fill: "forwards",
      });
    });
    window.setTimeout(() => onClosedRef.current(), 390);
  }, [chartId]);

  useEffect(() => {
    if (!focused) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (document.querySelector("[role='listbox'][data-state='open']")) return;
        if (document.querySelector("[data-chart-source-more][data-state='open']")) return;
        if (document.querySelector("[data-chart-export][data-state='open']")) return;
        if (document.querySelector("[data-chart-sheet-more][data-state='open']")) return;
        if (document.querySelector("[data-chart-label-format]")) return;
        if (document.querySelector("[data-chart-cite-menu], [data-chart-cite-dialog]")) return;
        if (document.querySelector("[data-chart-connect]")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (tipOpenRef.current) {
          const step = tipStepRef.current;
          setTipStep(step === "data" ? "sources" : step === "sources" ? "sources-done" : "done");
          return;
        }
        if (dropdownOpen) {
          setDropdownOpen(false);
          dropdownButtonRef.current?.focus();
        } else {
          close();
        }
        return;
      }
      if (event.key === "Tab") {
        if (document.querySelector("[data-chart-connect]")) return;
        if (document.activeElement?.closest?.("[data-radix-popper-content-wrapper]")) return;
        const items = [
          ...(rootRef.current?.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ) || []),
        ].filter((el) => el.getClientRects().length > 0);
        if (!items.length) {
          event.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === rootRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !rootRef.current?.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close, dropdownOpen, focused]);

  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const onDown = (event) => {
      if (!dropdownRef.current?.contains(event.target)) setDropdownOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [dropdownOpen]);

  const projects = useRemote("/api/workspace-dashboards/chart-sources");
  const otherProjects = useMemo(
    () => (projects.data || []).filter((project) => String(project.id) !== String(projectId || "")),
    [projects.data, projectId],
  );
  const availableProjects = otherProjects.filter((project) => !data.projects.includes(project.id));
  const sheets = useMemo(() => chartSheetsFromTabs(pages, tabs, tables, CHART_ROW_LIMIT), [pages, tabs, tables]);
  const canvas = useWorkspaceCanvas();
  const pullBaseRef = useRef(null);
  const pullArmedRef = useRef(false);
  useEffect(() => {
    if (!connectSurface || loadingSheets || pullArmedRef.current) return;
    pullBaseRef.current = new Set(sheets.map((sheet) => sheet.id));
  }, [connectSurface, loadingSheets, sheets]);
  useEffect(() => {
    if (canvas?.runFeed) pullArmedRef.current = true;
  }, [canvas?.runFeed]);
  // Sheets land on the dashboard one at a time. List them here as soon as each one exists,
  // instead of waiting for the pull to finish before leaving the source grid.
  useEffect(() => {
    if (!canvas?.runFeed || !pullArmedRef.current) return;
    setConnectSurface(null);
    setSourceView("dashboard");
  }, [canvas?.runFeed]);
  useEffect(() => {
    if (!pullArmedRef.current || canvas?.runFeed || loadingSheets) return;
    const base = pullBaseRef.current;
    if (!base) return;
    if (canvas?.chartLiveChoice?.pending) return;
    const added = sheets.filter((sheet) => !base.has(sheet.id) && (sheet.rows?.length || sheet.rowCount));
    if (!added.length) return;
    pullBaseRef.current = null;
    pullArmedRef.current = false;
    setConnectSurface(null);
    setSourceView("dashboard");
    const picked = added.map((sheet) => sheetSelection(sheet));
    const liveIds = new Set(canvas?.chartLiveChoice?.liveIds || []);
    const rank = (sheet) => {
      const type = chartDesignForSheet(findSheetBlock(pages, sheet.id) || sheet).type;
      if (["portfolio", "orderbook", "stats", "liveline"].includes(type)) return 0;
      if (type === "line" || type === "price") return 1;
      return 2;
    };
    const focus = added.find((sheet) => liveIds.has(sheet.id))
      || [...added].sort((a, b) => rank(a) - rank(b))[0];
    const block = findSheetBlock(pages, focus.id) || focus;
    const columns = focus.columns.map((_, index) => index);
    onChange({
      ...data,
      selected: sheetSelection(focus),
      picked,
      columns,
      rows: [],
    });
    const live = liveIds.has(focus.id);
    if (live || !designRef.current) {
      const fallback = chartDesignForSheet(block);
      onDesignChange?.(live
        ? { type: "liveline", style: "default", mapping: {}, options: {} }
        : fallback);
    }
  }, [canvas?.chartLiveChoice, canvas?.runFeed, data, loadingSheets, onChange, onDesignChange, pages, sheets]);
  const groups = useMemo(() => integrationGroups(), []);
  const groupItems = useCallback((id) => groups.find((group) => group.id === id)?.items || [], [groups]);
  const sourceMarks = useMemo(() => ({
    historical: groupItems("historical"),
    present: groupItems("present"),
    signal: SIGNAL_MARKS,
  }), [groupItems]);
  const blankBlock = blankSheetId ? findSheetBlock(pages, blankSheetId) : null;
  const blankSheet = blankSheetId ? sheets.find((sheet) => sheet.id === blankSheetId) : null;
  const openEmptyGrid = useCallback(() => {
    setSourceView("empty");
    const existing = blankSheetId && findSheetBlock(pages, blankSheetId);
    if (existing) return;
    const id = onAddBlankSheet?.() || "";
    if (id) setBlankSheetId(id);
  }, [blankSheetId, onAddBlankSheet, pages]);
  const chooseSource = useCallback((id) => {
    if (id === "empty") openEmptyGrid();
    else if (INTEGRATE_SOURCE_IDS.includes(id)) setConnectSurface(id);
    else setSourceView(id);
  }, [openEmptyGrid]);
  useEffect(() => {
    if (sourceView !== "empty" || !blankSheet) return;
    const selection = {
      kind: "sheet",
      id: blankSheet.id,
      ...(blankSheet.tabId ? { tabId: blankSheet.tabId } : {}),
    };
    if (!sameSelection(data.selected, selection)) onSelect(selection);
  }, [blankSheet, data.selected, onSelect, sourceView]);
  const holderSheets = useMemo(() => sheets.filter(isHolderSheet), [sheets]);
  const newsSheets = useMemo(() => sheets.filter(isNewsSheet), [sheets]);
  const signalSheets = useMemo(() => sheets.filter(isSignalSheet), [sheets]);
  const sourceLabel = SOURCE_OPTIONS.find((option) => option.id === sourceView)?.label || "This dashboard";
  const selectedData = useChartSheet(design ? data : null, pages, tables, projectId || "");
  const leftRef = useRef(null);
  const pullSheetCountRef = useRef(0);
  useEffect(() => {
    if (!canvas?.runFeed) {
      pullSheetCountRef.current = sheets.length;
      return;
    }
    if (sourceView !== "dashboard" || sheets.length <= pullSheetCountRef.current) {
      pullSheetCountRef.current = Math.max(pullSheetCountRef.current, sheets.length);
      return;
    }
    pullSheetCountRef.current = sheets.length;
    const newest = sheets[sheets.length - 1];
    if (!newest?.id) return;
    const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(newest.id) : newest.id.replace(/"/g, "");
    leftRef.current?.querySelector(`[data-chart-sheet="${escaped}"]`)?.scrollIntoView({ block: "nearest" });
  }, [canvas?.runFeed, sheets, sourceView]);
  const dataSectionRef = useRef(null);
  const mappingRef = useRef(null);
  const [catalogOpen, setCatalogOpen] = useState(!design);
  const [tipStep, setTipStep] = useState("data");
  const { dismissed: chartTipsDismissed, dismiss: dismissChartTips } = useFeatureTipDismissal(CHART_DATA_TIPS_ID);
  const hideChartTips = useCallback(() => {
    dismissChartTips();
    setTipStep("done");
  }, [dismissChartTips]);
  const dontShowAgain = (
    <button
      type="button"
      data-chart-tip-dismiss=""
      onClick={hideChartTips}
      className="whitespace-nowrap text-left text-[11px] leading-4 text-neutral-500 transition-colors hover:text-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0d99ff]/40 dark:text-neutral-400 dark:hover:text-neutral-100"
    >
      Don&apos;t show this message again
    </button>
  );
  const onCatalog = useCallback((open) => setCatalogOpen(open), []);
  const hasSelection = !!data.selected;
  const mappingComplete = data.columns.length > 0 || data.rows.length > 0 || Object.keys(design?.mapping || {}).length > 0;
  const tipsAllowed = chartTipsDismissed === false;
  const showDataTip = tipsAllowed && focused && !!design && !catalogOpen && !hasSelection && tipStep === "data";
  const showSourceTip = tipsAllowed && focused && !!design && !catalogOpen && !hasSelection && tipStep === "sources";
  const showMappingTip = tipsAllowed && focused && !!design && !catalogOpen && hasSelection && data.selected?.kind === "sheet" && !mappingComplete && tipStep !== "done";
  const tipOpen = showDataTip || showSourceTip || showMappingTip;
  const tipOpenRef = useRef(tipOpen);
  const tipStepRef = useRef(tipStep);
  tipOpenRef.current = tipOpen;
  tipStepRef.current = tipStep;
  useEffect(() => {
    if (!hasSelection && tipStep === "mapping") setTipStep("sources");
    if (hasSelection && tipStep !== "done" && tipStep !== "mapping") setTipStep("mapping");
    if (mappingComplete && tipStep === "mapping") setTipStep("done");
  }, [hasSelection, mappingComplete, tipStep]);

  if (!focused || typeof document === "undefined") return null;

  const stop = (event) => {
    // Glide listens for mousedown on window. Stopping that event here blocks row and column picks.
    if (event.target instanceof Element && event.target.closest("[data-chart-source-grid]")) return;
    event.stopPropagation();
  };

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Create chart"
      tabIndex={-1}
      data-chart-creation=""
      className="fixed inset-0 z-[650] overflow-y-auto p-3 outline-none sm:p-4"
      onPointerDown={stop}
      onMouseDown={stop}
      onClick={stop}
      onDoubleClick={stop}
    >
      <div ref={backdropRef} className="fixed inset-0 bg-black/70" onClick={close} aria-hidden="true" />
      <ChartIntegrationConnectDialog
        open={!!connectSurface}
        choice={connectSurface}
        surface={connectSurface}
        onOpenChange={(open) => { if (!open) setConnectSurface(null); }}
      />
      <div className="relative mx-auto grid w-full max-w-[96rem] grid-cols-1 gap-3 lg:h-[calc(100dvh-2rem)] lg:grid-cols-[clamp(260px,22%,340px)_minmax(0,1fr)_clamp(260px,22%,340px)]">
        <aside
          ref={leftRef}
          aria-label="Data sources"
          data-chart-panel="left"
          className={cn(PANEL, SIDE, "order-2 flex flex-col p-4 lg:order-none", showSourceTip && "ring-2 ring-[#f6339a]")}
        >
          <div className={cn("flex w-full items-center", sourceView === "grid" ? "" : "gap-3")}>
            <button
              type="button"
              onClick={close}
              className={cn(
                "hidden h-8 w-fit shrink-0 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] lg:inline-flex dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8] dark:hover:bg-[#2a2520]",
                FOCUS,
              )}
            >
              Back
            </button>
            {sourceView === "grid" ? null : <SourceIconBar value={sourceView} onChange={chooseSource} />}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain lg:mt-4" data-visual-scroll="">
            <h2 className="mb-3 text-[14px] font-medium tracking-[-0.01em]">Select data for this chart</h2>
            {sourceView === "grid" ? (
              <div className="flex flex-col gap-4" data-chart-source-options="">
                {[
                  { id: "primary", label: "", ids: PRIMARY_SOURCE_IDS },
                  { id: "integrate", label: "Integrate new data", ids: INTEGRATE_SOURCE_IDS },
                ].map((group) => (
                  <section key={group.id} aria-label={group.label || "Chart data"} data-chart-source-group={group.id}>
                    {group.label ? <h3 className={cn(HEADING, "mb-2")}>{group.label}</h3> : null}
                    <div className="grid grid-cols-2 gap-2">
                      {group.ids.map((id) => {
                        const option = SOURCE_OPTIONS.find((item) => item.id === id);
                        const Icon = option.icon;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            data-chart-source={option.id}
                            onClick={() => chooseSource(option.id)}
                            className={cn(
                              "flex min-h-[118px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#e4ddd4] bg-[#f7f4ef] px-2 py-3 text-center hover:border-[#0d99ff] hover:bg-[#efe8df] dark:border-[#2c2824] dark:bg-[#161310] dark:hover:bg-[#221e1a]",
                              FOCUS,
                            )}
                          >
                            <Icon className="size-6 text-[#1c1916] dark:text-[#f4efe8]" aria-hidden />
                            <span className="text-[11px] font-medium leading-4">{option.label}</span>
                            <VenueMarks items={sourceMarks[option.id]} source={option.id} />
                            {option.description ? (
                              <span className={cn(MUTED, "px-0.5 text-[10px] leading-3")}>{option.description}</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div>
                {sourceView === "dashboard" ? (
                  <section aria-label="This dashboard" data-chart-section="current">
                    <h3 className={cn(HEADING, "mb-1")}>This dashboard</h3>
                    {sheets.length ? (
                      <SheetList
                        sheets={sheets}
                        data={data}
                        onSelect={onSelect}
                        onData={onSheetData}
                        onRenameColumn={onRenameSheetColumn}
                        showTabs={tabs.length > 1}
                      />
                    ) : !loadingSheets ? (
                      <p className={cn(MUTED, "py-2")}>You have no data in the current dashboard yet.</p>
                    ) : null}
                    {loadingSheets ? <p className={cn(MUTED, "py-2")}>Loading data sheets…</p> : null}
                  </section>
                ) : null}

                {sourceView === "projects" ? (
                  <section aria-label="Other projects" data-chart-section="projects">
                    <h3 className={cn(HEADING, "mb-2")}>Other projects</h3>
                    <div ref={dropdownRef} className="relative">
                      <button
                        ref={dropdownButtonRef}
                        type="button"
                        aria-label="Other projects"
                        aria-expanded={dropdownOpen}
                        aria-controls="chart-other-projects"
                        onClick={() => setDropdownOpen((open) => !open)}
                        className={cn(
                          "flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-[#D6DEE7] bg-white px-2.5 text-left text-[12px] hover:bg-[#f7f4ef] dark:border-[#2B3746] dark:bg-[#161310] dark:hover:bg-[#221e1a]",
                          FOCUS,
                        )}
                      >
                        <span className="truncate">
                          {projects.loading
                            ? "Loading projects…"
                            : data.projects.length
                              ? "Add another project"
                              : "Choose a project"}
                        </span>
                        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", dropdownOpen && "rotate-180")} aria-hidden />
                      </button>
                      {dropdownOpen ? (
                        <div
                          id="chart-other-projects"
                          className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-[#e4ddd4] bg-white p-1 shadow-lg dark:border-[#2c2824] dark:bg-[#161310]"
                        >
                          {projects.loading ? <p className={cn(MUTED, "p-2")}>Loading projects…</p> : null}
                          {projects.error ? <div className="px-2"><ErrorLine message={projects.error} onRetry={projects.retry} /></div> : null}
                          {!projects.loading && !projects.error && !availableProjects.length ? (
                            <p className={cn(MUTED, "p-2")}>
                              {otherProjects.length ? "All other projects are connected." : "No other projects."}
                            </p>
                          ) : null}
                          {availableProjects.map((project) => (
                            <button
                              key={project.id}
                              type="button"
                              data-chart-project-option={project.id}
                              onClick={() => {
                                onChange({ ...data, projects: [...data.projects, project.id] });
                                setDropdownOpen(false);
                                dropdownButtonRef.current?.focus();
                              }}
                              className={cn(
                                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] hover:bg-[#f7f4ef] dark:hover:bg-[#221e1a]",
                                FOCUS,
                              )}
                            >
                              <FolderOpen className="size-3.5 shrink-0 text-[#526174] dark:text-[#A7B4C4]" aria-hidden />
                              <span className="truncate">{project.name}</span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    {projects.error && !dropdownOpen ? <ErrorLine message={projects.error} onRetry={projects.retry} /> : null}
                    {data.projects
                      .filter((id) => String(id) !== String(projectId || ""))
                      .map((id) => (
                        <ConnectedProject
                          key={id}
                          id={id}
                          name={otherProjects.find((project) => project.id === id)?.name}
                          data={data}
                          onSelect={onSelect}
                          onData={onSheetData}
                          onRemove={() => {
                            const removedSelection = data.selected?.projectId === id;
                            if (removedSelection) resetMapping();
                            onChange({
                              ...data,
                              projects: data.projects.filter((item) => item !== id),
                              picked: (data.picked || []).filter((item) => item.projectId !== id),
                              ...(removedSelection ? { selected: null, columns: [], rows: [] } : {}),
                            });
                          }}
                        />
                      ))}
                  </section>
                ) : null}

                {sourceView === "historical" || sourceView === "present" || sourceView === "news" ? (
                  <section aria-label={sourceLabel} data-chart-section="integrations">
                    <h3 className={cn(HEADING, "mb-1")}>{sourceLabel}</h3>
                    <div data-chart-integration-group={sourceView}>
                      <IntegrationList items={groupItems(sourceView)} data={data} onSelect={onSelect} />
                    </div>
                    {sourceView === "news" && newsSheets.length ? (
                      <div className="mt-3">
                        <h4 className="mb-1 text-[11px] font-medium text-[#526174] dark:text-[#A7B4C4]">On this dashboard</h4>
                        <SheetList
                          sheets={newsSheets}
                          data={data}
                          onSelect={onSelect}
                          onData={onSheetData}
                          onRenameColumn={onRenameSheetColumn}
                          showTabs={tabs.length > 1}
                        />
                      </div>
                    ) : null}
                    {sourceView === "news" && !groupItems("news").length && !newsSheets.length ? (
                      <p className={cn(MUTED, "py-2")}>No news sources available.</p>
                    ) : null}
                  </section>
                ) : null}

                {sourceView === "holders" ? (
                  <section aria-label="Holders" data-chart-section="holders">
                    <h3 className={cn(HEADING, "mb-1")}>Holders</h3>
                    {holderSheets.length ? (
                      <SheetList
                        sheets={holderSheets}
                        data={data}
                        onSelect={onSelect}
                        onData={onSheetData}
                        onRenameColumn={onRenameSheetColumn}
                        showTabs={tabs.length > 1}
                      />
                    ) : !loadingSheets ? (
                      <p className={cn(MUTED, "py-2")}>No holder sheets on this dashboard yet.</p>
                    ) : null}
                  </section>
                ) : null}

                {sourceView === "signal" ? (
                  <section aria-label="Signal" data-chart-section="signal">
                    <h3 className={cn(HEADING, "mb-1")}>Signal</h3>
                    {signalSheets.length ? (
                      <SheetList
                        sheets={signalSheets}
                        data={data}
                        onSelect={onSelect}
                        onData={onSheetData}
                        onRenameColumn={onRenameSheetColumn}
                        showTabs={tabs.length > 1}
                      />
                    ) : !loadingSheets ? (
                      <p className={cn(MUTED, "py-2")}>No signal sheets on this dashboard yet.</p>
                    ) : null}
                  </section>
                ) : null}

                {sourceView === "empty" ? (
                  <section aria-label="Empty grid" data-chart-section="empty">
                    <h3 className={cn(HEADING, "mb-1")}>Empty grid</h3>
                    <p className={cn(MUTED, "mb-2")}>Type values into the blank sheet. Click a column header or a row number to use it in the chart. Double-click a column header to rename it.</p>
                    {blankBlock ? (
                      <>
                        <ChartBlankGrid
                          block={blankBlock}
                          columns={data.columns}
                          rows={data.rows}
                          onCells={(cells, rowCount) => onUpdateBlankSheet?.(blankSheetId, cells, rowCount)}
                          onToggleColumn={(index) => onSheetData({ ...data, columns: toggle(data.columns, index) })}
                          onToggleRow={(index) => onSheetData({ ...data, rows: toggle(data.rows, index) })}
                          onRenameColumn={onRenameSheetColumn ? (index, title) => onRenameSheetColumn(blankSheetId, index, title) : undefined}
                        />
                      </>
                    ) : (
                      <p className={cn(MUTED, "py-2")}>{onAddBlankSheet ? "Adding a blank sheet…" : "Could not add a blank sheet."}</p>
                    )}
                  </section>
                ) : null}
              </div>
            )}
          </div>
        </aside>

        <main
          aria-label="Chart"
          data-chart-panel="center"
          className={cn(PANEL, "order-1 flex h-[60dvh] flex-col bg-[#f7f4ef] p-4 text-[#1c1916] dark:bg-[#161310] dark:text-[#f4efe8] sm:p-5 lg:order-none lg:h-auto")}
        >
          <div className="mb-3 flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={close}
              className={cn(
                "inline-flex h-8 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] lg:hidden dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8]",
                FOCUS,
              )}
            >
              Back
            </button>
            <h2 className="truncate text-[14px] font-medium">{chart.title || "Chart"}</h2>
          </div>
          <div
            ref={centerRef}
            data-chart-focus=""
            className="min-h-0 flex-1 rounded-xl bg-[#f7f4ef] dark:bg-[#161310]"
            style={{ transformOrigin: "0 0" }}
          >
            {design ? (
              <ChartDesignRenderer
                design={design}
                selection={data}
                {...selectedData}
                onDesignChange={onDesignChange}
                replayKey={exportReplay}
                motionDuration={motionDuration}
              />
            ) : <EmptyChartAxes large />}
          </div>
        </main>

        <aside aria-label="Chart design" data-chart-panel="right" className={cn(PANEL, SIDE, "order-3 flex h-[70dvh] flex-col p-4 lg:order-none lg:h-auto")}>
          <div className="min-h-0 flex-1">
            <ChartDesignPanel
              design={design}
              onChange={(next) => onDesignChange?.(next)}
              sheet={selectedData.sheet}
              selection={data}
              sheets={selectedData.sourceSheets}
              loadingData={selectedData.loadingData}
              tip={showDataTip ? "data" : showMappingTip ? "mapping" : ""}
              dataSectionRef={dataSectionRef}
              mappingRef={mappingRef}
              onCatalog={onCatalog}
              onClose={close}
            />
          </div>
          <div className="mt-3 flex shrink-0 items-center justify-end gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-chart-export=""
                  disabled={exporting}
                  aria-label="Export"
                  title="Export"
                  aria-busy={exporting || undefined}
                  className={cn(
                    "inline-flex size-8 items-center justify-center rounded-md border border-[#ddd4c8] bg-white text-[#1c1916] hover:bg-[#f7f4ef] disabled:opacity-50 dark:border-[#3a342e] dark:bg-[#161310] dark:text-[#f4efe8] dark:hover:bg-[#221e1a]",
                    FOCUS,
                  )}
                >
                  <Download className="size-3.5" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="top" className="z-[760] min-w-[8rem] dark:border-[#2c2824] dark:bg-[#161310]">
                {CHART_EXPORT_FORMATS.map((format) => (
                  <DropdownMenuItem
                    key={format.id}
                    data-chart-export-format={format.id}
                    disabled={exporting}
                    onSelect={() => {
                      void runExport(format.id);
                    }}
                    className="text-[12px] dark:focus:bg-[#221e1a]"
                  >
                    {format.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              type="button"
              data-chart-add-dashboard=""
              onClick={close}
              className={cn(
                "inline-flex h-8 items-center rounded-md bg-[#0d99ff] px-3 text-[13px] font-medium text-white hover:bg-[#0b87e0]",
                FOCUS,
              )}
            >
              Add to Dashboard
            </button>
          </div>
        </aside>
      </div>
      {showDataTip ? (
        <FeatureTip
          anchorRef={dataSectionRef}
          side="left"
          align="start"
          open
          persist={false}
          updatePositionStrategy="always"
          contentClassName="z-[720]"
          className="w-[320px]"
          title="Add data to this chart"
          description="Select data from this dashboard, another project, or a new integration to add real data to this chart."
          footerStart={dontShowAgain}
          action={{ label: "OK", onClick: () => setTipStep("sources") }}
          closeOnAction
          onDismiss={() => setTipStep("sources")}
        />
      ) : null}
      {showSourceTip ? (
        <FeatureTip
          anchorRef={leftRef}
          side="right"
          align="start"
          open
          persist={false}
          updatePositionStrategy="always"
          contentClassName="z-[720]"
          className="w-[320px]"
          title="Choose the data"
          description="Pick a data sheet on this dashboard, add another project, or select a new integration. Then select the columns or rows this chart should use."
          footerStart={dontShowAgain}
          action={{ label: "OK", onClick: () => setTipStep("sources-done") }}
          closeOnAction
          onDismiss={() => setTipStep("sources-done")}
        />
      ) : null}
      {showMappingTip ? (
        <FeatureTip
          anchorRef={mappingRef}
          side="left"
          align="start"
          open
          persist={false}
          updatePositionStrategy="always"
          contentClassName="z-[720]"
          className="w-[320px]"
          title="Map the selected data"
          description="Select the column or row to use. Only the columns and rows you chose on the left are listed here."
          footerStart={dontShowAgain}
          action={{ label: "OK", onClick: () => setTipStep("done") }}
          closeOnAction
          onDismiss={() => setTipStep("done")}
        />
      ) : null}
    </div>,
    document.body,
  );
}
