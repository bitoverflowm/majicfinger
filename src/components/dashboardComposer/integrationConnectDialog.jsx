"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Check, ChevronDown, Database, Newspaper, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  shouldIgnoreDialogEscapeDismiss,
  shouldIgnoreDialogOutsideDismiss,
} from "@/lib/dialogOutsideDismiss";
import { Skeleton } from "@/components/ui/skeleton";
import {
  KALSHI_HISTORICAL_DEEP_CAPTION,
  kalshiHistoricalV2Caption,
  kalshiLiveCaption,
  useKalshiHistoricalCutoffDisplay,
} from "@/hooks/useKalshiHistoricalCutoffDisplay";
import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state";
import { IntegrationSamplePreview } from "@/components/dashboardComposer/integrationPreviewView";
import {
  isLivePreviewId,
  prefetchIntegrationPreviews,
} from "@/components/dashboardComposer/integrationPreviewSample";
import { HistoricalNewsPreview } from "@/components/dashboardComposer/historicalNewsPreview";
import { NewsLivePreview } from "@/components/dashboardComposer/newsLivePreview";
import { LandingDemoMembersOnlyPortal } from "@/components/dashboardComposer/landingDemoMembersOnly";
import { RecipePreviewPanel, RecipesSidebar } from "@/components/dashboardComposer/recipes/recipesSidebar";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { openTerminalTab } from "@/components/terminals/openTerminalTab";
import { requestTerminalPlacement } from "@/components/terminals/terminalPlacement";
import { useMyStateV2 } from "@/context/stateContextV2";
import { useUser } from "@/lib/hooks";
import { buildIntegrationPickerRows } from "@/lib/connectIntegrationPickerRows";
import {
  hasLandingDemoRecipeRequest,
  requestLandingDemoRecipe,
  subscribeLandingDemoRecipe,
  takeLandingDemoRecipeRequest,
} from "@/lib/landingDemoSession";
import { retryImport } from "@/lib/retryImport";
import { cn } from "@/lib/utils";
import {
  KalshiVsPolymarketFastTrackDialog,
} from "@/components/dashboardComposer/kalshiVsPolymarketFastTrack";
import {
  consumeShellCuratedConnectBoot,
  peekShellCuratedConnectBoot,
} from "@/lib/projectsShellLaunch";
import {
  armRelatedConnectSeed,
  clearRelatedConnectSeed,
  peekRelatedConnectSeed,
} from "@/lib/relatedMarkets/pendingRelatedConnectSeed";

const loadBuildWorkspace = () => import("@/components/dashboardComposer/integrationBuildWorkspace");

// The build workspace is the largest module behind the picker; the homepage demo opens on the picker.
const IntegrationBuildWorkspace = dynamic(
  () =>
    retryImport(() => import("@/components/dashboardComposer/integrationBuildWorkspace")).then(
      (m) => m.IntegrationBuildWorkspace,
    ),
  {
    loading: () => (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <SpectrumLoadingState label="Loading" />
      </div>
    ),
  },
);

const loadTradeHistoryRecipe = () => import("@/components/dashboardComposer/recipes/kalshiTradeHistoryRecipe");

const KalshiTradeHistoryRecipe = dynamic(
  () =>
    retryImport(() => import("@/components/dashboardComposer/recipes/kalshiTradeHistoryRecipe")).then(
      (m) => m.KalshiTradeHistoryRecipe,
    ),
  {
    loading: () => (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <SpectrumLoadingState label="Loading" />
      </div>
    ),
  },
);

const loadPolymarketTradeHistoryRecipe = () =>
  import("@/components/dashboardComposer/recipes/polymarketTradeHistoryRecipe");

const PolymarketTradeHistoryRecipe = dynamic(
  () => retryImport(loadPolymarketTradeHistoryRecipe).then((m) => m.PolymarketTradeHistoryRecipe),
  {
    loading: () => (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <SpectrumLoadingState label="Loading" />
      </div>
    ),
  },
);

const loadPolymarketHolderAnalysisRecipe = () =>
  import("@/components/dashboardComposer/recipes/polymarketHolderAnalysisRecipe");

const PolymarketHolderAnalysisRecipe = dynamic(
  () => retryImport(loadPolymarketHolderAnalysisRecipe).then((m) => m.PolymarketHolderAnalysisRecipe),
  {
    loading: () => (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <SpectrumLoadingState label="Loading" />
      </div>
    ),
  },
);

const RECIPE_VIEWS = {
  kalshiTradeHistory: KalshiTradeHistoryRecipe,
  polymarketTradeHistory: PolymarketTradeHistoryRecipe,
  polymarketHolderAnalysis: PolymarketHolderAnalysisRecipe,
};

const loadHistoricalNewsBuild = () => import("@/components/dashboardComposer/historicalNewsBuild");

const HistoricalNewsBuild = dynamic(
  () => retryImport(loadHistoricalNewsBuild).then((m) => m.HistoricalNewsBuild),
  {
    loading: () => (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <SpectrumLoadingState label="Loading" />
      </div>
    ),
  },
);

const loadNewsLiveBuild = () => import("@/components/dashboardComposer/newsLiveBuild");

const NewsLiveBuild = dynamic(
  () => retryImport(loadNewsLiveBuild).then((m) => m.NewsLiveBuild),
  {
    loading: () => (
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <SpectrumLoadingState label="Loading" />
      </div>
    ),
  },
);

/** Homepage Historical tab: only these recipes in the sidebar. */
const HISTORICAL_RECIPE_IDS = ["kalshiTradeHistory", "polymarketTradeHistory"];

/** Homepage Present tab: Polymarket Holder Analysis recipe only (no Holder Terminal shell). */
const PRESENT_RECIPE_IDS = ["polymarketHolderAnalysis"];

/** Synthetic picker row — Historical surface only (not on Present or the real dashboard). */
const HISTORICAL_NEWS_ROW = {
  id: "historicalNews",
  name: "Historical News",
  description:
    "News headlines since 2019 — add keywords, pick a date range, and land matching articles in a sheet.",
  listCaption: "Every headline from 2019 - now from major news outlets",
  listCaptionKey: null,
  logoPath: null,
  available: true,
  badge: null,
  selected: false,
};

/** Synthetic picker row — Present surface only. */
const NEWS_LIVE_ROW = {
  id: "newsLive",
  name: "News Live",
  description:
    "Real-time news headlines — add keyword filters, preview the live feed, and land matching articles in a sheet.",
  listCaption: "Live headlines with keyword filters",
  listCaptionKey: null,
  logoPath: null,
  available: true,
  badge: null,
  selected: false,
};

const HISTORICAL_PICKER_IDS = ["kalshiHistorical", "kalshiHistoricalV2", "polymarketHistorical", "historicalNews"];
const PRESENT_PICKER_IDS = ["kalshiLive", "polymarket", "chainlink", "binance", "newsLive"];
const NEWS_PICKER_IDS = ["historicalNews", "newsLive"];
const SIGNAL_PICKER_IDS = ["twitter", "wallStreetBets", "productHunt", "shortSqueeze", "hackerNews"];
const HOLDER_RECIPE_IDS = ["polymarketHolderAnalysis"];
const CHART_SURFACES = new Set(["historical", "present", "news", "holders", "signal"]);

function whenIdle(work) {
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(work, { timeout: 2000 });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(work, 300);
  return () => window.clearTimeout(timer);
}

const IntegrationConnectContext = createContext(null);
const ChartConnectContext = createContext(null);

const CHART_CONNECT_CSS = `
[data-chart-connect] {
  --background: #161310;
  --foreground: #f4efe8;
  --card: #161310;
  --card-foreground: #f4efe8;
  --popover: #161310;
  --popover-foreground: #f4efe8;
  --primary: #0d99ff;
  --primary-foreground: #ffffff;
  --secondary: #221e1a;
  --secondary-foreground: #f4efe8;
  --muted: #221e1a;
  --muted-foreground: #a7b4c4;
  --accent: #221e1a;
  --accent-foreground: #f4efe8;
  --border: #2c2824;
  --input: #2c2824;
  --ring: #0d99ff;
  background: #161310;
  color: #f4efe8;
  border-color: #2c2824;
  color-scheme: dark;
}
[data-chart-connect] :focus-visible {
  outline: 2px solid #0d99ff;
  outline-offset: -2px;
}
[data-chart-connect] > button.absolute {
  color: #f4efe8;
}
[data-chart-connect] aside button:hover,
[data-chart-connect] aside button:focus-visible,
[data-chart-connect] aside button[aria-current="true"] {
  background: #221e1a;
}
[data-chart-connect] [class*="bg-[#e6edf3]"],
[data-chart-connect] [class*="bg-[#1c232b]"] {
  background-color: #0B0A09 !important;
}
`;

export function useIntegrationConnect() {
  return useContext(IntegrationConnectContext);
}

export function useChartConnect() {
  return useContext(ChartConnectContext);
}

/** Close the chart pull dialog when a chart pull starts; otherwise close the sheet connect flow. */
export function closeConnectPull(chartConnect, connect) {
  if (chartConnect?.close) chartConnect.close();
  else connect?.close?.();
}

const PRIMARY_ORDER = [
  "kalshiHistorical",
  "kalshiHistoricalV2",
  "kalshiLive",
  "polymarketHistorical",
  "polymarket",
  "chainlink",
];

const BETA_ORDER = ["binance"];

const LANDING_DEMO_LOCKED_INTEGRATIONS = ["kalshiHistoricalV2"];

const LOGO_BG = {
  kalshiHistorical: "bg-[#28CC95]",
  kalshiHistoricalV2: "bg-[#28CC95]",
  kalshiLive: "bg-[#28CC95]",
  polymarket: "bg-[#2E5CFF]",
  polymarketHistorical: "bg-[#2E5CFF]",
  historicalNews: "bg-[#0f172a]",
  newsLive: "bg-[#0f172a]",
  chainlink: "bg-[#375BD2]",
  binance: "bg-black",
};

const LOGO_MARK = {
  kalshiHistorical: "KH",
  kalshiHistoricalV2: "KH",
  kalshiLive: "K",
  polymarket: "P",
  polymarketHistorical: "PH",
  historicalNews: "N",
  newsLive: "N",
  chainlink: "CL",
  binance: "B",
  coinGecko: "CG",
  geckoDex: "GT",
  twitter: "X",
  wallStreetBets: "WSB",
  productHunt: "Pr",
  shortSqueeze: "SS",
  secEdgar: "SEC",
  censusGov: "US",
  crunchbase: "CB",
  hackerNews: "HN",
  usTreasuries: "UT",
};

function logoMark(row) {
  if (LOGO_MARK[row?.id]) return LOGO_MARK[row.id];
  const words = String(row?.name || "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length > 1) return words.map((word) => word[0]).join("").slice(0, 3).toUpperCase();
  return (words[0] || "?").slice(0, 1).toUpperCase();
}

function rowsInOrder(rows, ids) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

function Logo({ row }) {
  const brandBg = LOGO_BG[row.id];
  const mark = logoMark(row);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef(null);
  useEffect(() => {
    const node = imgRef.current;
    if (node?.complete && node.naturalWidth > 0) setLoaded(true);
  }, [row.logoPath]);
  const markClass = brandBg
    ? "text-[11px] font-semibold tracking-tight text-white"
    : "text-[13px] font-semibold text-foreground";

  if (row.id === "historicalNews" || row.id === "newsLive") {
    return (
      <span
        className={cn(
          "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg",
          brandBg || "border border-border/70 bg-background",
        )}
      >
        <Newspaper className="size-4 text-white" aria-hidden />
      </span>
    );
  }

  if (!row.logoPath) {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted text-[13px] font-semibold text-foreground">
        {mark}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "relative flex size-9 shrink-0 overflow-hidden rounded-lg",
        brandBg || "border border-border/70 bg-background",
      )}
    >
      <span className={cn("absolute inset-0 flex items-center justify-center", markClass, loaded && "opacity-0")} aria-hidden>
        {mark}
      </span>
      <img
        src={row.logoPath}
        alt=""
        width={36}
        height={36}
        decoding="async"
        ref={imgRef}
        onLoad={() => setLoaded(true)}
        className={cn("size-full object-contain p-1", loaded ? "opacity-100" : "opacity-0")}
      />
    </span>
  );
}

function PreviewTable({ item }) {
  return (
    <article className="overflow-hidden rounded-xl border border-border/70 bg-background shadow-sm">
      <header className="border-b border-border/50 px-3 py-2.5">
        <p className="text-[13px] font-semibold text-foreground">{item.title}</p>
        <p className="text-[11px] text-muted-foreground">{item.caption}</p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border/50 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {item.columns.map((column) => (
                <th key={column} className="px-3 py-2 font-semibold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {item.rows.map((cells) => (
              <tr key={cells.join("|")} className="border-b border-border/40 last:border-0">
                {cells.map((cell, cellIndex) => (
                  <td
                    key={`${cell}-${cellIndex}`}
                    className={cn(
                      "px-3 py-2.5 text-[12px]",
                      cellIndex === 0 ? "font-medium text-foreground" : "font-mono text-muted-foreground",
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function previewFrames(row) {
  return [
    {
      title: row?.name || "Sheet",
      caption: "A typical sheet from this source",
      columns: ["Field", "Value"],
      rows: [["—", "—"]],
    },
  ];
}

function PreviewBody({ row, description }) {
  const frames = previewFrames(row);
  return (
    <>
      {description ? (
        <p className="mt-3 text-[13px] leading-relaxed text-foreground/90">{description}</p>
      ) : null}
      {row?.id === "historicalNews" ? (
        <HistoricalNewsPreview />
      ) : row?.id === "newsLive" ? (
        <NewsLivePreview />
      ) : isLivePreviewId(row?.id) ? (
        <IntegrationSamplePreview integrationId={row.id} />
      ) : (
        <div className="mt-5 space-y-3">
          {frames.map((item) => (
            <PreviewTable key={item.title} item={item} />
          ))}
        </div>
      )}
    </>
  );
}

function PreviewPane({ row, description }) {
  const chart = useContext(ChartConnectContext);
  const signature = `${row?.id || ""}\0${description || ""}`;
  const latestRef = useRef({ signature, row, description });
  const paneRef = useRef(null);
  const [leaving, setLeaving] = useState(null);

  useEffect(() => {
    if (latestRef.current.signature === signature) return undefined;
    const previous = latestRef.current;
    latestRef.current = { signature, row, description };
    if (paneRef.current) paneRef.current.scrollTop = 0;
    setLeaving(previous);
    const timer = window.setTimeout(() => setLeaving(null), 520);
    return () => window.clearTimeout(timer);
  }, [signature, row, description]);

  return (
    <div
      ref={paneRef}
      className={cn(
        "flex min-h-0 flex-1 flex-col justify-start overflow-y-auto px-6 pb-6 pt-12",
        chart ? "bg-[#0B0A09]" : "bg-[#e6edf3] dark:bg-[#1c232b]",
      )}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
        <Database className="size-4 text-muted-foreground" aria-hidden />
        What this looks like in Lychee
      </div>
      <div className="relative">
        {leaving ? (
          <div
            key={leaving.signature}
            className="pointer-events-none absolute inset-x-0 top-0 animate-out fade-out duration-500 ease-out fill-mode-forwards motion-reduce:animate-none"
            aria-hidden
          >
            <PreviewBody row={leaving.row} description={leaving.description} />
          </div>
        ) : null}
        <div
          key={signature}
          className="animate-in fade-in duration-500 ease-out motion-reduce:animate-none"
        >
          <PreviewBody row={row} description={description} />
        </div>
      </div>
    </div>
  );
}

const REALTIME_IDS = new Set(["kalshiLive", "polymarket", "chainlink", "binance", "newsLive"]);

function RealTimeTag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
      <span className="relative flex size-1.5" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75" />
        <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
      </span>
      Real-Time
    </span>
  );
}

function ProTag() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
      Pro
    </span>
  );
}

function cutoffCaption(row, cutoffLabel) {
  if (row.listCaptionKey === "kalshiHistoricalCutoff") return kalshiHistoricalV2Caption(cutoffLabel);
  if (row.listCaptionKey === "kalshiLiveCutoff") return kalshiLiveCaption(cutoffLabel);
  return null;
}

/** First sentence, or the clause before an em dash. Used when a row has no short caption. */
function succinctDescription(text) {
  const value = String(text || "").trim();
  if (!value) return "";
  const clause = value.split(/\s[—–]\s/)[0].trim();
  const sentence = value.split(/(?<=[.!?])\s/)[0].trim();
  const pick = clause.length < value.length && clause.length <= 88 ? clause : sentence;
  return pick.length > 96 ? `${pick.slice(0, 93).trim()}…` : pick;
}

function pillCaption(row, cutoffLabel) {
  const live = cutoffCaption(row, cutoffLabel);
  if (live) return live;
  if (row.listCaption) return row.listCaption;
  if (row.id === "kalshiHistorical") return KALSHI_HISTORICAL_DEEP_CAPTION;
  return succinctDescription(row.description);
}

function IntegrationOption({
  row,
  active,
  hovered,
  onSelect,
  onHover,
  cutoffLabel,
  cutoffLoading,
  nested = false,
  locked = false,
}) {
  const chart = useContext(ChartConnectContext);
  const liveCaption = cutoffCaption(row, cutoffLabel);
  const caption = pillCaption(row, cutoffLabel);
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      aria-disabled={locked || undefined}
      onClick={() => onSelect(row.id)}
      onMouseEnter={() => onHover?.(row.id)}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors duration-200",
        nested && "ml-4 w-[calc(100%-1rem)]",
        locked && "opacity-80",
        chart && "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0d99ff]",
        active
          ? chart
            ? "border-[#0d99ff] bg-[#0d99ff]/15"
            : "border-[#2f6fed] bg-[#e7f0ff] dark:border-blue-400 dark:bg-blue-500/15"
          : hovered
            ? chart
              ? "border-[#0d99ff]/60 bg-[#221e1a]"
              : "border-foreground/20 bg-muted"
            : chart
              ? "border-[#2c2824] bg-[#161310]"
              : "border-border/70 bg-background",
      )}
    >
      <Logo row={row} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-foreground">{row.name}</span>
          {REALTIME_IDS.has(row.id) ? <RealTimeTag /> : null}
          {locked ? <ProTag /> : null}
        </span>
        {liveCaption && cutoffLoading ? (
          <Skeleton className="mt-1.5 h-3.5 w-56 bg-muted-foreground/20" />
        ) : (
          <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-muted-foreground">
            {caption}
          </span>
        )}
      </span>
      {active && !locked ? (
        <Check className={cn("ml-1 size-4 shrink-0 self-center", chart ? "text-[#0d99ff]" : "text-[#2f6fed] dark:text-blue-400")} aria-hidden />
      ) : null}
    </button>
  );
}

/** Historical tab: parent “Kalshi Historical” expands into v1 + v2. */
function KalshiHistoricalBranch({
  v1,
  v2,
  expanded,
  selectedId,
  hoveredId,
  onToggle,
  onSelect,
  onHover,
  cutoffLabel,
  cutoffLoading,
  lockedIds,
}) {
  const chart = useContext(ChartConnectContext);
  const childActive = selectedId === v1?.id || selectedId === v2?.id;
  const parentHovered = hoveredId === "kalshiHistoricalGroup" && !childActive;
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        onMouseEnter={() => onHover?.("kalshiHistoricalGroup")}
        className={cn(
          "flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors duration-200",
          childActive || expanded
            ? chart
              ? "border-[#0d99ff]/70 bg-[#0d99ff]/15"
              : "border-[#2f6fed]/70 bg-[#e7f0ff]/70 dark:border-blue-400/70 dark:bg-blue-500/10"
            : parentHovered
              ? chart
                ? "border-[#0d99ff]/60 bg-[#221e1a]"
                : "border-foreground/20 bg-muted"
              : chart
                ? "border-[#2c2824] bg-[#161310]"
                : "border-border/70 bg-background",
        )}
      >
        <Logo row={v1 || { id: "kalshiHistorical", name: "Kalshi Historical" }} />
        <span className="min-w-0 flex-1">
          <span className="text-[13px] font-semibold text-foreground">Kalshi Historical</span>
          <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-muted-foreground">
            Choose Kalshi Historical or Kalshi Historical v2
          </span>
        </span>
        <ChevronDown
          className={cn(
            "ml-1 size-4 shrink-0 self-center text-muted-foreground transition-transform duration-200",
            expanded && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {expanded ? (
        <div className="space-y-2" role="listbox" aria-label="Kalshi Historical versions">
          {v1 ? (
            <IntegrationOption
              row={{ ...v1, name: "Kalshi Historical" }}
              active={selectedId === v1.id}
              hovered={hoveredId === v1.id && selectedId !== v1.id}
              onSelect={onSelect}
              onHover={onHover}
              cutoffLabel={cutoffLabel}
              cutoffLoading={cutoffLoading}
              locked={lockedIds?.includes(v1.id)}
              nested
            />
          ) : null}
          {v2 ? (
            <IntegrationOption
              row={v2}
              active={selectedId === v2.id}
              hovered={hoveredId === v2.id && selectedId !== v2.id}
              onSelect={onSelect}
              onHover={onHover}
              cutoffLabel={cutoffLabel}
              cutoffLoading={cutoffLoading}
              locked={lockedIds?.includes(v2.id)}
              nested
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Picker, then the build workspace. Shared by the dialog and the inline landing demo. */
const RECIPE_PREVIEW_INTENT_MS = 280;

function IntegrationConnectFlow({
  inline = false,
  withClose = !inline,
  title = "Which integration should feed this dashboard?",
  description = "Pick a source. You’ll shape the pull in the next step.",
  onCancel,
  onPhaseChange,
  onSelectIntegration,
  onOpenRecipe,
  lockedIds,
  onLockedSelect,
  startIntegrationId = null,
  takeRecipeRequests = false,
  chart = false,
  surface = null,
}) {
  const ctx = useMyStateV2();
  const chartSurface = CHART_SURFACES.has(surface) ? surface : null;
  const historicalSurface = chartSurface ? chartSurface === "historical" : ctx?.landingDemoSurface === "historical";
  const presentSurface = chartSurface ? chartSurface === "present" : ctx?.landingDemoSurface === "present";
  const newsSurface = chartSurface === "news";
  const holdersSurface = chartSurface === "holders";
  const signalSurface = chartSurface === "signal";
  const curatedSurface = historicalSurface || presentSurface || newsSurface || holdersSurface || signalSurface;
  const catalogRows = useMemo(() => buildIntegrationPickerRows(), []);
  const rows = useMemo(() => {
    if (!curatedSurface) return catalogRows;
    const byId = new Map(catalogRows.map((row) => [row.id, row]));
    const ids = historicalSurface
      ? HISTORICAL_PICKER_IDS
      : presentSurface
        ? PRESENT_PICKER_IDS
        : newsSurface
          ? NEWS_PICKER_IDS
          : signalSurface
            ? SIGNAL_PICKER_IDS
            : [];
    return ids
      .map((id) => {
        if (id === "historicalNews") return HISTORICAL_NEWS_ROW;
        if (id === "newsLive") return NEWS_LIVE_ROW;
        return byId.get(id);
      })
      .filter(Boolean);
  }, [catalogRows, curatedSurface, historicalSurface, newsSurface, presentSurface, signalSurface]);
  const primary = historicalSurface
    ? rows.filter((row) => row.id === "polymarketHistorical" || row.id === "historicalNews")
    : presentSurface || newsSurface
      ? rows.filter((row) => row.available !== false)
      : signalSurface
        ? rows.filter((row) => row.available)
        : holdersSurface
          ? []
          : rowsInOrder(rows, PRIMARY_ORDER);
  const beta = curatedSurface ? [] : rowsInOrder(rows, BETA_ORDER);
  const listed = new Set([...PRIMARY_ORDER, ...BETA_ORDER]);
  const comingSoon = signalSurface
    ? rows.filter((row) => !row.available)
    : curatedSurface
      ? []
      : rows.filter((row) => !listed.has(row.id));
  const kalshiV1 = historicalSurface ? rows.find((row) => row.id === "kalshiHistorical") : null;
  const kalshiV2 = historicalSurface ? rows.find((row) => row.id === "kalshiHistoricalV2") : null;
  const selectable = historicalSurface
    ? rows.filter((row) => HISTORICAL_PICKER_IDS.includes(row.id))
    : presentSurface || newsSurface
      ? rows.filter((row) => row.available !== false)
      : signalSurface
        ? rows.filter((row) => row.available)
        : holdersSurface
          ? []
          : [...primary, ...beta];
  // Landing demo passes lockedIds (e.g. Kalshi Historical v2 → Pro gate). Real dashboard omits them.
  const effectiveLockedIds = lockedIds;
  const startable =
    !!startIntegrationId &&
    selectable.some((row) => row.id === startIntegrationId) &&
    !effectiveLockedIds?.includes(startIntegrationId);
  const [selectedId, setSelectedId] = useState(startable ? startIntegrationId : null);
  const [hoveredId, setHoveredId] = useState(null);
  const [phase, setPhase] = useState(startable ? "build" : "pick");
  const [recipeId, setRecipeId] = useState(null);
  const [previewRecipeId, setPreviewRecipeId] = useState(null);
  const [kalshiExpanded, setKalshiExpanded] = useState(
    () => startIntegrationId === "kalshiHistorical" || startIntegrationId === "kalshiHistoricalV2",
  );
  const previewTimer = useRef(0);
  const connect = useIntegrationConnect();
  const canvas = useWorkspaceCanvas();
  const user = useUser();
  const selected = selectable.find((row) => row.id === selectedId) || null;
  const hovered =
    hoveredId === "kalshiHistoricalGroup"
      ? kalshiV1 || null
      : rows.find((row) => row.id === hoveredId) || null;
  const shown =
    hovered ||
    selected ||
    (historicalSurface ? kalshiV1 || primary[0] : primary[0]) ||
    null;
  const { cutoffLabel, loading: cutoffLoading } = useKalshiHistoricalCutoffDisplay();
  // Radix titles throw outside a Dialog, so the inline flow uses plain headings.
  const Title = inline ? "h2" : DialogTitle;
  const Description = inline ? "p" : DialogDescription;
  const sidebarRecipeIds = historicalSurface
    ? HISTORICAL_RECIPE_IDS
    : presentSurface
      ? PRESENT_RECIPE_IDS
      : holdersSurface
        ? HOLDER_RECIPE_IDS
        : newsSurface || signalSurface
          ? []
          : null;
  const sidebarTerminalIds = null;

  useEffect(() => {
    // Social Signals Explore Market boots straight into the Kalshi Live build with an
    // exact ticker. Skip the Connect picker preview prefetch so that path does not
    // hit the broad featured / historical discovery lists.
    const placeDashboardBoot =
      presentSurface &&
      peekRelatedConnectSeed()?.placeDashboard === true &&
      peekRelatedConnectSeed()?.integrationId === "kalshiLive";
    if (!placeDashboardBoot) prefetchIntegrationPreviews();
    return whenIdle(() => {
      loadBuildWorkspace().catch(() => {});
      loadTradeHistoryRecipe().catch(() => {});
      loadPolymarketTradeHistoryRecipe().catch(() => {});
      loadPolymarketHolderAnalysisRecipe().catch(() => {});
      if (historicalSurface || newsSurface) loadHistoricalNewsBuild().catch(() => {});
      if (presentSurface || newsSurface) loadNewsLiveBuild().catch(() => {});
    });
  }, [historicalSurface, newsSurface, presentSurface]);

  useEffect(() => () => window.clearTimeout(previewTimer.current), []);

  // Opening waits for the pointer to rest on a recipe, so crossing the sidebar on the way to the
  // integrations doesn't cover them. Closing has a short grace period so the pointer can cross
  // from the recipe row onto its preview panel.
  const previewRecipe = (id) => {
    window.clearTimeout(previewTimer.current);
    if (id && previewRecipeId) setPreviewRecipeId(id);
    else if (id) previewTimer.current = window.setTimeout(() => setPreviewRecipeId(id), RECIPE_PREVIEW_INTENT_MS);
    else previewTimer.current = window.setTimeout(() => setPreviewRecipeId(null), 150);
  };

  const changePhase = (next) => {
    setPhase(next);
    onPhaseChange?.(next);
  };

  const select = (id) => {
    if (effectiveLockedIds?.includes(id)) {
      onLockedSelect?.(rows.find((row) => row.id === id) || { id });
      return;
    }
    setSelectedId(id);
    onSelectIntegration?.(id);
    // Clicking a source advances immediately — no separate "Start building" confirm.
    changePhase("build");
  };

  const openRecipe = (id) => {
    if (historicalSurface && !HISTORICAL_RECIPE_IDS.includes(id)) return;
    if (presentSurface && !PRESENT_RECIPE_IDS.includes(id)) return;
    if (holdersSurface && !HOLDER_RECIPE_IDS.includes(id)) return;
    if (newsSurface || signalSurface) return;
    window.clearTimeout(previewTimer.current);
    setPreviewRecipeId(null);
    setRecipeId(id);
    changePhase("recipe");
    onOpenRecipe?.(id);
  };
  const openRecipeRef = useRef(openRecipe);
  openRecipeRef.current = openRecipe;

  const openTerminal = (id) => {
    if (historicalSurface) return;
    // Present explore ends on recipe content only — never open Holder Terminal dashboard shell.
    if (presentSurface) return;
    if (chartSurface) return;
    window.clearTimeout(previewTimer.current);
    setPreviewRecipeId(null);
    connect?.close?.();
    requestTerminalPlacement({ terminalId: id }, () =>
      openTerminalTab({ terminalId: id, ctx, canvas, accountId: user?.userId || "" }),
    );
  };

  useEffect(() => {
    if (!takeRecipeRequests) return undefined;
    const take = () => {
      const id = takeLandingDemoRecipeRequest();
      if (id && RECIPE_VIEWS[id]) openRecipeRef.current(id);
    };
    take();
    return subscribeLandingDemoRecipe(take);
  }, [takeRecipeRequests]);

  const flow = phase === "build" && selected ? (
    selected.id === "historicalNews" ? (
      <>
        <Title className="sr-only">Historical News</Title>
        <HistoricalNewsBuild onBack={() => changePhase("pick")} Title={Title} Description={Description} />
      </>
    ) : selected.id === "newsLive" ? (
      <>
        <Title className="sr-only">News Live</Title>
        <NewsLiveBuild onBack={() => changePhase("pick")} Title={Title} Description={Description} />
      </>
    ) : (
      <>
        <Title className="sr-only">{selected.name} preview</Title>
        <IntegrationBuildWorkspace integrationId={selected.id} onBack={() => changePhase("pick")} />
      </>
    )
  ) : null;

  const Recipe = phase === "recipe" ? RECIPE_VIEWS[recipeId] : null;
  const body = flow || (Recipe ? (
      <div className="relative isolate flex min-h-0 flex-1">
        <RecipesSidebar
          activeId={recipeId}
          onOpen={openRecipe}
          onOpenTerminal={openTerminal}
          recipeIds={sidebarRecipeIds}
          terminalIds={sidebarTerminalIds}
          hideTerminals={curatedSurface}
          className="hidden w-1/4 shrink-0 md:flex"
        />
        <Recipe onBack={() => changePhase("pick")} Title={Title} Description={Description} />
      </div>
  ) : (
      <div className="relative isolate flex min-h-0 flex-1">
        <RecipesSidebar
          onOpen={openRecipe}
          onOpenTerminal={openTerminal}
          onHover={previewRecipe}
          expanded={Boolean(previewRecipeId)}
          recipeIds={sidebarRecipeIds}
          terminalIds={sidebarTerminalIds}
          hideTerminals={curatedSurface}
          className="hidden w-1/4 shrink-0 md:flex"
        />
        <RecipePreviewPanel recipeId={previewRecipeId} onOpen={openRecipe} onOpenTerminal={openTerminal} onHover={previewRecipe} />
        <div className="grid min-h-0 min-w-0 flex-1 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="flex min-h-0 flex-col bg-background">
            <div className={cn("px-6 pb-3 pt-6", withClose && "pr-12")}>
              <Title className="text-xl font-semibold tracking-tight text-foreground">{title}</Title>
              {description ? (
                <Description className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</Description>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 pb-4">
              <div role="listbox" aria-label="Integrations" className="space-y-2">
                {historicalSurface ? (
                  <>
                    <KalshiHistoricalBranch
                      v1={kalshiV1}
                      v2={kalshiV2}
                      expanded={kalshiExpanded}
                      selectedId={selectedId}
                      hoveredId={hoveredId}
                      onToggle={() => setKalshiExpanded((open) => !open)}
                      onSelect={select}
                      onHover={setHoveredId}
                      cutoffLabel={cutoffLabel}
                      cutoffLoading={cutoffLoading}
                      lockedIds={effectiveLockedIds}
                    />
                    {primary.map((row) => (
                      <IntegrationOption
                        key={row.id}
                        row={row}
                        active={row.id === selected?.id}
                        hovered={row.id === hoveredId && row.id !== selected?.id}
                        onSelect={select}
                        onHover={setHoveredId}
                        cutoffLabel={cutoffLabel}
                        cutoffLoading={cutoffLoading}
                        locked={effectiveLockedIds?.includes(row.id)}
                      />
                    ))}
                  </>
                ) : (
                  primary.map((row) => (
                    <IntegrationOption
                      key={row.id}
                      row={row}
                      active={row.id === selected?.id}
                      hovered={row.id === hoveredId && row.id !== selected?.id}
                      onSelect={select}
                      onHover={setHoveredId}
                      cutoffLabel={cutoffLabel}
                      cutoffLoading={cutoffLoading}
                      locked={effectiveLockedIds?.includes(row.id)}
                    />
                  ))
                )}
              </div>
              {beta.length ? (
                <div className="pt-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Beta
                  </p>
                  <div role="listbox" aria-label="Beta integrations" className="space-y-2">
                    {beta.map((row) => (
                      <IntegrationOption
                        key={row.id}
                        row={row}
                        active={row.id === selected?.id}
                        hovered={row.id === hoveredId && row.id !== selected?.id}
                        onSelect={select}
                        onHover={setHoveredId}
                        cutoffLabel={cutoffLabel}
                        cutoffLoading={cutoffLoading}
                        locked={effectiveLockedIds?.includes(row.id)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              {comingSoon.length ? (
                <div className="pt-4">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Coming soon
                  </p>
                  <div className="space-y-2">
                    {comingSoon.map((row) => (
                      <div
                        key={row.id}
                        onMouseEnter={() => setHoveredId(row.id)}
                        className={cn(
                          "flex items-start gap-3 rounded-xl border px-3 py-3 transition-colors duration-200",
                          hoveredId === row.id
                            ? "border-foreground/20 bg-muted"
                            : "border-border/60 bg-muted/20",
                        )}
                      >
                        <Logo row={row} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="text-[13px] font-semibold text-foreground">{row.name}</span>
                            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                              Coming soon
                            </span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-muted-foreground">
                            {pillCaption(row, cutoffLabel)}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          {shown ? (
            <PreviewPane
              row={shown}
              description={hovered?.description || (curatedSurface ? shown.description : "") || ""}
            />
          ) : null}
        </div>
      </div>
  ));

  return (
    <ChartConnectContext.Provider value={chart ? { close: onCancel } : null}>
      {body}
    </ChartConnectContext.Provider>
  );
}

export function ChartIntegrationConnectDialog({ open, onOpenChange, surface = null, choice = null }) {
  const [phase, setPhase] = useState("pick");

  useEffect(() => {
    if (!open) setPhase("pick");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-chart-connect=""
        data-chart-connect-choice={choice || undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          event.currentTarget?.focus?.();
        }}
        onPointerDownOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onFocusOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onInteractOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (shouldIgnoreDialogEscapeDismiss()) {
            event.preventDefault();
          }
        }}
        overlayClassName="z-[840] bg-black/70"
        className={cn(
          "z-[840] flex max-w-none flex-col gap-0 overflow-hidden rounded-[22px] border-[#2c2824] bg-[#161310] p-0 text-[#f4efe8] shadow-2xl sm:rounded-[22px]",
          phase === "build"
            ? "h-[min(900px,94vh)] w-[min(1180px,calc(100vw-1.5rem))]"
            : "h-[min(880px,92vh)] w-[min(1180px,calc(100vw-2rem))]",
        )}
      >
        <style>{CHART_CONNECT_CSS}</style>
        {open ? (
          <IntegrationConnectFlow
            key={surface || "chart"}
            chart
            surface={surface}
            onCancel={() => onOpenChange(false)}
            onPhaseChange={setPhase}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function IntegrationConnectDialog({
  open,
  onOpenChange,
  startIntegrationId = null,
  takeRecipeRequests = false,
  flowKey = "flow",
}) {
  const [phase, setPhase] = useState("pick");

  useEffect(() => {
    if (!open) setPhase("pick");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // The first focusable is a recipe row; focusing it would slide its preview over the picker.
          event.preventDefault();
          event.currentTarget?.focus?.();
        }}
        onPointerDownOutside={(event) => {
          // Cursor/Grok Design Mode selection chrome sits outside DialogContent and must
          // not close Related → Connect (or any Connect build) mid-select — only the backdrop may.
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onFocusOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onInteractOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (shouldIgnoreDialogEscapeDismiss()) {
            event.preventDefault();
          }
        }}
        overlayClassName="z-[560] bg-black/40"
        className={cn(
          "z-[560] flex max-w-none flex-col gap-0 overflow-hidden border-border/70 p-0 shadow-xl sm:rounded-2xl",
          phase === "build"
            ? "h-[min(900px,94vh)] w-[min(1180px,calc(100vw-1.5rem))]"
            : "h-[min(880px,92vh)] w-[min(1180px,calc(100vw-2rem))]",
        )}
      >
        {open ? (
          <IntegrationConnectFlow
            key={flowKey}
            onCancel={() => onOpenChange(false)}
            onPhaseChange={setPhase}
            startIntegrationId={startIntegrationId}
            takeRecipeRequests={takeRecipeRequests}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Landing demo picker. On the landing page it fills the demo card; once the demo is
 * active it floats over the demo dashboard like the dialog does. One element in both
 * layouts so a selection made in the card carries into the modal.
 */
export function IntegrationConnectLandingDemo({
  active = false,
  onSelectIntegration,
  onOpenRecipe,
  initialIntegrationId = null,
}) {
  const connect = useIntegrationConnect();
  const ctx = useMyStateV2();
  const bootSeed = peekRelatedConnectSeed();
  const bootKalshiDashboard =
    ctx?.landingDemoSurface === "present" &&
    bootSeed?.placeDashboard === true &&
    bootSeed?.integrationId === "kalshiLive" &&
    !!bootSeed?.pick;
  // Only the first open skips the picker; adding data later starts from the full list.
  const [startId, setStartId] = useState(bootKalshiDashboard ? "kalshiLive" : initialIntegrationId);
  const [phase, setPhase] = useState(bootKalshiDashboard || initialIntegrationId ? "build" : "pick");
  const [flowKey, setFlowKey] = useState(
    bootKalshiDashboard ? `present-kalshi-${bootSeed.pick?.ticker || bootSeed.pick?.id || "market"}` : "flow",
  );
  const [lockedFeature, setLockedFeature] = useState(null);
  const closeLocked = useCallback(() => setLockedFeature(null), []);

  useEffect(() => {
    if (connect?.inlineOpen) return;
    setPhase("pick");
    setStartId(null);
    setFlowKey("flow");
  }, [connect?.inlineOpen]);

  useEffect(() => {
    if (ctx?.landingDemoSurface !== "present") return undefined;
    const seed = peekRelatedConnectSeed();
    if (!seed?.placeDashboard || seed.integrationId !== "kalshiLive" || !seed.pick) return undefined;
    connect?.openBuildWithMarket?.({
      integrationId: "kalshiLive",
      pick: seed.pick,
      relatedFlow: false,
      placeDashboard: true,
    });
    setStartId("kalshiLive");
    setPhase("build");
    setFlowKey(`present-kalshi-${seed.pick.ticker || seed.pick.id || "market"}`);
    return undefined;
  }, [connect, ctx?.landingDemoSurface]);

  useEffect(() => {
    const reopen = () => {
      if (!connect?.inlineOpen && hasLandingDemoRecipeRequest()) connect?.open();
    };
    reopen();
    return subscribeLandingDemoRecipe(reopen);
  }, [connect]);

  if (!connect?.inlineOpen) return null;

  const modal = active;

  return (
    <div
      className={cn(
        "absolute inset-0 z-[45] flex",
        modal
          ? "items-center justify-center bg-black/40 p-4 animate-in fade-in-0 duration-200"
          : "flex-col bg-background",
      )}
    >
      <div
        className={cn(
          "relative flex min-h-0 flex-col overflow-hidden bg-background",
          modal
            ? cn(
                "rounded-2xl border border-border/70 shadow-xl animate-in fade-in-0 zoom-in-95 duration-200",
                phase === "build"
                  ? "h-[min(900px,94%)] w-[min(1180px,calc(100%-1.5rem))]"
                  : "h-[min(880px,92%)] w-[min(1180px,calc(100%-2rem))]",
              )
            : "flex-1",
        )}
      >
        {active ? (
          <button
            type="button"
            aria-label="Close"
            onClick={() => connect.close()}
            className="absolute right-4 top-4 z-10 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        ) : null}
        <IntegrationConnectFlow
          key={flowKey}
          inline
          withClose={active}
          title="Pick a data source, we'll guide you through how it works."
          description={null}
          onPhaseChange={setPhase}
          onSelectIntegration={onSelectIntegration}
          onOpenRecipe={onOpenRecipe}
          lockedIds={LANDING_DEMO_LOCKED_INTEGRATIONS}
          onLockedSelect={(row) => setLockedFeature(row.name || "This integration")}
          startIntegrationId={startId}
          takeRecipeRequests
        />
      </div>
      <LandingDemoMembersOnlyPortal open={!!lockedFeature} feature={lockedFeature} onClose={closeLocked} />
    </div>
  );
}

/**
 * `inlineStart` opens the inline flow on mount. `close()` dismisses both the
 * dialog and the inline flow, which is how a finished run reveals the canvas.
 * `inlineOnly` routes `open()` to the inline flow instead of the dialog.
 */
export function IntegrationConnectProvider({ children, inlineStart = false, inlineOnly = false }) {
  const [open, setOpen] = useState(false);
  const [inlineOpen, setInlineOpen] = useState(inlineStart);
  const [compareOpen, setCompareOpen] = useState(false);
  /** Set from `/dashboard?recipe=` or `?integration=` (members arriving from a site demo); first open only. */
  const [arrival, setArrival] = useState(null);

  // Homepage explore demos: allow a closed-loop reset / Playwright close without a modal X.
  useEffect(() => {
    if (!inlineOnly) return undefined;
    const close = () => {
      setOpen(false);
      setInlineOpen(false);
      setArrival(null);
    };
    const openInline = () => setInlineOpen(true);
    window.addEventListener("lychee:landing-demo-connect-close", close);
    window.addEventListener("lychee:landing-demo-connect-open", openInline);
    return () => {
      window.removeEventListener("lychee:landing-demo-connect-close", close);
      window.removeEventListener("lychee:landing-demo-connect-open", openInline);
    };
  }, [inlineOnly]);

  useEffect(() => {
    if (inlineOnly) return;
    const url = new URL(window.location.href);
    const recipeId = url.searchParams.get("recipe");
    const integrationId = url.searchParams.get("integration");
    const surface = url.searchParams.get("surface");
    const bootSurface = peekShellCuratedConnectBoot();
    const openConnect = url.searchParams.get("connect") === "1";
    // Session boot survives Strict Mode / ProjectMount remount after URL surface was stripped.
    const openCurated =
      surface === "historical" ||
      surface === "present" ||
      bootSurface === "historical" ||
      bootSurface === "present";
    if (!recipeId && !integrationId && !openCurated && !openConnect) return;
    url.searchParams.delete("recipe");
    url.searchParams.delete("integration");
    url.searchParams.delete("connect");
    // Strip surface from the URL for cleanliness, but keep session boot until Connect closes.
    if (surface === "historical" || surface === "present") {
      url.searchParams.delete("surface");
    }
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (recipeId && RECIPE_VIEWS[recipeId]) {
      requestLandingDemoRecipe(recipeId);
      setArrival({ recipe: true });
      setOpen(true);
    } else if (integrationId) {
      setArrival({ integrationId });
      setOpen(true);
    } else if (openCurated || openConnect) {
      setOpen(true);
    }
  }, [inlineOnly]);

  useEffect(() => {
    if (inlineOnly) return undefined;
    const openCompare = () => setCompareOpen(true);
    window.addEventListener("lychee:kalshi-vs-polymarket-fast-track", openCompare);
    return () => window.removeEventListener("lychee:kalshi-vs-polymarket-fast-track", openCompare);
  }, [inlineOnly]);

  const onDialogOpenChange = useCallback((next) => {
    setOpen(next);
    if (!next) {
      setArrival(null);
      clearRelatedConnectSeed();
      // Drop remount-safe Present/Historical boot only after the user dismisses Connect.
      consumeShellCuratedConnectBoot();
    }
  }, []);

  const openBuildWithMarket = useCallback(
    ({ integrationId, pick, relatedFlow, placeDashboard } = {}) => {
      const id = String(integrationId || "").trim();
      if (!id || !pick || typeof pick !== "object") return;
      armRelatedConnectSeed({
        integrationId: id,
        pick,
        relatedFlow,
        placeDashboard: placeDashboard === true,
      });
      setCompareOpen(false);
      // Fresh nonce remounts IntegrationConnectFlow (keeps Dialog open — no false close that
      // would clear the armed Related pick before build can take it).
      setArrival({ integrationId: id, flowKey: `related-${id}-${Date.now()}` });
      if (inlineOnly) setInlineOpen(true);
      else setOpen(true);
    },
    [inlineOnly],
  );

  const value = useMemo(
    () => ({
      open: () => {
        clearRelatedConnectSeed();
        if (inlineOnly) setInlineOpen(true);
        else setOpen(true);
      },
      close: () => {
        setOpen(false);
        setInlineOpen(false);
        setCompareOpen(false);
        setArrival(null);
        clearRelatedConnectSeed();
        consumeShellCuratedConnectBoot();
      },
      openBuildWithMarket,
      openKalshiVsPolymarketFastTrack: () => setCompareOpen(true),
      inlineOpen,
    }),
    [inlineOnly, inlineOpen, openBuildWithMarket],
  );
  return (
    <IntegrationConnectContext.Provider value={value}>
      {children}
      <IntegrationConnectDialog
        open={open}
        onOpenChange={onDialogOpenChange}
        startIntegrationId={arrival?.integrationId || null}
        takeRecipeRequests={!!arrival?.recipe}
        flowKey={arrival?.flowKey || arrival?.integrationId || "flow"}
      />
      {!inlineOnly ? (
        <KalshiVsPolymarketFastTrackDialog open={compareOpen} onOpenChange={setCompareOpen} />
      ) : null}
    </IntegrationConnectContext.Provider>
  );
}
