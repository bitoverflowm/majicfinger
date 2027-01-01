"use client";

import { createContext, memo, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { failProjectLaunch, useProjectLaunchReady } from "@/components/projects/projectLaunchLoading";
import dynamic from "next/dynamic";
import { BarChart3, Copy, Database, Download, Maximize2, MoreVertical, Pencil, Play, Square, Table2, X } from "lucide-react";
import { TypingAnimation } from "@/components/magicui/typing-animation";
import { WorkspaceJarvisHost } from "@/components/dashboardComposer/WorkspaceJarvisHost";
import { recomputeFunctionColumn } from "@/lib/sheetFunctionColumn";
import { applyPersistedChartPatchState } from "@/components/dashboardComposer/persistedChartPatch";
import { applyPersistedWorkspaceMutationState } from "@/components/dashboardComposer/persistedWorkspaceMutation";
import { retryImport } from "@/lib/retryImport";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { exportNodeImage, exportSheet, IMAGE_EXPORT_FORMATS, SHEET_EXPORT_FORMATS } from "@/components/dashboardComposer/blockExport";
import {
  EXPORT_TIP_ID,
  ExportFeatureTip,
  FIRST_PULL_TIP_ID,
  HAND_TIP_ID,
  MOVE_TIP_ID,
  MoveFeatureTip,
  RESIZE_TIP_ID,
  ResizeFeatureTip,
} from "@/components/dashboardComposer/buildFeatureTips";
import { RecipeTourLayer } from "@/components/dashboardComposer/recipeTour";
import { useFeatureTipDismissal } from "@/components/ui/feature-tip";
import { LandingDemoMembersOnlyPortal } from "@/components/dashboardComposer/landingDemoMembersOnly";
import { DestructiveConfirmMenuItem } from "@/components/ui/destructive-confirm-menu-item";
import { useMyStateV2 } from "@/context/stateContextV2";
import {
  isLandingConnectExploreSurface,
  isLandingExploreSurface,
  isLandingTerminalExploreSurface,
} from "@/lib/landingDemoExplore";
import {
  WELCOME_START_TAB_ID,
  defaultStartTab,
  duplicateTabName,
  loadWorkspaceStartTabs,
  retireWelcomeTab,
  saveWorkspaceStartTabs,
  updateWorkspaceTab,
} from "@/lib/workspaceStartTabs";
import { defaultMarginsForTab, resolveTabMargins, sameTabMargins, sanitizeTabMargins } from "@/lib/workspaceTabMargins";
import { clearGuestDemoDashboardStorage, scopedLocalOwner, workspaceProjectScope } from "@/lib/workspaceProjectScope";
import { useWorkspaceProject } from "@/components/projects/workspaceProjectContext";
import {
  discardFreshDocument,
  getFreshDashboard,
  noteFreshDashboardActivity,
  retainFreshDashboard,
  startFreshDashboardChecks,
} from "@/lib/freshDashboard";
import { DashboardSheetGrid } from "@/components/dashboardComposer/dashboardSheetGrid";
import { ActivityRichTableView } from "@/components/dashboardComposer/activityRichTableView";
import { AlertsRichTableView } from "@/components/dashboardComposer/alertsRichTableView";
import { CatalogRichTableView } from "@/components/dashboardComposer/catalogRichTableView";
import { VisualTableView } from "@/components/dashboardComposer/visualTableView";
import { CrossVenueMarketSummarySheetBody } from "@/components/dashboardComposer/crossVenueMarketSummaryCard";
import { Switch } from "@/components/ui/switch";
import { RealtimePlaceDialog } from "@/components/dashboardComposer/RealtimePlaceDialog";
import { buildRealtimePlaceFeeds } from "@/components/dashboardComposer/realtimePlaceFeeds";
import { defaultOrderBookCharts, isOrderBookSheet } from "@/components/dashboardComposer/orderBookLadder";
import { columnKey, describeSheet } from "@/lib/visualizations/datasetDescriptor";
import { chartDesignForSheet, chartSpecsForSheet, isMarketCardSheet, presentationForRunSheet } from "@/lib/visualizations/sheetCharts";
import { hasVisualTable, resolveVisualization, visualPresentationLabel } from "@/lib/visualizations/presetRegistry";
import { layoutRunCharts, layoutRunSheets } from "@/components/dashboardComposer/integrationRunSheets";
import { nativeChartBlocksForSheet } from "@/lib/visualizations/nativePlacement";
import {
  CLIP,
  TAB_BAR_CLEARANCE,
  canvasGridMetrics,
  findChartPlacement,
  packClippedBlocks,
  packReadingOrder,
  relayoutForMargins,
  separateOverlaps,
  setCanvasGridMargins,
  setCanvasGridWidth,
  setCanvasTabBarClearance,
  setLayoutGuide,
  snapMove,
  snapResizeEdges,
  subscribeLayoutGuide,
  heightForRows,
  widthForSpan,
  spanOf,
} from "@/components/dashboardComposer/clipLayout";
import { COMPACT_SCREEN_QUERY } from "@/lib/desktopOnly";
import { useUser } from "@/lib/hooks";
import { getHistoricalPullRowLimit } from "@/lib/athenaEntitlement";
import {
  ensureFullTradeSheet,
  repullsTradeSheet,
  tradeTickerFromBlock,
  usesHistoricalTradeSheet,
  useTradeSheetLabel,
} from "@/components/dashboardComposer/fullTradeSheet";
import {
  createWorkspaceDashboard,
  loadCurrentWorkspaceDashboard,
  loadWorkspaceDashboardPreview,
  patchWorkspaceDashboard,
} from "@/lib/workspaceDashboardClient";
import {
  buildSavePatch,
  createSaveBaseline,
  rememberLoadedTabs,
  rememberMeta,
  rememberServerTabs,
  rememberTables,
} from "@/components/dashboardComposer/dashboardSaveDiff";
import { isUntitledDashboardName, pageIdForTab, tabIdFromPage } from "@/lib/workspaceDashboardDocument";
import { getFreeTextRowEditorClasses, getFreeTextRowEditorStyle } from "@/lib/dashboardFreeTextTheme";
import { readDocumentRevision } from "@/lib/workspaceRevision";
import {
  createCalculationSheetFields,
  formulaSheetsFromDashboard,
  formulaToStableIds,
  insertFormulaSnippet,
  isCalculationSheet,
  isEquationDraft,
} from "@/lib/calculationSheet";
import {
  deepCopyTabBlocks,
  deepCopyTablesForBlocks,
  prepareCalculationSheetsForRerun,
  sheetLooksLikeFunctionOrCalculation,
  tuckCalculationSheetsBelow,
} from "@/lib/workspaceTabDuplicate";
import {
  SAVE_REQUEST_MAX_BYTES,
  capSaveRequestBody,
  commitSheetRecords,
  estimateBlocksBytes,
  forgetOwnerSheetRecords,
  forgetSheetRecords,
  rememberSheetRecords,
  restoreSheetRecords,
  savedBlocksByPage,
  savedTables,
  utf8JsonBytes,
} from "@/components/dashboardComposer/sheetRecordCache";
import { useSheetRealtime } from "@/components/dashboardComposer/sheetRealtimeSession";
import { realtimeSessionKey, realtimeSheetForBlock, realtimeTargetForBlock, sheetAssetIds } from "@/lib/realtime/sheetRealtime";
import {
  hydrateLiveTradeDatasetFromSaved,
  liveTradeDatasetStore,
} from "@/lib/realtime/liveTradeDatasetStore";
import { resolveLiveSheetRecords } from "@/lib/realtime/liveSheetPersist";
import { peekKalshiVsPolymarketDuplicateRerun } from "@/lib/kalshiVsPolymarketDuplicateRerun";
import { isPriceStreamSheet } from "@/lib/priceStreams";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { replayTabSheets } from "@/components/dashboardComposer/replayTabQueries";
import { createRunReporter } from "@/components/dashboardComposer/integrationRunFeed";
import { closedLifeMessage, lifeCountdown, sheetLife, sheetMarketCaption, sheetMarketClosed } from "@/lib/markets/marketLife";
import { enqueueMarketLookup, lookupSheetMarket, marketMetaComplete, marketMetaPatch } from "@/components/dashboardComposer/sheetMarketLookup";
import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state";
import { RunProgressCard } from "@/components/dashboardComposer/integrationRunProgress";
import { markTerminalTabEdited, updateTerminalTab } from "@/components/terminals/openTerminalTab";
import { LiveSessionRelay } from "@/components/share/liveSessions";
import {
  TerminalCanvasSession,
  TerminalPanelBody,
  TerminalPanelFull,
  isTerminalBlock,
  panelClassName,
  scrollsInsideTerminalPanel,
  terminalPanelSpec,
  useTerminalPanelTable,
  useTerminalTabLayout,
} from "@/components/terminals/terminalCanvas";
import {
  SheetTradeAlertsToggle,
  isSheetTradeAlertSource,
  isTradeAlertsSheet,
  useSheetTradeAlerts,
} from "@/components/dashboardComposer/sheetTradeAlerts";
import {
  TRADE_ALERTS_COL_SPAN,
  TRADE_ALERTS_ROW_SPAN,
  createTradeAlertsSheetFields,
  findTradeAlertsSheet,
  mergeTradeAlertRecords,
  tradeToAlertRecord,
} from "@/components/dashboardComposer/sheetTradeAlertsLogic";
import { cn } from "@/lib/utils";
import { CHART_CREATION_SOURCE, chartSheetSummary, isChartCreationBlock } from "@/lib/chartSources";
import { EmptyChartAxes } from "@/components/dashboardComposer/emptyChartAxes";

const loadChartCreation = () => import("@/components/dashboardComposer/chartCreationMode");
const DashboardDesignedChart = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/chartDesign/DashboardChart")),
  { ssr: false, loading: () => <div className="h-full w-full" aria-busy="true" /> },
);
const ChartCreationMode = dynamic(() => retryImport(loadChartCreation), { ssr: false, loading: () => null });

// Charts pull in recharts, liveline and the spectrum chart engine; an empty canvas doesn't need them.
const SheetBlockChart = dynamic(
  () => retryImport(() => import("@/components/dashboardComposer/sheetBlockChart")).then((m) => m.SheetBlockChart),
  { loading: () => <ChartSkeleton /> },
);

const SHEET_ARRIVE_CSS = `
@keyframes lychee-sheet-arrive {
  from { opacity: 0; transform: translateY(18px); }
  to { opacity: 1; transform: none; }
}
@keyframes lychee-sheet-branch {
  from { opacity: 0; transform: translate(-28px, 12px); }
  to { opacity: 1; transform: none; }
}
@keyframes lychee-sheet-fill {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
@keyframes lychee-sheet-pulse {
  0% { box-shadow: inset 0 0 0 2px rgba(13, 153, 255, 0.72); }
  100% { box-shadow: inset 0 0 0 2px rgba(13, 153, 255, 0); }
}
.lychee-sheet-arrive { animation: lychee-sheet-arrive 560ms cubic-bezier(0.22, 1, 0.36, 1) both; }
.lychee-sheet-branch { animation: lychee-sheet-branch 620ms cubic-bezier(0.22, 1, 0.36, 1) both; }
.lychee-sheet-fill { animation: lychee-sheet-fill 480ms cubic-bezier(0.22, 1, 0.36, 1) both; }
.lychee-sheet-pulse { animation: lychee-sheet-pulse 720ms ease-out 1; }
@keyframes lychee-play-nudge {
  0%, 55%, 100% { transform: translateY(0); }
  20% { transform: translateY(-3px); }
  35% { transform: translateY(0); }
  45% { transform: translateY(-1.5px); }
}
.lychee-play-nudge { animation: lychee-play-nudge 1.4s ease-in-out infinite; }
@keyframes lychee-chart-pop {
  0% { opacity: 0; transform: scale(0.88); }
  65% { opacity: 1; transform: scale(1.025); }
  100% { opacity: 1; transform: scale(1); }
}
.lychee-chart-pop { animation: lychee-chart-pop 480ms cubic-bezier(0.22, 1, 0.36, 1) both; }
@media (prefers-reduced-motion: reduce) {
  .lychee-sheet-arrive, .lychee-sheet-branch, .lychee-sheet-fill, .lychee-sheet-pulse, .lychee-play-nudge, .lychee-chart-pop { animation: none; }
}
`;

const WorkspaceCanvasContext = createContext(null);

export function useWorkspaceCanvas() {
  return useContext(WorkspaceCanvasContext);
}

const VISUAL_TABLE_WIDTH = 660;
const RICH_TABLE_WIDTH = 780;

const BLOCK_SIZE = {
  sheet: { w: 560, h: 360 },
  function: { w: 640, h: 320 },
  source: { w: 280, h: 112 },
  chart: { w: 440, h: 260 },
  text: { w: 320, h: 88 },
};

const BLOCK_COPY = {
  sheet: { title: "Data sheet", body: "" },
  function: { title: "Calculation", body: "" },
  source: { title: "Data source", body: "Connect a source" },
  chart: { title: "Chart", body: "" },
  text: { title: "", body: "Text" },
};

function newId() {
  return `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Drop new charts under the lowest block, two across when they fit. */
function placeChartsBelow(list, charts) {
  const gap = 16;
  const x0 = 28;
  const right = x0 + widthForSpan(24);
  let y = (list || []).reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), 72) + gap;
  let x = x0;
  let rowHeight = 0;
  return (charts || []).map((chart) => {
    const w = Math.min(chart.w || 540, right - x0);
    const h = chart.h || 360;
    if (x > x0 && x + w > right + 1) {
      y += rowHeight + gap;
      x = x0;
      rowHeight = 0;
    }
    const placed = { ...chart, x: Math.round(x), y: Math.round(y), w, h };
    x += w + gap;
    rowHeight = Math.max(rowHeight, h);
    return placed;
  });
}

/**
 * An order book that already has a chart gets the missing ladder or depth
 * chart on the next row, and the rows underneath move down to make room.
 */
function withOrderBookChartPairs(list) {
  const sheets = new Map();
  for (const block of list || []) {
    if (block?.type === "sheet") sheets.set(block.id, block);
  }
  /** @type {Map<string, object[]>} */
  const chartsBySource = new Map();
  for (const block of list || []) {
    if (block?.type !== "chart" || !block.sourceSheetId) continue;
    const group = chartsBySource.get(block.sourceSheetId) || [];
    group.push(block);
    chartsBySource.set(block.sourceSheetId, group);
  }
  let shifted = list || [];
  const additions = [];
  const patches = new Map();
  for (const [sourceId, charts] of chartsBySource) {
    const sheet = sheets.get(sourceId);
    if (!sheet || !isOrderBookSheet(sheet)) continue;
    const base = String(sheet.title || "Order book").replace(/\s+chart$/, "").trim() || "Order book";
    const ladder = charts.find((chart) => chart.chartView === "order-book" || !chart.chartView) || null;
    const depth = charts.find((chart) => chart.chartView === "depth") || null;
    if (ladder && !ladder.chartView) patches.set(ladder.id, { chartView: "order-book" });
    const host = ladder || depth || charts[0];
    const gap = 8;
    const sizes = new Map(defaultOrderBookCharts(base).map((spec) => [spec.chartView, spec.h]));
    let top = (host.y || 0) + (host.h || 360) + gap;
    const openRow = (chartView, title) => {
      const height = sizes.get(chartView) || 360;
      shifted = shifted.map((block) =>
        (block.y || 0) >= top - 1 ? { ...block, y: Math.round((block.y || 0) + height + gap) } : block,
      );
      additions.push({
        id: newId(),
        type: "chart",
        source: "sheet-chart",
        sourceSheetId: sourceId,
        chartView,
        x: host.x || 28,
        y: top,
        w: host.w || 540,
        h: height,
        title,
        body: "",
      });
      top += height + gap;
    };
    if (!ladder) openRow("order-book", `${base} · ladder`);
    if (!depth) openRow("depth", `${base} · depth`);
  }
  if (!additions.length && !patches.size) return list;
  const merged = shifted.map((block) => (patches.has(block.id) ? { ...block, ...patches.get(block.id) } : block));
  return separateOverlaps([...merged, ...additions]);
}

function assignUniqueIds(blocks, reserved = []) {
  const seen = new Set((reserved || []).map((block) => block?.id).filter(Boolean));
  return (blocks || []).map((block) => {
    const id = block?.id || "";
    if (!id || !seen.has(id)) {
      if (id) seen.add(id);
      return block;
    }
    let unique = `${id}-${newId()}`;
    while (seen.has(unique)) unique = `${id}-${newId()}`;
    seen.add(unique);
    return { ...block, id: unique };
  });
}

/** `store` is the user id scoped to the open project (`scopedLocalOwner`), so browser copies stay per project. */
function canvasStorageKey(store, pageId) {
  return `lycheeWorkspaceCanvas:v1:${store || "local"}:${pageId || "workspace"}`;
}

function readCanvasBlocks(key) {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function collectLocalBlocks(store) {
  if (typeof localStorage === "undefined") return {};
  const prefix = `lycheeWorkspaceCanvas:v1:${store}:`;
  const blocks = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const list = readCanvasBlocks(key);
    if (list.length) blocks[tabIdFromPage(key.slice(prefix.length))] = list;
  }
  return blocks;
}

function blocksByPageFromDoc(doc) {
  const map = {};
  const blocks = doc?.blocks && typeof doc.blocks === "object" ? doc.blocks : {};
  for (const [tabId, list] of Object.entries(blocks)) {
    if (Array.isArray(list)) map[pageIdForTab(tabId)] = list;
  }
  return map;
}

function metaFromLive(live) {
  return {
    name: String(live.dashboardName || "").trim().slice(0, 120) || "Untitled",
    active_tab_id: live.activeTabId,
    welcome_removed: live.welcomeRemoved,
    tabs: live.tabs.length ? live.tabs : [defaultStartTab()],
  };
}

function cloneSaveBaseline(base) {
  return {
    meta: base.meta,
    lists: new Map(base.lists),
    sigs: new Map(base.sigs),
    tables: new Map(base.tables),
    tableSigs: new Map(base.tableSigs),
    serverTabs: new Set(base.serverTabs),
  };
}

/** True when the open page matches the last successful save. Pending tabs stay unsaved. */
function liveDocumentMatchesSave(base, live, removedTabs) {
  if (!base || !live?.tabs?.length || live.pendingTabs?.length) return false;
  const settled = settledBlocksByPage(live.blocksByPage);
  const saved = savedBlocksByPage(settled);
  const built = buildSavePatch(cloneSaveBaseline(base), {
    meta: metaFromLive(live),
    tabIds: live.tabs.map((tab) => tab.id),
    blocksByPage: settled,
    savedBlocks: saved.blocksByPage,
    tables: live.tables,
    savedTableList: savedTables(live.tables, live.blocksByPage),
    pendingTabs: live.pendingTabs,
    removedTabs,
  });
  return !built.patch;
}

/** The whole dashboard, for a first create and the local backup. Tabs still loading keep their last local copy. */
function draftFromLive(live) {
  const settled = settledBlocksByPage(live.blocksByPage);
  const saved = savedBlocksByPage(settled);
  const blocks = blocksForDocument(saved.blocksByPage);
  if (live.pendingTabs?.length) {
    const previous = readLocalDashboard(live.store);
    for (const tabId of live.pendingTabs) {
      if (previous?.blocks?.[tabId]) blocks[tabId] = previous.blocks[tabId];
    }
  }
  const draft = { ...metaFromLive(live), blocks, tables: savedTables(live.tables, live.blocksByPage), charts: [] };
  // Complete serialized create body must stay under SAVE_REQUEST_MAX_BYTES.
  return capSaveRequestBody(draft, {
    maxBytes: SAVE_REQUEST_MAX_BYTES,
    originalBlocks: blocksForDocument(settled),
  }).body;
}

/** Server blocks for freshly loaded tabs. Blocks added to a tab while it was loading stay on it. */
function mergeLoadedTabs(prev, loaded) {
  const next = { ...prev };
  for (const [page, list] of Object.entries(loaded || {})) {
    const ids = new Set(list.map((block) => block?.id));
    const added = (prev?.[page] || []).filter((block) => !ids.has(block?.id));
    next[page] = added.length ? [...list, ...added] : list;
  }
  return next;
}

/** Runs work once the next frame has painted, so each step shows before the next starts. */
function afterPaint(work, delay = 0) {
  let timer = 0;
  const frame = window.requestAnimationFrame(() => {
    timer = window.setTimeout(work, delay);
  });
  return () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}

/** Runs work when the browser is idle, so background tab loads never compete with the tab on screen. */
function whenIdle(work, timeout = 1500) {
  if (typeof window === "undefined") return undefined;
  if (typeof window.requestIdleCallback === "function") {
    const handle = window.requestIdleCallback(work, { timeout });
    return () => window.cancelIdleCallback(handle);
  }
  const timer = window.setTimeout(work, 200);
  return () => window.clearTimeout(timer);
}

/** A sheet still paging in is saved as a plain sheet, so a reload never shows a pull that already stopped. */
function settledBlocksByPage(blocksByPage) {
  if (!Object.values(blocksByPage || {}).some((list) => Array.isArray(list) && list.some((block) => block?.filling))) return blocksByPage;
  const out = {};
  for (const [page, list] of Object.entries(blocksByPage)) {
    out[page] = Array.isArray(list) && list.some((block) => block?.filling)
      ? list.map((block) => {
          if (!block?.filling) return block;
          const { filling: _filling, ...rest } = block;
          return rest;
        })
      : list;
  }
  return out;
}

function blocksForDocument(blocksByPage) {
  const blocks = {};
  for (const [page, list] of Object.entries(blocksByPage || {})) {
    if (!Array.isArray(list) || !list.length) continue;
    blocks[tabIdFromPage(page)] = list;
  }
  return blocks;
}

function dashboardDocKey(store) {
  return `lycheeWorkspaceDashboardDoc:v1:${store || "local"}`;
}

function readLocalDashboard(store) {
  if (typeof localStorage === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(dashboardDocKey(store)) || "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalDashboard(store, draft) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(dashboardDocKey(store), JSON.stringify(draft));
  } catch {
    // Private mode can block storage.
  }
}

/** `publishedDoc` shows a published page's content as given (read-only), instead of loading the signed-in user's project. */
export function WorkspaceCanvasProvider({ pageId, readOnly: readOnlyProp = false, publishedDoc = null, children }) {
  const readOnly = readOnlyProp || !!publishedDoc;
  const user = useUser();
  const ctx = useMyStateV2();
  const signedInRef = useRef("");
  if (user?.userId) signedInRef.current = String(user.userId);
  // A failed /api/user refresh reads as signed out. Switching to local storage then would blank every tab.
  // The landing demo never reads or writes a signed-in visitor's saved dashboard.
  const owner = ctx?.landingDemo
    ? "local"
    : user === undefined ? "" : user?.userId || signedInRef.current || "local";
  // The dashboard remounts the canvas per project, so the project scope is fixed for this mount.
  const projectScopeRef = useRef(null);
  if (projectScopeRef.current === null) projectScopeRef.current = workspaceProjectScope();
  const store = owner ? scopedLocalOwner(owner, projectScopeRef.current) : "";
  const storageKey = store ? canvasStorageKey(store, pageId) : "";
  const project = useWorkspaceProject();
  const projectRef = useRef(project);
  projectRef.current = project;
  // Fixed for this mount; the dashboard remounts the canvas to open another project.
  const projectIdRef = useRef(project?.id || "");
  if (!projectIdRef.current && project?.id) projectIdRef.current = project.id;
  const projectMissingRef = useRef(false);
  const [tool, setTool] = useState("select");
  const [handDown, setHandDown] = useState(false);
  const [blocksByPage, setBlocksByPage] = useState({});
  const [tables, setTables] = useState([]);
  const [ready, setReady] = useState(false);
  const [loadStage, setLoadStage] = useState("Loading dashboard");
  const [pendingTabs, setPendingTabs] = useState([]);
  const [prefetchOn, setPrefetchOn] = useState(false);
  const [tabRetryNonce, setTabRetryNonce] = useState(0);
  const loadEpochRef = useRef(0);
  const tabFetchRef = useRef(new Map());
  const tabFailuresRef = useRef(new Map());
  const [dashboardName, setDashboardName] = useState("Untitled");
  const [previewTabs, setPreviewTabs] = useState([]);
  const [previewActiveId, setPreviewActiveId] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [chartCreation, setChartCreation] = useState(null);
  const chartCreationRef = useRef(null);
  chartCreationRef.current = chartCreation;
  const [sheetRowFocus, setSheetRowFocus] = useState(null);
  const [renameId, setRenameId] = useState(null);
  const [runFeed, setRunFeed] = useState(null);
  const [replayReady, setReplayReady] = useState(false);
  const replayRunRef = useRef(null);
  const [tour, setTour] = useState(null);
  const blocks = blocksByPage[pageId] || [];
  const docIdRef = useRef("");
  const revisionRef = useRef(1);
  const dirtyRef = useRef(false);
  const dirtyPrimedRef = useRef(false);
  const saveConflictRef = useRef(false);
  /** A Jarvis chart write already saved on the server. The next block render must not look like a local edit. */
  const adoptCleanSaveRef = useRef(false);
  const saveBaseRef = useRef(createSaveBaseline());
  const removedTabsRef = useRef(new Set());
  const savingRef = useRef(null);
  const resaveRef = useRef(false);
  /** Fingerprint of a Save body that already 413'd / was refused as too large — never retry it. */
  const saveRejectSigRef = useRef("");
  const [saveNonce, setSaveNonce] = useState(0);
  const pendingSelectRef = useRef("");
  const pendingRevealRef = useRef("");
  const placedSheetIdRef = useRef("");
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const blocksByPageRef = useRef(blocksByPage);
  blocksByPageRef.current = blocksByPage;
  const commitLiveCells = useCallback((targetPageId, sheetId, cells, records, meta = {}) => {
    if (!targetPageId || !sheetId) return;
    const kept = Array.isArray(records) ? records : null;
    const datasetId = String(meta?.datasetId || "").trim();
    // Shared dataset path may commit without a full cells map — store owns the live tape.
    if (!cells && !kept && !datasetId) return;
    const rowCount = kept
      ? Math.max(kept.length, cells ? filledRowCount(cells) : 0)
      : datasetId
        ? Math.max(Number(liveTradeDatasetStore.selectCount(datasetId) || 0), cells ? filledRowCount(cells) : 0)
        : filledRowCount(cells || {});
    // Live ticks must not clobber saved history with a 50-row preview. Stop/hydrate
    // pass persistHistory and write a fresh store snapshot (browser cache retains full;
    // server caps stay in savedBlocksByPage).
    const persistHistory = Boolean(meta?.persistHistory);
    setBlocksByPage((prev) => {
      const list = prev[targetPageId] || [];
      const current = list.find((block) => block.id === sheetId);
      // Chart-only dashboards may receive Stop history onto the chart block.
      if (!current || (current.type !== "sheet" && !(current.type === "chart" && persistHistory))) return prev;
      const resolved = resolveLiveSheetRecords({
        existingRecords: current.records,
        incomingRecords: kept,
        datasetId,
        persistHistory,
      });
      const nextRecords =
        resolved.records !== undefined
          ? resolved.records
          : !datasetId && kept
            ? kept
            : undefined;
      return {
        ...prev,
        [targetPageId]: list.map((block) =>
          block.id === sheetId
            ? {
                ...block,
                ...(current.type === "sheet"
                  ? {
                      ...(cells ? { cells } : datasetId ? { cells: {} } : {}),
                      rowCount,
                    }
                  : {
                      rowCount,
                      table: block.table || "trades",
                      integrationId: block.integrationId || "kalshiLive",
                    }),
                ...(nextRecords !== undefined ? { records: nextRecords } : {}),
                ...(datasetId ? { datasetId } : {}),
                ...(() => {
                  if (current.type !== "sheet" || nextRecords === undefined) return {};
                  const recomputed = recomputeFunctionColumn({ ...current, records: nextRecords });
                  if (recomputed.records === nextRecords) return {};
                  return { records: recomputed.records, columns: recomputed.columns, rowCount: recomputed.rowCount };
                })(),
              }
            : block,
        ),
      };
    });
  }, []);
  const ownerScope = user?.userId || signedInRef.current || "local";
  const {
    realtimeById,
    startSheetRealtime: startSheetRealtimeSession,
    stopSheetRealtime: stopSheetRealtimeSession,
    stopPageRealtime,
  } = useSheetRealtime(blocksByPage, pageId, commitLiveCells, {
    ownerScope,
  });
  const stampSheetLive = useCallback((sheetId, live, explicitPageId) => {
    const raw = String(sheetId || "");
    const id = raw.includes(":") ? raw.slice(raw.lastIndexOf(":") + 1) : raw;
    if (!id) return;
    setBlocksByPage((prev) => {
      let page = explicitPageId || "";
      if (!page || !(prev[page] || []).some((block) => block.id === id)) {
        page = Object.keys(prev).find((key) => (prev[key] || []).some((block) => block.id === id)) || pageId;
      }
      const list = prev[page] || [];
      let changed = false;
      const next = list.map((block) => {
        if (block.id !== id || block.type !== "sheet") return block;
        if (Boolean(block.realtimeLive) === Boolean(live)) return block;
        changed = true;
        if (live) return { ...block, realtimeLive: true };
        const copy = { ...block };
        delete copy.realtimeLive;
        return copy;
      });
      return changed ? { ...prev, [page]: next } : prev;
    });
  }, [pageId]);
  const startSheetRealtime = useCallback((id, explicitPageId) => {
    startSheetRealtimeSession(id, explicitPageId);
    stampSheetLive(id, true, explicitPageId);
  }, [stampSheetLive, startSheetRealtimeSession]);
  const stopSheetRealtime = useCallback((id) => {
    stopSheetRealtimeSession(id);
    stampSheetLive(id, false);
  }, [stampSheetLive, stopSheetRealtimeSession]);
  const [realtimeModeByPage, setRealtimeModeByPage] = useState({});
  const realtimeModeRef = useRef(realtimeModeByPage);
  realtimeModeRef.current = realtimeModeByPage;
  const resumedLiveRef = useRef(new Set());
  useEffect(() => {
    if (!ready || readOnly) return;
    const livePages = [];
    for (const [page, list] of Object.entries(blocksByPage || {})) {
      for (const block of list || []) {
        if (block?.type !== "sheet" || !block.realtimeLive) continue;
        if (!realtimeTargetForBlock(block) || sheetMarketClosed(block)) continue;
        const key = realtimeSessionKey(page, block.id);
        if (resumedLiveRef.current.has(key)) continue;
        resumedLiveRef.current.add(key);
        livePages.push(page);
        if (!realtimeById?.[key]?.running) startSheetRealtime(block.id, page);
      }
    }
    if (livePages.length) {
      setRealtimeModeByPage((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const page of livePages) {
          if (next[page]) continue;
          next[page] = true;
          changed = true;
        }
        return changed ? next : prev;
      });
    }
  }, [blocksByPage, readOnly, ready, realtimeById, startSheetRealtime]);
  /** Post-Place dialog: which newly placed feeds should go live vs stay static. */
  const [realtimePlacePrompt, setRealtimePlacePrompt] = useState(null);
  const [chartLiveChoice, setChartLiveChoice] = useState(null);
  const [leavePrompt, setLeavePrompt] = useState(null);
  const leavePromptRef = useRef(null);
  leavePromptRef.current = leavePrompt;
  const [spotlightId, setSpotlightId] = useState(null);
  const [revealNonce, setRevealNonce] = useState(0);

  const tabs = Array.isArray(ctx?.workspaceStartTabs) ? ctx.workspaceStartTabs : [];
  const activeTabId = ctx?.activeWorkspaceStartTabId || "welcome";
  const welcomeRemoved = !!ctx?.welcomeTabRemoved;

  useEffect(() => {
    if (!publishedDoc) return;
    setDashboardName(String(publishedDoc.name || "").trim() || "Untitled");
    setPreviewTabs(Array.isArray(publishedDoc.tabs) ? publishedDoc.tabs : []);
    setPreviewActiveId(publishedDoc.active_tab_id || publishedDoc.tabs?.[0]?.id || "");
    setTables(Array.isArray(publishedDoc.tables) ? publishedDoc.tables : []);
    setBlocksByPage(blocksByPageFromDoc(publishedDoc));
    setReady(true);
  }, [publishedDoc]);

  // Initialize a newly created empty dashboard before the browser paints.
  const [useInitialLoadEffect] = useState(() =>
    !readOnly && getFreshDashboard(project?.id, user?.userId)?.document ? useLayoutEffect : useEffect,
  );
  useEffect(() => {
    if (readOnly || !projectIdRef.current) return undefined;
    return retainFreshDashboard(projectIdRef.current, "canvas");
  }, [readOnly]);

  useInitialLoadEffect(() => {
    if (publishedDoc || !owner) return undefined;
    if (owner === "local") {
      // Homepage `#demo` guests must not revive prior anonymous WorkspaceCanvas widgets.
      // DashBody also clears guest storage on mount; skip the localStorage read here either way.
      if (ctx?.landingDemo) {
        clearGuestDemoDashboardStorage(owner);
        void forgetOwnerSheetRecords(owner);
        setBlocksByPage((prev) => ((prev[pageId] || []).length ? prev : { ...prev, [pageId]: [] }));
        setReady(true);
        return undefined;
      }
      const loaded = readCanvasBlocks(storageKey);
      setBlocksByPage((prev) => ((prev[pageId] || []).length ? prev : { ...prev, [pageId]: loaded }));
      setReady(true);
      return undefined;
    }

    let cancel = false;
    setReady(false);
    setLoadStage("Loading dashboard");
    (async () => {
      const projectId = projectIdRef.current;
      const fresh = !readOnly ? getFreshDashboard(projectId, owner) : null;
      let loaded;
      try {
        if (fresh?.document) {
          loaded = { ok: true, data: JSON.parse(JSON.stringify(fresh.document)) };
        } else {
          const landingTab = loadWorkspaceStartTabs(owner).activeId || "welcome";
          loaded = readOnly
            ? await loadWorkspaceDashboardPreview({ project: projectId })
            : await loadCurrentWorkspaceDashboard(landingTab, { project: projectId });
        }
      } catch (error) {
        if (!cancel) failProjectLaunch({ projectId, message: "Could not load the dashboard. Check your connection and try again." });
        throw error;
      }
      if (cancel) return;
      if (!loaded.ok) {
        failProjectLaunch({ projectId, message: loaded.message || "Could not load the dashboard." });
      }
      setLoadStage("Reading saved layout");
      let doc = loaded.ok ? loaded.data : null;
      if (!readOnly && loaded.ok && !doc && projectId) {
        // Deleted, or not this account's. The project resolver sends the user to their files.
        projectMissingRef.current = true;
        setReady(true);
        return;
      }
      if (readOnly) {
        if (!doc) {
          setReady(true);
          return;
        }
        const nextBlocks = blocksByPageFromDoc(doc);
        docIdRef.current = String(doc._id || "");
        revisionRef.current = readDocumentRevision(doc);
        setDashboardName(String(doc.name || "").trim() || "Untitled");
        setPreviewTabs(Array.isArray(doc.tabs) ? doc.tabs : []);
        setPreviewActiveId(doc.active_tab_id || doc.tabs?.[0]?.id || "");
        setTables(Array.isArray(doc.tables) ? doc.tables : []);
        setBlocksByPage(nextBlocks);
        setReady(true);
        return;
      }
      if (loaded.ok && !doc) {
        const seeded = {
          name: "Untitled",
          active_tab_id: activeTabId,
          welcome_removed: welcomeRemoved,
          tabs: tabs.length ? tabs : [defaultStartTab()],
          blocks: collectLocalBlocks(store),
          tables: [],
          charts: [],
        };
        const created = await createWorkspaceDashboard(seeded);
        if (cancel) return;
        doc = created.ok ? created.data : null;
      }
      if (!doc) {
        const localDoc = readLocalDashboard(store);
        const blocks = localDoc?.blocks && Object.keys(localDoc.blocks).length ? localDoc.blocks : collectLocalBlocks(store);
        doc = {
          name: localDoc?.name || "Untitled",
          active_tab_id: localDoc?.active_tab_id || activeTabId,
          welcome_removed: localDoc?.welcome_removed || welcomeRemoved,
          tabs: localDoc?.tabs?.length ? localDoc.tabs : tabs,
          blocks,
          tables: Array.isArray(localDoc?.tables) ? localDoc.tables : [],
          charts: [],
        };
      }
      const nextBlocks = blocksByPageFromDoc(doc);
      const nextTables = Array.isArray(doc.tables) ? doc.tables : [];
      docIdRef.current = String(doc._id || "");
      revisionRef.current = readDocumentRevision(doc);
      saveConflictRef.current = false;
      if (doc._id) {
        projectIdRef.current = String(doc._id);
        projectRef.current?.adopt?.(doc);
      }
      setDashboardName(String(doc.name || "").trim() || "Untitled");
      const serverPending = Array.isArray(doc.pending_tabs) ? doc.pending_tabs.filter(Boolean) : [];
      const listedTabs = new Set((Array.isArray(doc.tabs) ? doc.tabs : []).map((tab) => tab?.id).filter(Boolean));
      const savedTabIds = [...new Set([...Object.keys(doc.blocks || {}), ...serverPending])];
      // Blocks under a tab id the tab bar no longer lists belong to a deleted tab.
      // A lone default tab beside many saved ones looks like a lost tab list, so nothing is removed then.
      const lostTabList = listedTabs.size <= 1 && savedTabIds.length > 1;
      const orphanTabs = lostTabList ? [] : savedTabIds.filter((id) => !listedTabs.has(id));
      let pendingNow = serverPending.filter((id) => !orphanTabs.includes(id));
      const base = createSaveBaseline();
      if (doc._id) {
        rememberMeta(base, {
          name: String(doc.name || "").trim().slice(0, 120) || "Untitled",
          active_tab_id: doc.active_tab_id,
          welcome_removed: !!doc.welcome_removed,
          tabs: doc.tabs,
        });
        rememberLoadedTabs(base, nextBlocks, savedBlocksByPage(nextBlocks).blocksByPage);
        rememberServerTabs(base, serverPending);
        rememberTables(base, nextTables);
      }
      saveBaseRef.current = base;
      removedTabsRef.current = new Set(orphanTabs);
      for (const id of orphanTabs) delete nextBlocks[pageIdForTab(id)];
      const previousLocal = readLocalDashboard(store);
      const localBlocks = { ...(previousLocal?.blocks || {}), ...(doc.blocks || {}) };
      for (const tabId of pendingNow) {
        if (previousLocal?.blocks?.[tabId]) localBlocks[tabId] = previousLocal.blocks[tabId];
      }
      for (const tabId of orphanTabs) delete localBlocks[tabId];
      const shown = retireWelcomeTab({
        tabs: Array.isArray(doc.tabs) ? doc.tabs : [],
        activeId: doc.active_tab_id,
        welcomeRemoved: !!doc.welcome_removed,
        keepWelcome: !!nextBlocks[pageIdForTab(WELCOME_START_TAB_ID)]?.length || pendingNow.includes(WELCOME_START_TAB_ID),
      });
      if (shown.tabs.length) {
        const shownActive = shown.tabs.some((tab) => tab.id === shown.activeId) ? shown.activeId : shown.tabs[0].id;
        ctx?.setWorkspaceStartTabs?.(shown.tabs);
        ctx?.setWelcomeTabRemoved?.(shown.welcomeRemoved);
        ctx?.setActiveWorkspaceStartTabId?.(shownActive);
        saveWorkspaceStartTabs(owner, {
          tabs: shown.tabs,
          welcomeRemoved: shown.welcomeRemoved,
          activeId: shownActive,
        });
      }
      // The first response follows the tab this browser had open, which is often not the saved tab.
      // Load that saved tab before the canvas is marked ready, so sheets are not replaced by an empty board.
      const openingTab = shown.tabs.some((tab) => tab.id === shown.activeId) ? shown.activeId : shown.tabs[0]?.id;
      if (!readOnly && openingTab && pendingNow.includes(openingTab)) {
        setLoadStage("Loading sheets");
        try {
          const part = await loadCurrentWorkspaceDashboard(openingTab, { blocksOnly: true, project: projectId });
          if (cancel) return;
          if (part.ok && part.data) {
            const loadedPages = blocksByPageFromDoc(part.data);
            Object.assign(nextBlocks, loadedPages);
            rememberLoadedTabs(saveBaseRef.current, loadedPages, savedBlocksByPage(loadedPages).blocksByPage);
            pendingNow = pendingNow.filter((id) => id !== openingTab);
            for (const [page, list] of Object.entries(loadedPages)) {
              if (Array.isArray(list)) localBlocks[tabIdFromPage(page)] = list;
            }
          }
        } catch {
          // The pending-tab loader retries this tab after the canvas opens.
        }
      }
      writeLocalDashboard(store, {
        name: doc.name,
        active_tab_id: shown.activeId,
        welcome_removed: shown.welcomeRemoved,
        tabs: shown.tabs,
        blocks: localBlocks,
        tables: nextTables,
        charts: [],
      });
      setTables(nextTables);
      setBlocksByPage((prev) => {
        const merged = { ...nextBlocks };
        const orphanPages = new Set(orphanTabs.map(pageIdForTab));
        for (const [page, list] of Object.entries(prev || {})) {
          if ((list || []).length && !orphanPages.has(page)) merged[page] = list;
        }
        return merged;
      });
      const pending = pendingNow;
      setPendingTabs(pending);
      setReady(true);
    })();
    return () => {
      cancel = true;
      loadEpochRef.current += 1;
      tabFetchRef.current.clear();
      tabFailuresRef.current.clear();
      setPrefetchOn(false);
    };
    // Load once per signed-in user. Tab edits after that are saved by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner]);

  // A tab stays pending until its blocks arrive. Saving treats every non-pending tab as loaded,
  // so marking a failed tab as loaded would erase it on the server.
  const fetchPendingTab = useCallback((tabId) => {
    const inflight = tabFetchRef.current;
    if (!tabId || inflight.has(tabId)) return;
    const epoch = loadEpochRef.current;
    const run = loadCurrentWorkspaceDashboard(tabId, { blocksOnly: true, project: projectIdRef.current })
      .catch(() => ({ ok: false }))
      .then((part) => {
        if (epoch !== loadEpochRef.current) return;
        if (!part.ok || !part.data) {
          const failures = (tabFailuresRef.current.get(tabId) || 0) + 1;
          tabFailuresRef.current.set(tabId, failures);
          window.setTimeout(() => setTabRetryNonce((n) => n + 1), Math.min(30000, 1500 * 2 ** failures));
          return;
        }
        tabFailuresRef.current.delete(tabId);
        if (!removedTabsRef.current.has(tabId)) {
          const loadedPages = blocksByPageFromDoc(part.data);
          rememberLoadedTabs(saveBaseRef.current, loadedPages, savedBlocksByPage(loadedPages).blocksByPage);
          setBlocksByPage((prev) => mergeLoadedTabs(prev, loadedPages));
        }
        setPendingTabs((current) => current.filter((id) => id !== tabId));
      })
      .finally(() => {
        if (tabFetchRef.current.get(tabId) === run) tabFetchRef.current.delete(tabId);
      });
    inflight.set(tabId, run);
  }, []);

  const viewedTabId = tabIdFromPage(pageId);
  const launchTerminalTab = tabs.find((tab) => tab.id === viewedTabId);
  const launchTerminalPending =
    !!launchTerminalTab?.terminal &&
    !launchTerminalTab.terminalLayout?.edited &&
    !(blocksByPage[pageId] || []).length;
  useProjectLaunchReady({
    ready: !!project?.id && !publishedDoc && ready && !pendingTabs.includes(viewedTabId) && !launchTerminalPending && !projectMissingRef.current,
    projectId: project?.id || "",
    path: "/dashboard",
    part: "main",
    requiredKey: ctx?.viewing === "integrations" ? "main,integrations" : "main",
  });
  const freshProjectId = !readOnly && !publishedDoc ? project?.id || "" : "";
  useEffect(() => {
    if (!ready || !freshProjectId) return undefined;
    const fresh = getFreshDashboard(freshProjectId);
    if (!fresh || fresh.started) return undefined;
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        window.setTimeout(() => startFreshDashboardChecks(freshProjectId), 0);
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [freshProjectId, ready]);

  const freshHasContent = Object.values(blocksByPage || {}).some((list) => Array.isArray(list) && list.length > 0);
  const freshTabsChanged =
    tabs.length > 1 || (tabs.length === 1 && tabs[0]?.id !== WELCOME_START_TAB_ID);
  useEffect(() => {
    if (!ready || !freshProjectId) return;
    if (freshHasContent || freshTabsChanged || (ctx?.viewing && ctx.viewing !== "welcome")) {
      noteFreshDashboardActivity(freshProjectId);
    }
  }, [ctx?.viewing, freshHasContent, freshProjectId, freshTabsChanged, ready]);

  useEffect(() => {
    if (readOnly || !ready || !pendingTabs.includes(viewedTabId)) return;
    fetchPendingTab(viewedTabId);
  }, [fetchPendingTab, pendingTabs, readOnly, ready, tabRetryNonce, viewedTabId]);

  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;
  const markTabSettled = useCallback((settledPageId) => {
    if (settledPageId === pageIdRef.current) setPrefetchOn(true);
  }, []);

  const viewedEmpty = !(blocksByPage[pageId] || []).length && !pendingTabs.includes(viewedTabId);
  useEffect(() => {
    if (readOnly || !ready || prefetchOn) return undefined;
    if (viewedEmpty) {
      setPrefetchOn(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setPrefetchOn(true), 6000);
    return () => window.clearTimeout(timer);
  }, [prefetchOn, readOnly, ready, viewedEmpty]);

  useEffect(() => {
    if (readOnly || !ready || !prefetchOn || !pendingTabs.length) return undefined;
    if (pendingTabs.includes(viewedTabId)) return undefined;
    if (pendingTabs.some((id) => tabFetchRef.current.has(id))) return undefined;
    const order = tabs.map((tab) => tab.id);
    const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
    const next = pendingTabs
      .filter((id) => !tabFailuresRef.current.has(id))
      .sort((a, b) => rank(a) - rank(b))[0] || pendingTabs.find((id) => tabFailuresRef.current.has(id));
    if (!next) return undefined;
    return whenIdle(() => fetchPendingTab(next));
  }, [fetchPendingTab, pendingTabs, prefetchOn, readOnly, ready, tabRetryNonce, tabs, viewedTabId]);

  const liveRef = useRef(null);
  liveRef.current = { readOnly, ready, owner, store, tabs, activeTabId, welcomeRemoved, dashboardName, blocksByPage, tables, pendingTabs };
  const backupAtRef = useRef(0);

  /** One save at a time. Edits made while a save is out go in the next one. */
  const flushSave = useCallback(({ keepalive = false } = {}) => {
    const live = liveRef.current;
    if (!live || live.readOnly || !live.ready || !live.owner || live.owner === "local" || !live.tabs.length || projectMissingRef.current) {
      return Promise.resolve({ ok: true });
    }
    if (savingRef.current) {
      resaveRef.current = true;
      return savingRef.current;
    }
    const finish = (result) => {
      savingRef.current = null;
      // Never auto-retry a 413 / too-large body — that re-stringifies the same multi-MB
      // payload on a timer and freezes Chrome. Wait for the document to change instead.
      if (!result.ok && !(result.tooLarge || result.status === 413 || result.reason === "payload_too_large")) {
        window.setTimeout(() => setSaveNonce((n) => n + 1), 5000);
      } else if (result.ok && resaveRef.current) {
        resaveRef.current = false;
        setSaveNonce((n) => n + 1);
      }
      return result;
    };
    const cacheFail = (err) => ({
      ok: false,
      cacheOk: false,
      partial: Boolean(err?.partial),
      failed: Number(err?.failed) || 0,
      committed: Number(err?.committed) || 0,
      reason: err?.partial ? "cache_partial" : "cache_failed",
    });
    const rejectTooLarge = (bytes, sig) => {
      if (sig) saveRejectSigRef.current = sig;
      return {
        ok: false,
        cacheOk: true,
        tooLarge: true,
        status: 413,
        bytes,
        reason: "payload_too_large",
        unsaved: true,
      };
    };
    if (!docIdRef.current) {
      const seeded = settledBlocksByPage(live.blocksByPage);
      const seededSaved = savedBlocksByPage(seeded);
      const createBlocks = blocksForDocument(seededSaved.blocksByPage);
      if (live.pendingTabs?.length) {
        const previous = readLocalDashboard(live.store);
        for (const tabId of live.pendingTabs) {
          if (previous?.blocks?.[tabId]) createBlocks[tabId] = previous.blocks[tabId];
        }
      }
      const rawDraft = {
        ...metaFromLive(live),
        blocks: createBlocks,
        tables: savedTables(live.tables, live.blocksByPage),
        charts: [],
      };
      const draftCap = capSaveRequestBody(rawDraft, {
        maxBytes: SAVE_REQUEST_MAX_BYTES,
        originalBlocks: blocksForDocument(seeded),
      });
      const createTrimmed = seededSaved.trimmed.concat(
        (draftCap.trimmed || []).map(({ pageId, block }) => ({
          pageId: String(pageId || "").startsWith("welcome:") ? pageId : pageIdForTab(pageId),
          block,
        })),
      );
      const createBytes = Number(draftCap.bytes) || utf8JsonBytes(draftCap.body);
      const createSig = `${createBytes}:${Object.keys(draftCap.body?.blocks || {}).join(",")}`;
      const run = commitSheetRecords(live.owner, createTrimmed)
        .then(() => {
          // Full tape is in IndexedDB; do not POST a body that is still ≥ 4MB.
          if (draftCap.tooLarge || createBytes >= SAVE_REQUEST_MAX_BYTES) {
            return rejectTooLarge(createBytes, createSig);
          }
          if (saveRejectSigRef.current && saveRejectSigRef.current === createSig) {
            return rejectTooLarge(createBytes, createSig);
          }
          return createWorkspaceDashboard(draftCap.body, { project: projectIdRef.current });
        })
        .then((created) => {
          if (created?.reason === "payload_too_large") return created;
          if (created?.tooLarge || created?.status === 413) {
            return rejectTooLarge(created.bytes || createBytes, createSig);
          }
          if (!created.ok || !created.data?._id) {
            return { ok: false, cacheOk: true, status: created.status, tooLarge: Boolean(created.tooLarge) };
          }
          docIdRef.current = String(created.data._id);
          revisionRef.current = readDocumentRevision(created.data);
          saveConflictRef.current = false;
          projectIdRef.current = docIdRef.current;
          projectRef.current?.adopt?.(created.data);
          saveBaseRef.current = createSaveBaseline();
          saveRejectSigRef.current = "";
          resaveRef.current = true;
          return { ok: true, cacheOk: true, bytes: created.bytes || createBytes };
        })
        .catch((err) => (err?.cacheOk === false || err?.code === "IDB_FORCE_FAIL" || /IndexedDB/i.test(String(err?.message || "")) ? cacheFail(err) : { ok: false }))
        .then(finish);
      savingRef.current = run;
      return run;
    }
    const settled = settledBlocksByPage(live.blocksByPage);
    const saved = savedBlocksByPage(settled);
    const base = saveBaseRef.current;
    const built = buildSavePatch(base, {
      meta: metaFromLive(live),
      tabIds: live.tabs.map((tab) => tab.id),
      blocksByPage: settled,
      savedBlocks: saved.blocksByPage,
      tables: live.tables,
      savedTableList: savedTables(live.tables, live.blocksByPage),
      pendingTabs: live.pendingTabs,
      removedTabs: removedTabsRef.current,
    });
    /** @type {{ pageId: string, block: object }[]} */
    let patchTrimmed = saved.trimmed;
    let result = built;
    /** @type {{ tooLarge?: boolean, bytes?: number } | null} */
    let patchCapMeta = null;
    if (built.patch) {
      const patchCap = capSaveRequestBody(built.patch, {
        maxBytes: SAVE_REQUEST_MAX_BYTES,
        originalBlocks: blocksForDocument(settled),
      });
      const finalPatch = patchCap.body;
      patchCapMeta = { tooLarge: Boolean(patchCap.tooLarge), bytes: Number(patchCap.bytes) || utf8JsonBytes(finalPatch) };
      const priorCommit = built.commit;
      result = {
        patch: finalPatch,
        removedTabs: built.removedTabs,
        commit: () => {
          priorCommit();
          // Baseline signatures must match the capped payload we actually sent.
          if (finalPatch?.blocks && typeof finalPatch.blocks === "object") {
            for (const [tabId, list] of Object.entries(finalPatch.blocks)) {
              base.sigs.set(tabId, JSON.stringify(list));
            }
          }
        },
      };
      patchTrimmed = saved.trimmed.concat(
        (patchCap.trimmed || []).map(({ pageId, block }) => ({
          pageId: String(pageId || "").startsWith("welcome:") ? pageId : pageIdForTab(pageId),
          block,
        })),
      );
    }
    // Browser cache must finish before Save reports success (chart-only + sheet).
    const run = commitSheetRecords(live.owner, patchTrimmed)
      .then(() => {
        if (!result.patch) {
          for (const id of result.removedTabs) removedTabsRef.current.delete(id);
          // A save with nothing left to write is still a completed save. Leaving dirty set keeps the Unsaved edits chip and the command readback dirty.
          if (liveDocumentMatchesSave(saveBaseRef.current, liveRef.current, removedTabsRef.current)) {
            dirtyRef.current = false;
          }
          return { ok: true, cacheOk: true };
        }
        const patchBytes = Number(patchCapMeta?.bytes) || utf8JsonBytes(result.patch);
        const patchSig = `${patchBytes}:${Object.keys(result.patch?.blocks || {}).sort().join(",")}:${result.patch?.meta?.active_tab_id || ""}`;
        // Keep last good server snapshot: do not PATCH, do not commit() baseline.
        if (patchCapMeta?.tooLarge || patchBytes >= SAVE_REQUEST_MAX_BYTES) {
          return rejectTooLarge(patchBytes, patchSig);
        }
        if (saveRejectSigRef.current && saveRejectSigRef.current === patchSig) {
          return rejectTooLarge(patchBytes, patchSig);
        }
        const small = keepalive && patchBytes < 60000;
        discardFreshDocument(docIdRef.current);
        noteFreshDashboardActivity(docIdRef.current);
        if (saveConflictRef.current) {
          return { ok: false, cacheOk: true, status: 409, conflict: true };
        }
        return patchWorkspaceDashboard(docIdRef.current, result.patch, {
          keepalive: small,
          expectedRevision: revisionRef.current,
        }).then(async (response) => {
          if (response?.tooLarge || response?.status === 413) {
            // Do not mark saved; do not advance baseline; remember this body so we never resend it.
            return rejectTooLarge(response.bytes || patchBytes, patchSig);
          }
          if (response?.conflict || response?.status === 409) {
            const serverRevision = readDocumentRevision({ document_revision: response.documentRevision });
            // A Jarvis command can save first. If this page already adopted that revision, the stale save lost the race and must not lock later saves.
            if (response.documentRevision != null && revisionRef.current === serverRevision) {
              saveConflictRef.current = false;
              return { ok: true, cacheOk: true, adopted: true };
            }
            const tabId = tabIdFromPage(pageIdRef.current);
            try {
              const latest = await loadCurrentWorkspaceDashboard(tabId, { blocksOnly: true, project: projectIdRef.current });
              if (latest.ok && latest.data) {
                const loadedPages = blocksByPageFromDoc(latest.data);
                const dirty = dirtyRef.current;
                setBlocksByPage((prev) => {
                  const next = { ...prev };
                  for (const [page, list] of Object.entries(loadedPages)) {
                    const local = Array.isArray(next[page]) ? [...next[page]] : [];
                    const localIds = new Set(local.map((block) => block.id));
                    for (const block of list || []) {
                      if (!block?.id || localIds.has(block.id)) continue;
                      local.push(block);
                      localIds.add(block.id);
                    }
                    if (!dirty) next[page] = Array.isArray(list) && list.length >= local.length ? list : local;
                    else {
                      next[page] = local.map((block) => {
                        const server = (list || []).find((row) => row?.id === block.id);
                        if (!server) return block;
                        return {
                          ...block,
                          x: server.x,
                          y: server.y,
                          w: server.w,
                          h: server.h,
                          body: server.body ?? block.body,
                          title: server.title ?? block.title,
                          textVariant: server.textVariant ?? block.textVariant,
                          textTheme: server.textTheme ?? block.textTheme,
                          ...(server.type === "sheet" ? { columns: server.columns } : {}),
                          ...(server.type === "chart" ? { chartDesign: server.chartDesign, chartView: server.chartView } : {}),
                        };
                      });
                    }
                  }
                  return next;
                });
                if (response.documentRevision != null) revisionRef.current = serverRevision;
                else if (latest.data.document_revision != null) revisionRef.current = readDocumentRevision(latest.data);
                saveConflictRef.current = false;
                adoptCleanSaveRef.current = !dirty;
                return { ok: true, cacheOk: true, adopted: true };
              }
            } catch {
              // Fall through to the conflict lock if the newer document cannot be read.
            }
            saveConflictRef.current = true;
            toast.error("This project changed since it was loaded. Reload to keep the newer save.");
            return { ok: false, cacheOk: true, status: 409, conflict: true };
          }
          if (!response.ok) {
            return { ok: false, cacheOk: true, status: response.status, tooLarge: Boolean(response.tooLarge) };
          }
          if (response.data?.document_revision != null) revisionRef.current = readDocumentRevision(response.data);
          dirtyRef.current = false;
          if (saveBaseRef.current === base) result.commit();
          saveRejectSigRef.current = "";
          for (const id of result.removedTabs) removedTabsRef.current.delete(id);
          const dropped = new Set(response.data?.removed_tables || []);
          if (dropped.size) {
            for (const id of dropped) {
              base.tables.delete(id);
              base.tableSigs.delete(id);
            }
            setTables((prev) => prev.filter((table) => !dropped.has(table.id)));
          }
          if (Date.now() - backupAtRef.current > 30000) {
            backupAtRef.current = Date.now();
            whenIdle(() => writeLocalDashboard(live.store, draftFromLive(liveRef.current)), 5000);
          }
          return { ok: true, cacheOk: true, bytes: response.bytes || patchBytes };
        });
      })
      .catch((err) => cacheFail(err))
      .then(finish);
    savingRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    if (readOnly || !ready || !owner || owner === "local") return undefined;
    // Disposable / harness only: `?disableAutosave=1` or `window.__lycheeDisableAutosave`
    // isolates Place/Live long tasks from Save (never set in production UX).
    try {
      if (typeof window !== "undefined") {
        if (window.__lycheeDisableAutosave) return undefined;
        if (new URLSearchParams(window.location.search).get("disableAutosave") === "1") return undefined;
      }
    } catch {
      // Ignore URL parse failures; keep normal autosave.
    }
    const timer = window.setTimeout(() => {
      void flushSave();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [activeTabId, blocksByPage, dashboardName, flushSave, owner, readOnly, ready, saveNonce, tables, tabs, welcomeRemoved]);

  useEffect(() => {
    if (!ready) return undefined;
    if (!dirtyPrimedRef.current) {
      dirtyPrimedRef.current = true;
      dirtyRef.current = false;
      return undefined;
    }
    if (adoptCleanSaveRef.current) {
      adoptCleanSaveRef.current = false;
      const live = liveRef.current;
      const base = saveBaseRef.current;
      if (base && live?.blocksByPage) {
        rememberLoadedTabs(base, live.blocksByPage, savedBlocksByPage(live.blocksByPage).blocksByPage);
      }
      dirtyRef.current = false;
      return undefined;
    }
    dirtyRef.current = true;
    return undefined;
  }, [blocksByPage, dashboardName, tables, tabs, ready]);

  // Live sheets change every tick, so the tab's local copy is written when the browser is idle.
  // A write still waiting when the tab changes or the page closes goes out first.
  const localWriteRef = useRef(null);
  useEffect(() => {
    // Guest demo stays in-memory only so a later #demo visit cannot load old Trades widgets.
    if (readOnly || !ready || !storageKey || ctx?.landingDemo) return undefined;
    const previous = localWriteRef.current;
    if (previous && previous.key !== storageKey) previous.run();
    const write = {
      key: storageKey,
      run: () => {
        if (localWriteRef.current === write) localWriteRef.current = null;
        const saved = savedBlocksByPage({ [pageId]: blocks });
        rememberSheetRecords(owner, saved.trimmed);
        try {
          localStorage.setItem(storageKey, JSON.stringify(saved.blocksByPage[pageId] || []));
        } catch {
          // The full dashboard document is the copy that survives a reload.
        }
      },
    };
    localWriteRef.current = write;
    let cancelIdle;
    const timer = window.setTimeout(() => {
      cancelIdle = whenIdle(write.run, 3000);
    }, 600);
    return () => {
      window.clearTimeout(timer);
      cancelIdle?.();
    };
  }, [blocks, ctx?.landingDemo, owner, pageId, readOnly, ready, storageKey]);
  useEffect(() => {
    if (ctx?.landingDemo) return undefined;
    const flush = () => localWriteRef.current?.run();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [ctx?.landingDemo]);

  // Full rows come back only for the tab on screen; a tab loaded in the background keeps its saved rows until opened.
  const restoredRef = useRef(new Set());
  const hydratedDatasetRef = useRef(new Set());
  useEffect(() => {
    if (!ready || !owner) return;
    const page = pageId;
    const list = blocksByPage[page];
    for (const block of Array.isArray(list) ? list : []) {
      // Reload: register saved datasetId into the fresh in-memory store before chart bind.
      const datasetId = String(block?.datasetId || "").trim();
      if (datasetId && (block?.type === "sheet" || block?.type === "chart")) {
        const rowN = Array.isArray(block.records) ? block.records.length : 0;
        const mark = `${datasetId}:${rowN}`;
        if (!hydratedDatasetRef.current.has(mark)) {
          hydratedDatasetRef.current.add(mark);
          hydrateLiveTradeDatasetFromSaved(liveTradeDatasetStore, datasetId, block);
        }
      }
      // Sheets and chart-only history blocks restore from IndexedDB when save was capped.
      // Charts may arrive with rowCount but no records (legacy docs) — still try IDB.
      if (block?.type !== "sheet" && block?.type !== "chart") continue;
      const savedLen = Array.isArray(block.records) ? block.records.length : 0;
      if (!(Number(block.rowCount) > savedLen)) continue;
      const mark = `${page}:${block.id}:${block.pulledAt || 0}`;
      if (restoredRef.current.has(mark)) continue;
      restoredRef.current.add(mark);
      void restoreSheetRecords(owner, page, block).then((records) => {
        if (!records) return;
        const ds = String(block.datasetId || "").trim();
        if (ds) hydrateLiveTradeDatasetFromSaved(liveTradeDatasetStore, ds, { ...block, records });
        startTransition(() => setBlocksByPage((prev) => {
          const current = prev[page];
          if (!Array.isArray(current)) return prev;
          let hit = false;
          const next = current.map((item) => {
            if (item.id !== block.id || (item.pulledAt || 0) !== (block.pulledAt || 0)) return item;
            const curLen = Array.isArray(item.records) ? item.records.length : 0;
            if (curLen >= records.length) return item;
            hit = true;
            return { ...item, records };
          });
          return hit ? { ...prev, [page]: next } : prev;
        }));
      });
    }
  }, [blocksByPage, owner, pageId, ready]);

  // Dev-only e2e harness (?pr1aReloadTest=1). Dynamic import keeps it out of production builds.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return undefined;
    if (typeof window === "undefined" || readOnly || !ready) return undefined;
    let cancelled = false;
    let cleanup = () => {};
    void import("@/components/dashboardComposer/pr1aDashboardTestHarness").then((mod) => {
      if (cancelled) return;
      cleanup =
        mod.installPr1aDashboardTest({
          pageId,
          owner,
          store,
          storageKey,
          dashboardName,
          blocksByPageRef,
          setBlocksByPage,
          setSaveNonce,
          startSheetRealtime,
          stopSheetRealtime,
          readLocalDashboard,
          writeLocalDashboard,
        }) || (() => {});
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [dashboardName, owner, pageId, readOnly, ready, startSheetRealtime, stopSheetRealtime, storageKey, store]);

  useEffect(() => {
    if (!ready) return;
    const now = Date.now();
    setBlocksByPage((prev) => {
      let changed = false;
      const next = {};
      for (const [page, list] of Object.entries(prev || {})) {
        if (!Array.isArray(list)) {
          next[page] = list;
          continue;
        }
        next[page] = list.map((block) => {
          if (block?.type !== "sheet" || block.source !== "integration-run" || block.pulledAt) return block;
          changed = true;
          return { ...block, pulledAt: now };
        });
      }
      return changed ? next : prev;
    });
  }, [ready]);

  useEffect(() => {
    if (!ready || user === undefined) return undefined;
    const cap = getHistoricalPullRowLimit(user, { isDemo: !!(ctx?.landingDemo || ctx?.isDemo) });
    for (const block of blocks) {
      if (!repullsTradeSheet(block) || !block.columns?.length) continue;
      const ticker = tradeTickerFromBlock(block);
      const limit = block.pull?.limit || cap;
      const recipe = block.pull?.recipe || "";
      ensureFullTradeSheet(block.id, ticker, block.columns, limit, owner, { recipe }).then((sheet) => {
        if (sheet?.status !== "ready") return;
        setBlocksByPage((prev) => {
          const list = prev[pageId] || [];
          const current = list.find((item) => item.id === block.id);
          if (!current) return prev;
          const pull = { lake: "kalshi", table: "trades", ticker, limit, ...(recipe ? { recipe } : {}) };
          if (current.rowCount === sheet.rowCount && current.pull?.ticker === ticker && current.pull?.limit === limit) return prev;
          return {
            ...prev,
            [pageId]: list.map((item) => (item.id === block.id ? { ...item, rowCount: sheet.rowCount, pull } : item)),
          };
        });
      });
    }
    return undefined;
  }, [blocks, ctx?.isDemo, ctx?.landingDemo, pageId, ready, user]);

  useEffect(() => {
    if (readOnly) return undefined;
    const flush = () => {
      if (!docIdRef.current) return;
      void flushSave({ keepalive: true });
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [flushSave, readOnly]);

  // Leaving for the projects view, or opening another project, unmounts the canvas before the debounced save fires.
  useEffect(() => () => {
    if (docIdRef.current) void flushSave({ keepalive: true });
  }, [flushSave]);

  const updateBlock = useCallback(
    (id, patch) => {
      setBlocksByPage((prev) => {
        const list = prev[pageId] || [];
        const next = list.map((block) => (block.id === id ? { ...block, ...patch } : block));
        const geometry = ["x", "y", "w", "h"].some((key) => Object.prototype.hasOwnProperty.call(patch || {}, key));
        return { ...prev, [pageId]: geometry ? separateOverlaps(next) : next };
      });
    },
    [pageId],
  );

  const getLiveBlock = useCallback((id) => {
    const page = pageIdRef.current;
    return (liveRef.current?.blocksByPage?.[page] || []).find((block) => block.id === id) || null;
  }, []);

  /** Apply a chart patch the server already saved, and move this page onto that revision. */
  const applyPersistedChartPatch = useCallback(
    (id, patch, revision) => {
      const page = pageIdRef.current;
      const wasDirty = dirtyRef.current;
      const cleanBefore = liveDocumentMatchesSave(saveBaseRef.current, liveRef.current, removedTabsRef.current);
      const applied = applyPersistedChartPatchState(
        {
          pageId: page,
          blocksByPage: liveRef.current?.blocksByPage || {},
          revision: revisionRef.current,
          dirty: wasDirty,
          cleanBefore,
        },
        id,
        patch,
        revision,
      );
      if (!applied.ok) return { ok: false, error: applied.error };
      const nextBlocks = applied.state.blocksByPage;
      liveRef.current = { ...liveRef.current, blocksByPage: nextBlocks };
      setBlocksByPage(nextBlocks);
      if (revision != null && revision !== "") {
        revisionRef.current = applied.state.revision;
        saveConflictRef.current = false;
        // Adopted revision is clean when the page was already saved. A stale dirty flag must not keep the readback or chip dirty.
        if (applied.state.adoptClean) {
          const base = saveBaseRef.current;
          if (base) rememberLoadedTabs(base, nextBlocks, savedBlocksByPage(nextBlocks).blocksByPage);
          adoptCleanSaveRef.current = true;
          dirtyRef.current = false;
        }
      }
      return { ok: true };
    },
    [],
  );

  const mergeMissingServerBlocks = useCallback(async (tabId) => {
    if (!tabId || !projectIdRef.current) return;
    const latest = await loadCurrentWorkspaceDashboard(tabId, { blocksOnly: false, project: projectIdRef.current });
    if (!latest.ok || !latest.data) return;
    if (Array.isArray(latest.data.tabs) && latest.data.tabs.length) {
      ctx?.setWorkspaceStartTabs?.(latest.data.tabs);
    }
    const loadedPages = blocksByPageFromDoc(latest.data);
    const page = pageIdForTab(tabId);
    const serverList = loadedPages[page] || latest.data.blocks?.[tabId] || [];
    const local = Array.isArray(blocksByPageRef.current?.[page]) ? [...blocksByPageRef.current[page]] : [];
    const localIds = new Set(local.map((block) => block.id));
    let changed = false;
    const dirty = dirtyRef.current;
    for (const block of serverList) {
      if (!block?.id) continue;
      if (!localIds.has(block.id)) {
        local.push(block);
        localIds.add(block.id);
        changed = true;
        continue;
      }
      const index = local.findIndex((item) => item.id === block.id);
      if (index < 0) continue;
      const current = local[index];
      if (dirty && current.type === "sheet") {
        const columnsChanged = JSON.stringify(current.columns || null) !== JSON.stringify(block.columns || null);
        if (columnsChanged) {
          local[index] = { ...current, columns: block.columns, w: block.w, h: block.h };
          changed = true;
        }
        continue;
      }
      if (dirty && current.type === "chart") {
        const designChanged = JSON.stringify(current.chartDesign || null) !== JSON.stringify(block.chartDesign || null);
        if (designChanged) {
          local[index] = { ...current, chartDesign: block.chartDesign, chartView: block.chartView, w: block.w, h: block.h };
          changed = true;
        }
        continue;
      }
      if (dirty && current.type === "text") {
        local[index] = {
          ...current,
          x: block.x,
          y: block.y,
          w: block.w,
          h: block.h,
          body: block.body,
          title: block.title,
          textVariant: block.textVariant,
          textTheme: block.textTheme,
        };
        changed = true;
        continue;
      }
      if (dirty) continue;
      const presentationChanged =
        current.x !== block.x ||
        current.y !== block.y ||
        current.w !== block.w ||
        current.h !== block.h ||
        current.body !== block.body ||
        current.title !== block.title ||
        current.textVariant !== block.textVariant ||
        JSON.stringify(current.textTheme || null) !== JSON.stringify(block.textTheme || null) ||
        JSON.stringify(current.columns || null) !== JSON.stringify(block.columns || null) ||
        JSON.stringify(current.chartDesign || null) !== JSON.stringify(block.chartDesign || null) ||
        current.chartView !== block.chartView;
      if (!presentationChanged) continue;
      local[index] = {
        ...current,
        x: block.x,
        y: block.y,
        w: block.w,
        h: block.h,
        body: block.body,
        title: block.title,
        textVariant: block.textVariant,
        textTheme: block.textTheme,
        ...(block.type === "sheet"
          ? { columns: block.columns, records: block.records, rowCount: block.rowCount }
          : {}),
        ...(block.type === "chart"
          ? { chartDesign: block.chartDesign, chartView: block.chartView, sourceSheetId: block.sourceSheetId }
          : {}),
      };
      changed = true;
    }
    if (changed) {
      const next = { ...(blocksByPageRef.current || {}), [page]: local };
      blocksByPageRef.current = next;
      liveRef.current = { ...(liveRef.current || {}), blocksByPage: next };
      setBlocksByPage(next);
    }
    if (latest.data.document_revision != null) {
      const serverRevision = readDocumentRevision(latest.data);
      if (serverRevision >= Number(revisionRef.current || 0)) revisionRef.current = serverRevision;
    }
  }, []);

  const applyPersistedWorkspaceMutation = useCallback(
    (mutation, revision) => {
      const page = pageIdRef.current;
      const wasDirty = dirtyRef.current;
      const previousRevision = Number(revisionRef.current || 0);
      const cleanBefore = liveDocumentMatchesSave(saveBaseRef.current, liveRef.current, removedTabsRef.current);
      const applied = applyPersistedWorkspaceMutationState(
        {
          pageId: page,
          blocksByPage: liveRef.current?.blocksByPage || {},
          tabs,
          revision: revisionRef.current,
          dirty: wasDirty,
          cleanBefore,
          dirtyBlockIds: wasDirty
            ? [selectedId, renameId, formulaSession?.sheetId || formulaSession?.blockId].filter(Boolean)
            : [],
        },
        mutation,
        revision,
      );
      if (!applied.ok) return applied;
      const nextBlocks = applied.state.blocksByPage;
      liveRef.current = { ...liveRef.current, blocksByPage: nextBlocks };
      setBlocksByPage(nextBlocks);
      if (Array.isArray(applied.state.tabs)) {
        ctx?.setWorkspaceStartTabs?.(applied.state.tabs);
      }
      if (applied.state.pageId && applied.state.pageId !== page) {
        const nextTab = tabIdFromPage(applied.state.pageId);
        if (nextTab) ctx?.setActiveWorkspaceStartTabId?.(nextTab);
      }
      if (revision != null && revision !== "") {
        revisionRef.current = applied.state.revision;
        saveConflictRef.current = false;
        if (applied.state.adoptClean) {
          const base = saveBaseRef.current;
          if (base) rememberLoadedTabs(base, nextBlocks, savedBlocksByPage(nextBlocks).blocksByPage);
          adoptCleanSaveRef.current = true;
          dirtyRef.current = false;
        }
      }
      const incoming = revision == null || revision === "" ? previousRevision : readDocumentRevision({ document_revision: revision });
      if (incoming > previousRevision) {
        const tabId = tabIdFromPage(applied.state.pageId || page);
        void mergeMissingServerBlocks(tabId);
      }
      return applied;
    },
    [mergeMissingServerBlocks, tabs],
  );

  useEffect(() => {
    const onPresented = () => {
      void (async () => {
        const latest = await loadCurrentWorkspaceDashboard("", { project: projectIdRef.current });
        const tabId = String(latest?.data?.active_tab_id || tabIdFromPage(pageIdRef.current) || "");
        if (Array.isArray(latest?.data?.tabs) && latest.data.tabs.length) ctx?.setWorkspaceStartTabs?.(latest.data.tabs);
        if (tabId) {
          ctx?.setActiveWorkspaceStartTabId?.(tabId);
          if (typeof requestTab === "function") requestTab(tabId);
          dirtyRef.current = false;
          await mergeMissingServerBlocks(tabId);
        }
      })();
    };
    window.addEventListener("lychee:pulse-presented", onPresented);
    return () => window.removeEventListener("lychee:pulse-presented", onPresented);
  }, [mergeMissingServerBlocks]);

  const reportRun = useCallback((next) => {
    setRunFeed((current) => (typeof next === "function" ? next(current) : next));
    if (next && typeof next === "object" && next.id) setTour((current) => (current && current.runId !== next.id ? null : current));
  }, []);
  /** A guided tour over blocks a run placed. It shows once the run card is closed. */
  const startTour = useCallback((next) => {
    setTour(next?.steps?.length ? { ...next, index: 0, shown: -1 } : null);
  }, []);
  /** `shown` is the step whose blocks are scrolled into view, so its tip can open. */
  const setTourStep = useCallback((index, extra = {}) => {
    setTour((current) => (current ? { ...current, shown: -1, ...extra, index } : current));
  }, []);
  const endTour = useCallback(() => setTour(null), []);
  const getPageId = useCallback(() => pageIdRef.current, []);
  const armReplay = useCallback((fn) => {
    replayRunRef.current = typeof fn === "function" ? fn : null;
    setReplayReady(Boolean(replayRunRef.current));
  }, []);
  const replayRun = useCallback(() => {
    const fn = replayRunRef.current;
    if (fn) void fn();
  }, []);
  const dismissRun = useCallback(() => {
    replayRunRef.current = null;
    setReplayReady(false);
    setRunFeed(null);
  }, []);

  const registerTables = useCallback((incoming) => {
    const list = Array.isArray(incoming) ? incoming : [];
    setTables((prev) => {
      const map = new Map((prev || []).map((table) => [table.id, table]));
      for (const table of list) {
        if (table?.id) map.set(table.id, table);
      }
      return [...map.values()];
    });
  }, []);

  const placeIntegrationSheets = useCallback(
    (sheets, options) => {
      const incoming = Array.isArray(sheets) ? sheets : [];
      const targetId = options?.pageId || pageId;
      setBlocksByPage((prev) => {
        const existing = prev[targetId] || [];
        const layoutKept = existing.filter((block) => !sheetLooksLikeFunctionOrCalculation(block));
        const originY = layoutKept.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0) + 24), CLIP.originY);
        const placed = assignUniqueIds(
          layoutRunSheets(incoming, {
            originY: layoutKept.length ? originY : CLIP.originY,
            ownerScope: user?.userId || signedInRef.current || "local",
          }),
          layoutKept,
        );
        placedSheetIdRef.current = placed[0]?.id || "";
        return { ...prev, [targetId]: tuckCalculationSheetsBelow([...layoutKept, ...placed]) };
      });
      const firstId = placedSheetIdRef.current || incoming[0]?.id || "";
      setSelectedId(firstId || null);
      setTool("select");
      if (!firstId) return;
      if (targetId !== pageId) {
        pendingRevealRef.current = firstId;
        return;
      }
      setSpotlightId(firstId);
      setRevealNonce((nonce) => nonce + 1);
    },
    [pageId],
  );

  const revealRunSheets = useCallback((sheets, options = {}) => {
    const rewriteId = typeof options.rewriteId === "function" ? options.rewriteId : (id) => id;
    const incoming = (Array.isArray(sheets) ? sheets : [])
      .filter((sheet) => sheet && (sheet.columns?.length || sheet.title))
      .map((sheet) => {
        const id = rewriteId(sheet.id) || sheet.id;
        return id && id !== sheet.id ? { ...sheet, id } : sheet;
      });
    if (!incoming.length) return;
    const targetId = options.pageId || pageIdRef.current;
    const holdChartsFor = rewriteId(String(options.holdChartsFor || "")) || "";
    const spotlightChartsFor = rewriteId(String(options.spotlightChartsFor || "")) || "";
    const existing = blocksByPageRef.current[targetId] || [];
    const previousById = new Map(existing.map((block) => [block.id, block]));
    const columnKey = (columns) => (columns || []).map((column) => column?.id || "").join("\0");
    const rowKey = (sheet) => Math.max(Array.isArray(sheet?.rows) ? sheet.rows.length : 0, Math.floor(Number(sheet?.rowCount) || 0));
    let focusId = "";
    for (const sheet of incoming) {
      const id = sheet.id;
      if (!id) continue;
      const prior = previousById.get(id);
      if (!prior) {
        focusId = id;
        continue;
      }
      if (columnKey(prior.columns) !== columnKey(sheet.columns) || (prior.rowCount || 0) !== rowKey(sheet)) focusId = id;
    }
    setBlocksByPage((prev) => {
      const list = prev[targetId] || [];
      const priorById = new Map(list.map((block) => [block.id, block]));
      const laidIds = new Set(incoming.map((sheet) => sheet.id).filter(Boolean));
      const kept = list.filter((block) => {
        if (laidIds.has(block.id)) return false;
        if (block.type === "chart" && block.source === "sheet-chart" && laidIds.has(block.sourceSheetId)) return false;
        return true;
      });
      // Function sheets may already be on the page (Duplicate → Rerun early remap).
      // Do not seed originY from them — that left a giant empty top gap and put Function first.
      const layoutKept = kept.filter((block) => !sheetLooksLikeFunctionOrCalculation(block));
      const originY = layoutKept.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0) + 24), CLIP.originY);
      const layout = options.layout && typeof options.layout === "object" ? options.layout : {};
      const placed = layoutRunSheets(incoming, {
        originY: layoutKept.length ? originY : CLIP.originY,
        ownerScope: user?.userId || signedInRef.current || "local",
        ...(Number.isFinite(layout.halfW) ? { halfW: layout.halfW } : {}),
        ...(Number.isFinite(layout.halfH) ? { halfH: layout.halfH } : {}),
        ...(Number.isFinite(layout.fullH) ? { fullH: layout.fullH } : {}),
        ...(Number.isFinite(layout.gap) ? { gap: layout.gap } : {}),
        ...(Number.isFinite(layout.x0) ? { x0: layout.x0 } : {}),
      });
      /** @type {Map<string, object[]>} */
      const chartsBySheet = new Map();
      for (const block of placed) {
        chartsBySheet.set(
          block.id,
          nativeChartBlocksForSheet(block, { priorById }).map((chart) => {
            const prior = priorById.get(chart.id);
            return {
              ...chart,
              arrive: prior ? prior.arrive : true,
            };
          }),
        );
      }
      const laid = layoutRunCharts(placed, chartsBySheet, {
        holdSheetId: holdChartsFor,
        chartsFirst: Boolean(layout.chartsFirst),
        ...(Number.isFinite(layout.gap) ? { gap: layout.gap } : {}),
        ...(Number.isFinite(layout.x0) ? { x0: layout.x0 } : {}),
        ...(Number.isFinite(layout.halfW) ? { halfW: layout.halfW } : {}),
      });
      const animated = laid.sheets.map((block) => {
        const prior = priorById.get(block.id);
        if (!prior) return { ...block, arrive: true };
        const sameData = columnKey(prior.columns) === columnKey(block.columns) && (prior.rowCount || 0) === (block.rowCount || 0);
        const filled = sameData && (block.records?.length || 0) > (prior.records?.length || 0);
        const { filling: _priorFilling, ...settledPrior } = prior;
        const presentation = presentationForRunSheet(block) || presentationForRunSheet(prior);
        return {
          ...(sameData ? settledPrior : block),
          ...(filled ? { records: block.records, cells: block.cells } : {}),
          x: block.x,
          y: block.y,
          w: block.w,
          h: block.h,
          arrive: prior.arrive,
          ...(sameData ? {} : { pulse: Date.now() }),
          ...(block.query ? { query: block.query } : {}),
          ...(block.provenance ? { provenance: block.provenance } : {}),
          ...(block.pull ? { pull: block.pull } : {}),
          ...(block.dataset ? { dataset: block.dataset } : {}),
          ...(block.integrationId ? { integrationId: block.integrationId } : {}),
          ...(block.table ? { table: block.table } : {}),
          ...(block.title ? { title: block.title } : {}),
          ...(block.filling ? { filling: block.filling } : {}),
          ...(presentation ? { presentation } : {}),
          ...(block.visualReady ? { visualReady: block.visualReady } : {}),
          ...(block.enrichment ? { enrichment: block.enrichment } : {}),
        };
      });
      if (spotlightChartsFor) {
        const spotlight = (chartsBySheet.get(spotlightChartsFor) || [])[0];
        if (spotlight?.id) focusId = spotlight.id;
      }
      const packed = tuckCalculationSheetsBelow([...layoutKept, ...animated, ...laid.charts]);
      return { ...prev, [targetId]: packed };
    });
    if (!focusId) return;
    if (targetId !== pageIdRef.current) {
      pendingRevealRef.current = focusId;
      // Progressive Place: follow the landing page so each put paints on-screen.
      if (options.followPage) {
        const tabId = tabIdFromPage(targetId);
        if (tabId) {
          ctxRef.current?.setViewing?.("welcome");
          ctxRef.current?.setActiveWorkspaceStartTabId?.(tabId);
        }
      }
      return;
    }
    setSpotlightId(focusId);
    setRevealNonce((nonce) => nonce + 1);
  }, []);

  const [formulaSession, setFormulaSession] = useState(null);
  const formulaSessionRef = useRef(null);
  formulaSessionRef.current = formulaSession;
  /** Programmatic equations catalog (Function dock) — Design Mode slide-out. */
  const [equationsCatalogOpen, setEquationsCatalogOpen] = useState(false);
  const openEquationsCatalog = useCallback(() => setEquationsCatalogOpen(true), []);
  const closeEquationsCatalog = useCallback(() => setEquationsCatalogOpen(false), []);
  /** Session-only formula header tip for newly created data / Function sheets. */
  const [formulaIntroById, setFormulaIntroById] = useState(() => ({}));
  const armFormulaIntro = useCallback((id) => {
    if (!id) return;
    setFormulaIntroById((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);
  const dismissFormulaIntro = useCallback((id) => {
    if (!id) return;
    setFormulaIntroById((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const writeFormulaCell = useCallback(
    (session, text) => {
      if (!session?.sheetId) return;
      const key = `${session.col},${session.row}`;
      setBlocksByPage((state) => {
        const list = state[pageId] || [];
        const tabOrder = (Array.isArray(tabs) ? tabs : []).map((tab) => tab?.id).filter(Boolean);
        const sheets = formulaSheetsFromDashboard(state, { tabOrder });
        const raw = String(text ?? "");
        const value = isEquationDraft(raw)
          ? formulaToStableIds(raw, sheets, { sheetId: session.sheetId })
          : raw;
        return {
          ...state,
          [pageId]: list.map((item) => {
            if (item.id !== session.sheetId) return item;
            const cells = { ...(item.cells || {}) };
            if (value) cells[key] = value;
            else delete cells[key];
            return { ...item, cells };
          }),
        };
      });
    },
    [pageId, tabs],
  );

  const beginFormulaEdit = useCallback(
    (next) => {
      if (!next?.sheetId || !Number.isInteger(next.col) || !Number.isInteger(next.row)) return;
      const prev = formulaSessionRef.current;
      if (
        prev &&
        (prev.sheetId !== next.sheetId || prev.col !== next.col || prev.row !== next.row)
      ) {
        writeFormulaCell(prev, prev.text);
      }
      const text = String(next.text ?? "");
      setFormulaSession((current) => ({
        sheetId: next.sheetId,
        col: next.col,
        row: next.row,
        text,
        originalText: Object.prototype.hasOwnProperty.call(next, "originalText")
          ? String(next.originalText ?? "")
          : text,
        caret: Number.isInteger(next.caret) ? next.caret : text.length,
        focusToken: (current?.focusToken || 0) + 1,
      }));
    },
    [writeFormulaCell],
  );

  const updateFormulaDraft = useCallback((text, caret) => {
    setFormulaSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        text: String(text ?? ""),
        caret: Number.isInteger(caret) ? caret : String(text ?? "").length,
      };
    });
  }, []);

  const insertFormulaReference = useCallback((snippet) => {
    const piece = String(snippet || "");
    if (!piece) return;
    setFormulaSession((prev) => {
      if (!prev) return prev;
      // Keep equation mode alive: bump focusToken so the owning sheet reclaims the formula bar
      // after a cross-sheet column/cell pick steals DOM focus.
      const next = insertFormulaSnippet(prev.text, prev.caret, piece);
      return {
        ...prev,
        text: next.text,
        caret: next.caret,
        focusToken: (prev.focusToken || 0) + 1,
      };
    });
  }, []);

  const endFormulaEdit = useCallback(
    (commit = true) => {
      const session = formulaSessionRef.current;
      if (!session) return;
      writeFormulaCell(session, commit ? session.text : session.originalText);
      setFormulaSession(null);
    },
    [writeFormulaCell],
  );

  const addBlock = useCallback(
    (type) => {
      // Homepage explore: no freeform Add sheet / Chart / Text on the guest canvas.
      if (ctx?.landingDemo && isLandingExploreSurface(ctx?.landingDemoSurface)) return;
      if (!readOnly && projectIdRef.current) noteFreshDashboardActivity(projectIdRef.current);
      const size = BLOCK_SIZE[type] || BLOCK_SIZE.text;
      const copy = BLOCK_COPY[type] || BLOCK_COPY.text;
      const id = newId();
      // Always append below every existing block on this tab — never cascade/overlap.
      const terminalTab = (blocksByPageRef.current[pageId] || []).some(isTerminalBlock);
      setBlocksByPage((prev) => {
        const list = prev[pageId] || [];
        const bottom = list.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), 0);
        const gap = terminalTab ? CLIP.gap * 3 : Math.max(CLIP.gap * 2, 16);
        // Function / Add data sheet share one blank Glide sheet scaffold.
        // Function keeps role+title for discoverability only — edit/`=` path is universal.
        const blankSheet = type === "function" || type === "sheet" ? createCalculationSheetFields() : null;
        const block = {
          id,
          type: blankSheet ? "sheet" : type,
          x: canvasGridMetrics().x0,
          y: list.length ? bottom + gap : 72,
          w: blankSheet ? (BLOCK_SIZE.function?.w || size.w) : size.w,
          h: blankSheet ? (BLOCK_SIZE.function?.h || size.h) : size.h,
          title: type === "function" ? blankSheet.title : copy.title,
          body: copy.body,
          ...(type === "text" ? { textVariant: "paragraph" } : {}),
          ...(blankSheet
            ? {
                ...(type === "function" ? { role: blankSheet.role } : {}),
                columns: blankSheet.columns,
                cells: blankSheet.cells,
              }
            : {}),
        };
        return { ...prev, [pageId]: separateOverlaps([...list, block]) };
      });
      if (type === "function" || type === "sheet") armFormulaIntro(id);
      setSelectedId(id);
      setTool("select");
      setSpotlightId(id);
      setRevealNonce((nonce) => nonce + 1);
    },
    [armFormulaIntro, ctx?.landingDemo, ctx?.landingDemoSurface, pageId],
  );

  const createChart = useCallback(() => {
    if (readOnly || !ready || chartCreationRef.current) return;
    if (pendingTabs.includes(tabIdFromPage(pageId))) return;
    if (ctx?.landingDemo && isLandingExploreSurface(ctx?.landingDemoSurface)) return;
    if (projectIdRef.current) noteFreshDashboardActivity(projectIdRef.current);
    void loadChartCreation().catch(() => {});
    const id = newId();
    setBlocksByPage((prev) => {
      const list = prev[pageId] || [];
      const block = {
        id,
        type: "chart",
        source: CHART_CREATION_SOURCE,
        ...findChartPlacement(list),
        title: "Chart",
        body: "",
      };
      return { ...prev, [pageId]: [...list, block] };
    });
    const session = { id, pageId, initial: true, startedAt: Date.now() };
    chartCreationRef.current = session;
    setChartCreation(session);
    setSelectedId(id);
    setTool("select");
  }, [ctx?.landingDemo, ctx?.landingDemoSurface, pageId, pendingTabs, readOnly, ready]);

  const openChartCreation = useCallback(
    (id) => {
      if (readOnly || chartCreationRef.current) return;
      const session = { id, pageId, initial: false, startedAt: Date.now() };
      chartCreationRef.current = session;
      setChartCreation(session);
    },
    [pageId, readOnly],
  );

  const closeChartCreation = useCallback(() => {
    chartCreationRef.current = null;
    setChartCreation(null);
  }, []);

  /** Queue + coalesce Alerts panel writes so high-volume fills do not thrash blocksByPage. */
  const alertAppendQueueRef = useRef(/** @type {{ trade: object, meta: object }[]} */ ([]));
  const alertAppendTimerRef = useRef(0);

  const flushTradeAlertAppends = useCallback(() => {
    alertAppendTimerRef.current = 0;
    if (readOnly) {
      alertAppendQueueRef.current = [];
      return;
    }
    const queued = alertAppendQueueRef.current;
    alertAppendQueueRef.current = [];
    if (!queued.length) return;
    const incoming = queued.map(({ trade, meta }) => tradeToAlertRecord(trade, meta)).filter(Boolean);
    if (!incoming.length) return;
    setBlocksByPage((prev) => {
      const list = prev[pageId] || [];
      const panel = findTradeAlertsSheet(list);
      if (!panel) return prev;
      const merged = mergeTradeAlertRecords(panel.records, incoming, panel.alertsNewCount);
      if (!merged.added) return prev;
      return {
        ...prev,
        [pageId]: list.map((block) =>
          block.id === panel.id
            ? { ...block, records: merged.records, alertsNewCount: merged.alertsNewCount }
            : block,
        ),
      };
    });
  }, [pageId, readOnly]);

  /**
   * Append trade-alert rows into the tab's Alerts panel (newest first).
   * No-op when the panel is missing — callers add the panel first.
   * Batched (~200ms) so Design mode / autosave are not hit on every WS fill.
   */
  const appendTradeAlerts = useCallback(
    (trades, meta = {}) => {
      if (readOnly) return;
      const list = Array.isArray(trades) ? trades : [];
      if (!list.length) return;
      for (const trade of list) alertAppendQueueRef.current.push({ trade, meta });
      if (alertAppendTimerRef.current) return;
      alertAppendTimerRef.current = window.setTimeout(flushTradeAlertAppends, 200);
    },
    [flushTradeAlertAppends, readOnly],
  );

  useEffect(
    () => () => {
      if (alertAppendTimerRef.current) {
        window.clearTimeout(alertAppendTimerRef.current);
        alertAppendTimerRef.current = 0;
      }
    },
    [],
  );

  /**
   * Ensure a wide Alerts rich-table panel exists on the current tab, seed it from
   * the toast trades (if any), then focus it.
   */
  const addTradeAlertsPanel = useCallback(
    (seedTrades, meta = {}) => {
      if (readOnly) return "";
      if (ctx?.landingDemo && isLandingExploreSurface(ctx?.landingDemoSurface)) return "";
      const list = blocksByPageRef.current[pageId] || [];
      const existing = findTradeAlertsSheet(list);
      if (existing) {
        appendTradeAlerts(seedTrades, meta);
        setSelectedId(existing.id);
        setTool("select");
        setSpotlightId(existing.id);
        setRevealNonce((nonce) => nonce + 1);
        return existing.id;
      }
      const fields = createTradeAlertsSheetFields();
      const incoming = (Array.isArray(seedTrades) ? seedTrades : [])
        .map((trade) => tradeToAlertRecord(trade, meta))
        .filter(Boolean);
      const merged = mergeTradeAlertRecords([], incoming, 0);
      const id = newId();
      const terminalTab = list.some(isTerminalBlock);
      const bottom = list.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), 0);
      const gap = terminalTab ? CLIP.gap * 3 : Math.max(CLIP.gap * 2, 16);
      const block = {
        ...fields,
        id,
        x: canvasGridMetrics().x0,
        y: list.length ? bottom + gap : canvasGridMetrics().originY,
        w: widthForSpan(TRADE_ALERTS_COL_SPAN),
        h: heightForRows(TRADE_ALERTS_ROW_SPAN),
        records: merged.records,
        alertsNewCount: merged.added,
      };
      setBlocksByPage((prev) => {
        const pageList = prev[pageId] || [];
        if (findTradeAlertsSheet(pageList)) return prev;
        return { ...prev, [pageId]: separateOverlaps([...pageList, block]) };
      });
      setSelectedId(id);
      setTool("select");
      setSpotlightId(id);
      setRevealNonce((nonce) => nonce + 1);
      return id;
    },
    [appendTradeAlerts, ctx?.landingDemo, ctx?.landingDemoSurface, pageId, readOnly],
  );

  /** Clear the Alerts sheet "N new" badge after the user focuses it. */
  const acknowledgeTradeAlerts = useCallback(
    (sheetId) => {
      if (readOnly || !sheetId) return;
      setBlocksByPage((prev) => {
        const list = prev[pageId] || [];
        const panel = list.find((block) => block.id === sheetId && isTradeAlertsSheet(block));
        if (!panel || !panel.alertsNewCount) return prev;
        return {
          ...prev,
          [pageId]: list.map((block) => (block.id === sheetId ? { ...block, alertsNewCount: 0 } : block)),
        };
      });
    },
    [pageId, readOnly],
  );

  /** A fitted terminal panel's content changed height: resize it and move what's below with it. */
  const fitBlock = useCallback(
    (id, h) => {
      setBlocksByPage((prev) => {
        const list = prev[pageId] || [];
        const current = list.find((block) => block.id === id);
        if (!current || !current.fit || Math.abs((current.h || 0) - h) < 2) return prev;
        const top = current.y || 0;
        // Blocks beside it share its row; what's below moves by how far the row's bottom moved.
        const row = list.filter((block) => block.id !== id && (block.y || 0) < top + (current.h || 0) && (block.y || 0) + (block.h || 0) > top);
        const besideBottom = row.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), 0);
        const bottom = Math.max(besideBottom, top + (current.h || 0));
        const delta = Math.max(besideBottom, top + h) - bottom;
        const next = list.map((block) => {
          if (block.id === id) return { ...block, h };
          return delta && (block.y || 0) >= bottom - 1 ? { ...block, y: Math.max(0, (block.y || 0) + delta) } : block;
        });
        return { ...prev, [pageId]: separateOverlaps(next) };
      });
    },
    [pageId],
  );

  /** Move the page's blocks onto the grid `margins` (and `width`, when given) make. */
  const relayoutPage = useCallback((page, margins, width) => {
    const list = blocksByPageRef.current[page] || [];
    const next = relayoutForMargins(list, margins, width);
    if (list.length) setBlocksByPage((prev) => ({ ...prev, [page]: next }));
  }, []);

  /**
   * Set a tab's margins, or clear them with null so the tab follows its defaults again. On the tab
   * on screen its blocks move onto the new grid as it changes.
   */
  const setTabMargins = useCallback(
    (tabId, margins) => {
      const clean = margins == null ? null : sanitizeTabMargins(margins);
      if (!tabId || readOnly || (margins != null && !clean)) return;
      if (pageIdForTab(tabId) === pageId) {
        const tab = (ctxRef.current?.workspaceStartTabs || []).find((item) => item.id === tabId);
        relayoutPage(pageId, clean || defaultMarginsForTab(tab, canvasGridMetrics().width));
      }
      updateWorkspaceTab({
        ctx: ctxRef.current,
        tabId,
        accountId: user?.userId || signedInRef.current,
        patch: { margins: clean || undefined },
      });
    },
    [pageId, readOnly, relayoutPage, user?.userId],
  );

  const replacePageBlocks = useCallback((targetPageId, nextBlocks) => {
    if (!targetPageId || !Array.isArray(nextBlocks)) return;
    setBlocksByPage((prev) => ({ ...prev, [targetPageId]: nextBlocks }));
  }, []);

  const duplicateBlock = useCallback(
    (id) => {
      const source = blocks.find((block) => block.id === id);
      if (!source) return;
      const nextId = newId();
      const label = source.type === "text" ? source.body : source.title;
      const names = blocks.map((block) => (block.type === "text" ? block.body : block.title));
      const nextLabel = duplicateTabName(label, names);
      setBlocksByPage((prev) => {
        const list = prev[pageId] || [];
        const current = list.find((block) => block.id === id) || source;
        const copy = {
          ...current,
          id: nextId,
          x: current.x + 24,
          y: current.y + 24,
          title: current.type === "text" ? current.title : nextLabel,
          body: current.type === "text" ? nextLabel : current.body,
        };
        return { ...prev, [pageId]: [...list, copy] };
      });
      setSelectedId(nextId);
    },
    [blocks, pageId],
  );

  /** Blocks for a workspace start-tab id (loads whatever is already in memory for that page). */
  const blocksForTab = useCallback((tabId) => {
    const page = pageIdForTab(tabId);
    return Array.isArray(blocksByPageRef.current[page]) ? blocksByPageRef.current[page] : [];
  }, []);

  /**
   * Exact-copy a tab's canvas onto another tab page (deep copy + table ids remapped).
   * @param {string} sourceTabId
   * @param {string} targetTabId
   */
  const duplicateTabExact = useCallback(
    (sourceTabId, targetTabId) => {
      if (readOnly || !sourceTabId || !targetTabId || sourceTabId === targetTabId) return false;
      const sourcePage = pageIdForTab(sourceTabId);
      const targetPage = pageIdForTab(targetTabId);
      const sourceBlocks = Array.isArray(blocksByPageRef.current[sourcePage])
        ? blocksByPageRef.current[sourcePage]
        : [];
      const { blocks: copied, idMap } = deepCopyTabBlocks(sourceBlocks, { makeId: newId });
      const liveTables = liveRef.current?.tables || [];
      const tableCopies = deepCopyTablesForBlocks(liveTables, idMap);
      setBlocksByPage((prev) => ({ ...prev, [targetPage]: copied }));
      if (tableCopies.length) registerTables(tableCopies);
      if (targetPage === pageIdRef.current) {
        setSelectedId(copied[0]?.id || null);
      }
      return true;
    },
    [readOnly, registerTables],
  );

  /**
   * After Kalshi vs Polymarket Place on the active tab: append Function sheets from
   * the source tab with cross-sheet titles remapped to the new market sheets.
   * @param {object[]} sourceBlocks
   * @param {{ extraPlaced?: object[] }} [options] — sheets just staged (may not be in React state yet)
   */
  const appendCalculationSheetsFromDuplicateRerun = useCallback(
    (sourceBlocks, options = {}) => {
      if (readOnly) return false;
      const page = String(options.pageId || "").trim() || pageIdRef.current;
      if (!page) return false;
      const onPage = Array.isArray(blocksByPageRef.current[page]) ? blocksByPageRef.current[page] : [];
      const extra = Array.isArray(options.extraPlaced) ? options.extraPlaced : [];
      const byId = new Map();
      for (const block of [...onPage, ...extra]) {
        if (block?.id) byId.set(block.id, block);
      }
      const placed = [...byId.values()];
      const prepared = prepareCalculationSheetsForRerun({
        sourceBlocks,
        placedBlocks: placed,
        makeId: newId,
      });
      if (!prepared.length) return false;
      // Idempotent: skip titles already on the page (Place may call twice around settle).
      const existingTitles = new Set(
        onPage
          .filter((block) => block?.type === "sheet" && block?.role === "calculation")
          .map((block) => String(block.title || "").trim())
          .filter(Boolean),
      );
      const fresh = prepared.filter((block) => {
        const title = String(block.title || "").trim();
        return !title || !existingTitles.has(title);
      });
      if (!fresh.length) return true;
      // Sync refs immediately so Place → saveNow() persists Function sheets before React paints.
      // Tuck Function below Place content so order stays stats → charts → trades → Function.
      setBlocksByPage((prev) => {
        const list = prev[page] || [];
        const packed = tuckCalculationSheetsBelow([...list, ...fresh]);
        const next = { ...prev, [page]: packed };
        blocksByPageRef.current = next;
        if (liveRef.current) {
          liveRef.current = { ...liveRef.current, blocksByPage: next };
        }
        return next;
      });
      // Do not steal focus onto Function while Place sheets/charts are already on the page.
      const hasPlaceContent = onPage.some(
        (block) =>
          (block?.type === "sheet" && !sheetLooksLikeFunctionOrCalculation(block)) || block?.type === "chart",
      );
      if (!hasPlaceContent) {
        if (page === pageIdRef.current) {
          setSelectedId(fresh[0]?.id || null);
        } else if (fresh[0]?.id) {
          pendingSelectRef.current = fresh[0].id;
        }
      }
      return true;
    },
    [readOnly],
  );

  const createChartFromBlock = useCallback(
    (id, forcedView) => {
      // Homepage explore: recipe-placed charts only — no freeform Create chart.
      if (readOnly || !ready || chartCreationRef.current) return;
      if (ctx?.landingDemo && isLandingExploreSurface(ctx?.landingDemoSurface)) return;
      const list = blocksByPageRef.current[pageId] || [];
      const sheet = list.find((block) => block.id === id && block.type === "sheet");
      if (!sheet) return;
      const openEditor = (chartId, initial) => {
        void loadChartCreation().catch(() => {});
        const session = { id: chartId, pageId, initial, startedAt: Date.now() };
        chartCreationRef.current = session;
        setChartCreation(session);
        setSelectedId(chartId);
        setTool("select");
      };
      // Create chart reopens the chart it already made for this sheet.
      // A chart the user built separately can use the same sheet and stays separate.
      const existing = list.find((block) => isChartCreationBlock(block) && block.sourceSheetId === sheet.id);
      if (existing) {
        openEditor(existing.id, false);
        return;
      }
      const base = String(sheet.title || "Sheet").replace(/\s+chart$/, "").trim() || "Sheet";
      const design = chartDesignForSheet(sheet, forcedView);
      const summary = chartSheetSummary(sheet);
      const tabId = tabIdFromPage(pageId);
      const selection = { kind: "sheet", id: sheet.id, tabId };
      const chartId = newId();
      if (projectIdRef.current) noteFreshDashboardActivity(projectIdRef.current);
      setBlocksByPage((prev) => {
        const current = prev[pageId] || [];
        const block = {
          id: chartId,
          type: "chart",
          source: CHART_CREATION_SOURCE,
          sourceSheetId: sheet.id,
          ...findChartPlacement(current),
          title: design.type === "stats" ? `${base} stats card` : `${base} chart`,
          body: "",
          chartData: {
            projects: [],
            selected: selection,
            picked: [selection],
            columns: summary.columns.map((_, index) => index),
            rows: [],
          },
          chartDesign: design,
        };
        return { ...prev, [pageId]: [...current, block] };
      });
      openEditor(chartId, true);
    },
    [ctx?.landingDemo, ctx?.landingDemoSurface, pageId, readOnly, ready],
  );

  const chartRunLock = useRef(false);
  const generateChartsForSheets = useCallback(async () => {
    if (readOnly || chartRunLock.current) return;
    const page = pageIdRef.current;
    const sheets = [...(blocksByPageRef.current[page] || [])]
      .filter((block) => block.type === "sheet")
      .sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
    if (!sheets.length) return;
    chartRunLock.current = true;
    const reporter = createRunReporter((feed) => setRunFeed(feed));
    reporter.plan(
      sheets.map((sheet) => ({ id: sheet.id, name: sheet.title || "Sheet", status: "pending" })),
      {
        title: `${sheets.length} ${sheets.length === 1 ? "sheet" : "sheets"} on this tab`,
        runningLabel: "Generating charts",
        doneLabel: "Charts ready",
        failLabel: "Chart generation failed",
        readyDetail: "The charts are on the canvas behind this card.",
      },
    );
    let working = blocksByPageRef.current[page] || [];
    try {
      for (const sheet of sheets) {
        if (pageIdRef.current !== page) break;
        reporter.start(sheet.id);
        const specs = chartSpecsForSheet(sheet);
        const have = new Set(
          working.filter((block) => block.type === "chart" && block.sourceSheetId === sheet.id).map((block) => block.chartView || ""),
        );
        const missing = specs.filter((spec) => !have.has(spec.chartView || ""));
        if (!missing.length) {
          reporter.succeed(sheet.id, {
            result: specs.length ? "Charts already on the canvas." : "This sheet stays in the table.",
          });
          continue;
        }
        const charts = missing.map((spec) => ({
          id: newId(),
          type: "chart",
          source: "sheet-chart",
          sourceSheetId: sheet.id,
          ...(sheet.datasetId ? { datasetId: sheet.datasetId } : {}),
          ...(spec.chartView ? { chartView: spec.chartView } : {}),
          w: spec.w || 540,
          h: spec.h || 360,
          title: spec.title,
          body: "",
          arrive: true,
        }));
        const placed = placeChartsBelow(working, charts);
        working = [...working, ...placed];
        setBlocksByPage((prev) => {
          const current = prev[page] || [];
          if (current.some((block) => block.id === charts[0].id)) return prev;
          const known = new Set(current.map((block) => block.id));
          const incoming = placed.filter((block) => !known.has(block.id));
          return incoming.length ? { ...prev, [page]: [...current, ...incoming] } : prev;
        });
        setSpotlightId(charts[0].id);
        setRevealNonce((nonce) => nonce + 1);
        reporter.succeed(sheet.id, {
          result: charts.length === 1 ? "1 chart on the canvas." : `${charts.length} charts on the canvas.`,
        });
        await new Promise((resolve) => window.setTimeout(resolve, 340));
      }
      reporter.finish();
    } catch (error) {
      reporter.fail(null, error instanceof Error ? error.message : "Could not generate charts");
    } finally {
      chartRunLock.current = false;
    }
  }, [readOnly]);

  useEffect(() => {
    if (readOnly) return;
    setBlocksByPage((prev) => {
      let changed = false;
      const next = {};
      for (const [id, list] of Object.entries(prev)) {
        const paired = withOrderBookChartPairs(list);
        if (paired !== list) changed = true;
        next[id] = paired;
      }
      return changed ? next : prev;
    });
  }, [blocksByPage, readOnly]);

  const removeBlock = useCallback(
    (id) => {
      setBlocksByPage((prev) => ({
        ...prev,
        [pageId]: packReadingOrder((prev[pageId] || []).filter((block) => block.id !== id)),
      }));
      setSelectedId((current) => (current === id ? null : current));
    },
    [pageId],
  );

  useEffect(() => {
    if (pendingSelectRef.current) {
      setSelectedId(pendingSelectRef.current);
      pendingSelectRef.current = "";
      return;
    }
    setSelectedId(null);
  }, [pageId]);

  const focusBlock = useCallback((id, nextPageId) => {
    if (nextPageId && nextPageId !== pageIdRef.current) pendingSelectRef.current = id || "";
    setSelectedId(id || null);
  }, []);

  const switchTab = useCallback((tabId, revealId) => {
    if (revealId) {
      pendingRevealRef.current = revealId;
      pendingSelectRef.current = revealId;
      setSelectedId(revealId);
    }
    ctxRef.current?.setViewing?.("welcome");
    ctxRef.current?.setActiveWorkspaceStartTabId?.(tabId);
  }, []);

  const startRealtimeMode = useCallback((targetPageId) => {
    const page = targetPageId || pageIdRef.current;
    const arm = () => {
      const sheets = (blocksByPageRef.current[page] || []).filter(
        (block) => block?.type === "sheet" && realtimeTargetForBlock(block) && !sheetMarketClosed(block),
      );
      if (!sheets.length) return false;
      setRealtimeModeByPage((prev) => (prev[page] ? prev : { ...prev, [page]: true }));
      for (const sheet of sheets) startSheetRealtime(sheet.id, page);
      return true;
    };
    if (arm()) return;
    // Place/reveal may still be committing setBlocksByPage — retry after paint.
    if (typeof requestAnimationFrame !== "function") return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        arm();
      });
    });
  }, [startSheetRealtime]);

  /**
   * After Place: if any sheets support live pulls, ask Realtime vs Static per feed.
   * Defaults arm live immediately (same spirit as Kalshi↔Poly Place) so trades are
   * not stuck static if the dialog is dismissed; Apply still starts/stops per toggle.
   * @param {{ pageId?: string, sheets?: object[] }} [opts]
   */
  const promptRealtimePlace = useCallback((opts = {}) => {
    if (readOnly) return;
    const page = opts.pageId || pageIdRef.current;
    const feeds = buildRealtimePlaceFeeds(opts.sheets);
    const chart = !!opts.chart;
    if (!feeds.length) {
      if (chart) setChartLiveChoice({ pending: false, liveIds: [] });
      return;
    }
    setRealtimePlacePrompt({ pageId: page, feeds, chart });
    if (chart) {
      setChartLiveChoice({ pending: true, liveIds: [] });
      return;
    }
    const liveIds = feeds.filter((feed) => feed.wantLive !== false).map((feed) => feed.id);
    if (!liveIds.length) return;
    const arm = () => {
      setRealtimeModeByPage((prev) => (prev[page] ? prev : { ...prev, [page]: true }));
      for (const id of liveIds) startSheetRealtime(id, page);
    };
    // revealRunSheets may still be flushing setBlocksByPage — arm after paint.
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        requestAnimationFrame(arm);
      });
    } else {
      arm();
    }
  }, [readOnly, startSheetRealtime]);

  const applyRealtimePlace = useCallback(
    (choices) => {
      const prompt = realtimePlacePrompt;
      setRealtimePlacePrompt(null);
      if (!prompt?.pageId || !choices || typeof choices !== "object") return;
      const page = prompt.pageId;
      const liveIds = Object.entries(choices)
        .filter(([, live]) => live)
        .map(([id]) => id);
      if (prompt.chart) setChartLiveChoice({ pending: false, liveIds });
      setBlocksByPage((prev) => {
        const list = prev[page] || [];
        let changed = false;
        const next = list.map((block) => {
          if (block?.type !== "sheet" || choices[block.id] == null) return block;
          const live = Boolean(choices[block.id]);
          if (Boolean(block.realtimeLive) === live) return block;
          changed = true;
          if (live) return { ...block, realtimeLive: true };
          const copy = { ...block };
          delete copy.realtimeLive;
          return copy;
        });
        return changed ? { ...prev, [page]: next } : prev;
      });
      const arm = () => {
        if (liveIds.length) {
          setRealtimeModeByPage((prev) => (prev[page] ? prev : { ...prev, [page]: true }));
        }
        for (const feed of prompt.feeds || []) {
          const id = feed?.id;
          if (!id) continue;
          if (choices[id]) startSheetRealtime(id, page);
          else stopSheetRealtime(id, page);
        }
      };
      // revealRunSheets may still be flushing setBlocksByPage — arm after paint.
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => {
          requestAnimationFrame(arm);
        });
      } else {
        arm();
      }
    },
    [realtimePlacePrompt, startSheetRealtime, stopSheetRealtime],
  );

  const stopRealtimeMode = useCallback((targetPageId) => {
    const page = targetPageId || pageIdRef.current;
    setRealtimeModeByPage((prev) => {
      if (!prev[page]) return prev;
      const next = { ...prev };
      delete next[page];
      return next;
    });
    stopPageRealtime(page);
  }, [stopPageRealtime]);

  /**
   * Switch workspace tabs. When the current tab has realtime mode on, the default
   * is to ask (leave prompt). Programmatic flows (Duplicate → Rerun, Exact copy)
   * pass `realtimeLeave: "keep"` so the leave dialog never stacks over Place /
   * Kalshi vs Polymarket and aborts an empty target tab.
   * @param {string} tabId
   * @param {string} [revealId]
   * @param {{ realtimeLeave?: "ask" | "keep" | "stop" }} [options]
   */
  const requestTab = useCallback((tabId, revealId, options) => {
    if (!tabId) return;
    const nextPage = pageIdForTab(tabId);
    if (nextPage === pageIdRef.current) {
      if (revealId) {
        setSelectedId(revealId);
        setSpotlightId(revealId);
        setRevealNonce((nonce) => nonce + 1);
      }
      return;
    }
    const leave = options?.realtimeLeave || "ask";
    if (realtimeModeRef.current[pageIdRef.current]) {
      // Armed Duplicate → Rerun: never park behind the leave dialog (it aborts Place).
      const silentKeep = leave === "keep" || !!peekKalshiVsPolymarketDuplicateRerun();
      if (silentKeep) {
        switchTab(tabId, revealId);
        return;
      }
      if (leave === "stop") {
        stopRealtimeMode(pageIdRef.current);
        switchTab(tabId, revealId);
        return;
      }
      setLeavePrompt({ tabId, revealId: revealId || "" });
      return;
    }
    switchTab(tabId, revealId);
  }, [stopRealtimeMode, switchTab]);

  /** Drops a tab's blocks and tables here, and from the saved dashboard on the next save. */
  /** Resolves to roughly how many bytes the tab took: its saved copy plus the full rows this browser kept. */
  const deleteTab = useCallback((tabId) => {
    if (!tabId || readOnly) return Promise.resolve(0);
    const page = pageIdForTab(tabId);
    removedTabsRef.current.add(tabId);
    tabFetchRef.current.delete(tabId);
    tabFailuresRef.current.delete(tabId);
    stopPageRealtime(page);
    setRealtimeModeByPage((prev) => {
      if (!prev[page]) return prev;
      const next = { ...prev };
      delete next[page];
      return next;
    });
    const current = blocksByPageRef.current;
    const loadedBlocks = Array.isArray(current[page]) ? current[page] : [];
    let savedBytes = loadedBlocks.length ? estimateBlocksBytes(savedBlocksByPage({ [page]: loadedBlocks }).blocksByPage[page]) : 0;
    const goneIds = new Set((current[page] || []).map((block) => block?.id).filter(Boolean));
    for (const [otherPage, list] of Object.entries(current)) {
      if (otherPage === page) continue;
      for (const block of Array.isArray(list) ? list : []) goneIds.delete(block?.id);
    }
    setBlocksByPage((prev) => {
      if (!(page in prev)) return prev;
      const next = { ...prev };
      delete next[page];
      return next;
    });
    if (goneIds.size) setTables((prev) => prev.filter((table) => !goneIds.has(table.id)));
    setPendingTabs((prev) => (prev.includes(tabId) ? prev.filter((id) => id !== tabId) : prev));
    const localStore = liveRef.current?.store;
    if (localStore) {
      const key = canvasStorageKey(localStore, page);
      if (localWriteRef.current?.key === key) localWriteRef.current = null;
      try {
        if (!savedBytes) savedBytes = (window.localStorage.getItem(key) || "").length;
        window.localStorage.removeItem(key);
      } catch {
        /* storage unavailable */
      }
    }
    return forgetSheetRecords(liveRef.current?.owner, page).then((cached) => savedBytes + cached);
  }, [readOnly, stopPageRealtime]);

  /**
   * Empties one tab's canvas (blocks, exclusive tables, realtime, sheet cache) but keeps the tab.
   * Clears run/tour chrome when the active tab is the one being wiped so the next pull starts clean.
   * Resolves to roughly how many bytes were freed.
   */
  const clearTab = useCallback((targetPageId) => {
    if (readOnly) return Promise.resolve(0);
    const page = targetPageId || pageIdRef.current;
    if (!page) return Promise.resolve(0);

    stopPageRealtime(page);
    setRealtimeModeByPage((prev) => {
      if (!prev[page]) return prev;
      const next = { ...prev };
      delete next[page];
      return next;
    });

    const current = blocksByPageRef.current;
    const loadedBlocks = Array.isArray(current[page]) ? current[page] : [];
    let savedBytes = loadedBlocks.length
      ? estimateBlocksBytes(savedBlocksByPage({ [page]: loadedBlocks }).blocksByPage[page])
      : 0;
    const goneIds = new Set(loadedBlocks.map((block) => block?.id).filter(Boolean));
    for (const [otherPage, list] of Object.entries(current)) {
      if (otherPage === page) continue;
      for (const block of Array.isArray(list) ? list : []) goneIds.delete(block?.id);
    }

    setBlocksByPage((prev) => ({ ...prev, [page]: [] }));
    if (goneIds.size) setTables((prev) => prev.filter((table) => !goneIds.has(table.id)));

    if (page === pageIdRef.current) {
      setSelectedId(null);
      setSpotlightId(null);
      setSheetRowFocus(null);
      setRenameId(null);
      pendingRevealRef.current = "";
      pendingSelectRef.current = "";
      placedSheetIdRef.current = "";
      dismissRun();
      endTour();
      const tabId = tabIdFromPage(page);
      const accountId = user?.userId || signedInRef.current || "";
      if (tabId) markTerminalTabEdited({ ctx: ctxRef.current, tabId, accountId });
    }

    const localStore = liveRef.current?.store;
    if (localStore) {
      const key = canvasStorageKey(localStore, page);
      if (localWriteRef.current?.key === key) localWriteRef.current = null;
      try {
        if (!savedBytes) savedBytes = (window.localStorage.getItem(key) || "").length;
        window.localStorage.setItem(key, "[]");
      } catch {
        /* storage unavailable */
      }
    }
    return forgetSheetRecords(liveRef.current?.owner, page).then((cached) => savedBytes + cached);
  }, [dismissRun, endTour, readOnly, stopPageRealtime, user?.userId]);

  const resolveLeave = useCallback((choice) => {
    const prompt = leavePromptRef.current;
    setLeavePrompt(null);
    if (!prompt) return;
    if (choice === "stop") stopRealtimeMode(pageIdRef.current);
    switchTab(prompt.tabId, prompt.revealId);
  }, [stopRealtimeMode, switchTab]);

  const replayTab = useCallback(() => {
    if (readOnly) return;
    const page = pageIdRef.current;
    const reporter = createRunReporter((feed) => {
      setRunFeed(feed);
    });
    const planLimit = getHistoricalPullRowLimit(user, { isDemo: !!(ctx?.landingDemo || ctx?.isDemo) });
    void replayTabSheets(blocksByPageRef.current[page] || [], {
      planLimit,
      reporter,
      onSheet(id, cells, rowCount, records, query, extra) {
        setBlocksByPage((prev) => {
          const list = prev[page] || [];
          const current = list.find((block) => block.id === id);
          if (!current && extra?.columns?.length) {
            const originY = list.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0) + 24), CLIP.originY);
            const placed = layoutRunSheets(
              [{
                id,
                title: extra.title || "Sheet",
                columns: extra.columns,
                rows: extra.rows || [],
                rowCount,
                table: extra.table || query?.table,
                integrationId: extra.integrationId || "polymarket",
                query,
                ...(query?.address ? { pull: { table: extra.table || query.table, address: query.address, kind: "profile" } } : {}),
                keepAllRows: true,
                span: "half",
              }],
              { originY, ownerScope: user?.userId || signedInRef.current || "local" },
            );
            return { ...prev, [page]: [...list, ...placed] };
          }
          if (!current) return prev;
          const nextSheet = {
            ...current,
            cells,
            ...(Array.isArray(records) ? { records } : {}),
            ...(extra?.title ? { title: extra.title } : {}),
            ...(extra?.columns?.length ? { columns: extra.columns } : {}),
            ...(query && typeof query === "object" ? { query: { ...(current.query || {}), ...query } } : {}),
          };
          const tokens = sheetAssetIds(nextSheet);
          const table = current.table || current.pull?.table || "";
          const address = String(query?.address || "").trim();
          const wallet = /^0x[a-fA-F0-9]{40}$/.test(address) ? address : "";
          const pull = table
            ? {
                ...(current.pull || {}),
                table,
                ...(tokens.length ? { tokens } : {}),
                ...(wallet ? { address: wallet, kind: "profile" } : {}),
              }
            : current.pull;
          return {
            ...prev,
            [page]: list.map((block) =>
              block.id === id ? { ...nextSheet, rowCount, pulledAt: Date.now(), ...(pull ? { pull } : {}) } : block,
            ),
          };
        });
      },
    });
  }, [ctx?.isDemo, ctx?.landingDemo, readOnly, user]);

  const revealBlock = useCallback((id, nextPageId) => {
    if (!id) return;
    let page = nextPageId || pageIdRef.current;
    if (!nextPageId) {
      for (const [pageKey, list] of Object.entries(blocksByPageRef.current || {})) {
        if ((list || []).some((block) => block.id === id)) {
          page = pageKey;
          break;
        }
      }
    }
    if (page !== pageIdRef.current) {
      requestTab(tabIdFromPage(page), id);
      return;
    }
    pendingRevealRef.current = "";
    setSelectedId(id);
    setSpotlightId(id);
    setRevealNonce((nonce) => nonce + 1);
  }, [requestTab]);

  const focusSheetRow = useCallback((sheetId, row) => {
    const id = String(sheetId || "");
    const index = Number(row);
    if (!id || !Number.isFinite(index)) return;
    setSheetRowFocus({ sheetId: id, row: index, nonce: Date.now() });
    revealBlock(id);
  }, [revealBlock]);

  useEffect(() => {
    const id = pendingRevealRef.current;
    if (!id) return undefined;
    if (!(blocksByPage[pageId] || []).some((block) => block.id === id)) return undefined;
    pendingRevealRef.current = "";
    setSpotlightId(id);
    setRevealNonce((nonce) => nonce + 1);
    return undefined;
  }, [blocksByPage, pageId]);

  useEffect(() => {
    if (!spotlightId) return undefined;
    const timer = window.setTimeout(() => setSpotlightId(null), 1800);
    return () => window.clearTimeout(timer);
  }, [spotlightId, revealNonce]);

  const renameDashboard = useCallback((next) => {
    setDashboardName(String(next || "").trim().slice(0, 120) || "Untitled");
  }, []);

  /** Place/search auto-title only when the project is still Untitled (never overwrite a user name). */
  const renameDashboardIfUntitled = useCallback(
    (next) => {
      const current = String(liveRef.current?.dashboardName ?? dashboardName ?? "").trim();
      if (!isUntitledDashboardName(current)) return false;
      renameDashboard(next);
      return true;
    },
    [dashboardName, renameDashboard],
  );

  const saveNow = useCallback(async () => {
    const live = liveRef.current;
    writeLocalDashboard(live.store || "local", draftFromLive(live));
    if (!live.owner || live.owner === "local") return { ok: true };
    while (savingRef.current) await savingRef.current;
    return flushSave();
  }, [flushSave]);

  useEffect(() => {
    setBlocksByPage((prev) => {
      let changed = false;
      const next = {};
      for (const [page, list] of Object.entries(prev || {})) {
        const unique = assignUniqueIds(list);
        if (unique.some((block, index) => block !== (list || [])[index])) changed = true;
        next[page] = unique;
      }
      return changed ? next : prev;
    });
  }, [blocks.length, pageId, ready]);

  /** Anything saved in any tab of this project, counting tabs whose blocks are still loading. */
  const hasContent = pendingTabs.length > 0 || Object.values(blocksByPage).some((list) => Array.isArray(list) && list.length > 0);

  const value = useMemo(
    () => ({
      tool,
      setTool,
      hasContent,
      handDown,
      setHandDown,
      dashboardName,
      renameDashboard,
      renameDashboardIfUntitled,
      saveNow,
      deleteTab,
      clearTab,
      readOnly,
      ready,
      loadStage,
      tabLoading: pendingTabs.includes(tabIdFromPage(pageId)),
      markTabSettled,
      pageId,
      tabs,
      previewTabs,
      previewActiveId,
      blocks,
      blocksByPage,
      chartProjectId: project?.id || projectIdRef.current || "",
      getDocumentRevision: () => revisionRef.current,
      isDocumentDirty: () => dirtyRef.current,
      getLiveBlock,
      tables,
      selectedId,
      setSelectedId,
      focusBlock,
      revealBlock,
      focusSheetRow,
      sheetRowFocus,
      spotlightId,
      revealNonce,
      realtimeById,
      realtimeModeByPage,
      startRealtimeMode,
      stopRealtimeMode,
      promptRealtimePlace,
      chartLiveChoice,
      requestTab,
      resolveLeave,
      leavePrompt,
      replayTab,
      startSheetRealtime,
      stopSheetRealtime,
      renameId,
      setRenameId,
      addBlock,
      createChart,
      openChartCreation,
      chartCreationId: chartCreation?.id || null,
      chartCreationInitial: !!chartCreation?.initial,
      addTradeAlertsPanel,
      appendTradeAlerts,
      acknowledgeTradeAlerts,
      placeIntegrationSheets,
      revealRunSheets,
      registerTables,
      runFeed,
      reportRun,
      replayReady,
      armReplay,
      replayRun,
      dismissRun,
      tour,
      startTour,
      setTourStep,
      endTour,
      getPageId,
      updateBlock,
      applyPersistedChartPatch,
      applyPersistedWorkspaceMutation,
      mergeMissingServerBlocks,
      getLiveBlock,
      fitBlock,
      replacePageBlocks,
      relayoutPage,
      setTabMargins,
      duplicateBlock,
      blocksForTab,
      duplicateTabExact,
      appendCalculationSheetsFromDuplicateRerun,
      removeBlock,
      createChartFromBlock,
      generateChartsForSheets,
      formulaSession,
      beginFormulaEdit,
      updateFormulaDraft,
      insertFormulaReference,
      endFormulaEdit,
      equationsCatalogOpen,
      openEquationsCatalog,
      closeEquationsCatalog,
      formulaIntroById,
      dismissFormulaIntro,
    }),
    [chartCreation, chartLiveChoice, createChart, openChartCreation, fitBlock, replacePageBlocks, relayoutPage, setTabMargins, addBlock, addTradeAlertsPanel, appendTradeAlerts, acknowledgeTradeAlerts, appendCalculationSheetsFromDuplicateRerun, applyRealtimePlace, armReplay, beginFormulaEdit, blocks, blocksByPage, blocksForTab, clearTab, closeEquationsCatalog, createChartFromBlock, dashboardName, deleteTab, dismissFormulaIntro, dismissRun, duplicateBlock, duplicateTabExact, endFormulaEdit, endTour, equationsCatalogOpen, focusBlock, focusSheetRow, formulaIntroById, formulaSession, generateChartsForSheets, applyPersistedChartPatch, applyPersistedWorkspaceMutation, mergeMissingServerBlocks, getLiveBlock, getPageId, handDown, hasContent, insertFormulaReference, leavePrompt, loadStage, markTabSettled, openEquationsCatalog, pageId, pendingTabs, placeIntegrationSheets, previewActiveId, previewTabs, promptRealtimePlace, readOnly, ready, realtimeById, realtimeModeByPage, registerTables, removeBlock, renameDashboard, renameDashboardIfUntitled, renameId, replayReady, replayRun, replayTab, reportRun, requestTab, resolveLeave, revealBlock, revealNonce, revealRunSheets, runFeed, saveNow, selectedId, sheetRowFocus, spotlightId, setTourStep, startRealtimeMode, startSheetRealtime, startTour, stopRealtimeMode, stopSheetRealtime, tables, tabs, tool, tour, updateBlock, updateFormulaDraft],
  );

  return (
    <WorkspaceCanvasContext.Provider value={value}>
      <style>{SHEET_ARRIVE_CSS}</style>
      <WorkspaceJarvisHost canvas={value} />
      {children}
      {chartCreation ? (
        <ChartCreationHost
          key={chartCreation.id}
          session={chartCreation}
          projectId={project?.id || projectIdRef.current || ""}
          onClose={closeChartCreation}
          pendingTabs={pendingTabs}
          fetchPendingTab={fetchPendingTab}
          setBlocksByPage={setBlocksByPage}
        />
      ) : null}
      <RealtimePlaceDialog
        open={Boolean(realtimePlacePrompt?.feeds?.length)}
        feeds={realtimePlacePrompt?.feeds || []}
        chart={!!realtimePlacePrompt?.chart}
        onOpenChange={(next) => {
          if (next) return;
          if (realtimePlacePrompt?.chart) {
            applyRealtimePlace(Object.fromEntries((realtimePlacePrompt.feeds || []).map((feed) => [feed.id, false])));
            return;
          }
          setRealtimePlacePrompt(null);
        }}
        onApply={applyRealtimePlace}
      />
      {leavePrompt ? (
        <div
          data-realtime-leave-prompt=""
          className="fixed inset-0 z-[700] flex items-center justify-center bg-black/40 p-6"
        >
          <div
            role="dialog"
            aria-labelledby="realtime-leave-title"
            className="w-full max-w-md rounded-xl border border-border/70 bg-background p-6 shadow-sm"
          >
            <h2 id="realtime-leave-title" className="text-[15px] font-semibold text-foreground">
              Realtime mode is on
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              This tab is still pulling live data. Stop the pulls, or keep them running while you leave.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                className="inline-flex h-8 items-center rounded-md border border-border/70 px-3 text-[13px] font-medium hover:bg-muted"
                onClick={() => resolveLeave("stop")}
              >
                Stop pulls
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center rounded-md bg-[#0d99ff] px-3 text-[13px] font-medium text-white hover:bg-[#0b87e0]"
                onClick={() => resolveLeave("keep")}
              >
                Keep running
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceCanvasContext.Provider>
  );
}

function EditableText({ value, onChange, className, placeholder, style }) {
  const canvas = useWorkspaceCanvas();
  const ref = useRef(null);
  useEffect(() => {
    if (canvas?.readOnly) return;
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    if (el.textContent !== value) el.textContent = value || "";
  }, [canvas?.readOnly, value]);
  if (canvas?.readOnly) {
    return <div className={className} style={style}>{value || placeholder || ""}</div>;
  }
  return (
    <div
      ref={ref}
      data-editable=""
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={value ? undefined : placeholder || "Edit text"}
      className={cn("cursor-text outline-none", className)}
      style={style}
      onBlur={(e) => onChange(e.currentTarget.textContent || "")}
    />
  );
}

function chartSnapshotKey(chart) {
  if (chart?.kind === "order-book") {
    const bid = chart.bids?.[0];
    const ask = chart.asks?.[0];
    const bidDepth = chart.bids?.[chart.bids.length - 1]?.total ?? 0;
    const askDepth = chart.asks?.[chart.asks.length - 1]?.total ?? 0;
    return `order-book|${chart.bids?.length || 0}|${chart.asks?.length || 0}|${bid?.price}|${bid?.size}|${ask?.price}|${ask?.size}|${bidDepth}|${askDepth}|${chart.symbol || ""}`;
  }
  const candles = chart?.candles;
  if (candles?.length) {
    const last = candles[candles.length - 1];
    return `${chart.kind}|${candles.length}|${last.t}|${last.close}|${last.volume}|${chart.volumeLabel || ""}`;
  }
  const points = chart?.points;
  if (!points?.length) return "";
  const last = points[points.length - 1];
  return `${chart.kind}|${points.length}|${last.time || last.label}|${last.price ?? last.value}|${chart.sizeTitle || ""}`;
}

function formatPulledAt(value) {
  const time = Number(value);
  if (!Number.isFinite(time) || time <= 0) return "";
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function shownRowCount(block) {
  const stored = Array.isArray(block?.records) ? block.records.length : 0;
  const counted = Number(block?.rowCount) || 0;
  if (stored) return Math.max(stored, counted);
  if (block?.cells && typeof block.cells === "object") return filledRowCount(block.cells);
  return counted;
}

const filledRowCounts = new WeakMap();

function filledRowCount(cells) {
  if (!cells || typeof cells !== "object") return 0;
  const known = filledRowCounts.get(cells);
  if (known != null) return known;
  const rows = new Set();
  for (const [key, value] of Object.entries(cells)) {
    if (value == null || String(value).trim() === "") continue;
    const row = Number(String(key).split(",")[1]);
    if (Number.isFinite(row)) rows.add(row);
  }
  filledRowCounts.set(cells, rows.size);
  return rows.size;
}

function customBlockTitle(title, fallback) {
  const text = String(title || "").trim();
  if (!text || text === fallback) return "";
  return text;
}

function SheetSkeleton() {
  return (
    <div className="min-h-0 flex-1 overflow-hidden" aria-hidden>
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex items-center gap-3 border-b border-border/40 px-3 py-2.5 last:border-0">
          <span className="w-5 text-[12px] text-muted-foreground/70">{index + 1}</span>
          <span className="h-3 animate-pulse rounded bg-muted" style={{ width: `${42 - index * 2}%`, animationDelay: `${index * 70}ms` }} />
          <span className="h-3 w-[16%] animate-pulse rounded bg-muted" style={{ animationDelay: `${index * 90}ms` }} />
          <span className="h-3 flex-1 animate-pulse rounded bg-muted" style={{ animationDelay: `${index * 110}ms` }} />
        </div>
      ))}
    </div>
  );
}

function liveSession(canvas, blockId) {
  if (!canvas?.realtimeById || !blockId) return null;
  return canvas.realtimeById[realtimeSessionKey(canvas.pageId, blockId)] || null;
}

/**
 * Bust `memo(BlockContent)` when a sheet's live tape changes.
 * Chart blocks keep stable props while their source session updates — without a
 * signature prop, memo skips and trade-line charts freeze even as alerts fire.
 */
function liveFeedSignature(session) {
  if (!session) return "";
  if (session.datasetId) {
    const revision = Number(session.datasetRevision) || liveTradeDatasetStore.getRevision(session.datasetId) || 0;
    // Prefer dataset revision so sheet + chart stay aligned without cloning the tape into context.
    if (!session.running && !revision) return "";
    return `d:${session.datasetId}:${revision}:${session.status || ""}`;
  }
  if (!session.running) return "";
  const records = session.liveRecords;
  if (Array.isArray(records) && records.length) {
    const head = records[0] || {};
    const headKey = [
      head.trade_id,
      head.transaction_hash,
      head.observed_at,
      head.created_time,
      head.timestamp,
      head.price ?? head.yes_price_dollars ?? head.yes_price,
      head.size ?? head.count_fp,
    ]
      .map((part) => String(part ?? "").trim())
      .filter(Boolean)
      .join("|");
    return `r:${records.length}:${headKey}`;
  }
  if (session.liveCells && typeof session.liveCells === "object") {
    return `c:${Object.keys(session.liveCells).length}:${session.status || ""}`;
  }
  return `s:${session.status || "live"}`;
}

function MarketLifeBar({ sheet, session, enabled }) {
  const life = sheetLife(sheet);
  const streaming = !!session?.running;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!streaming || !life?.closeMs) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [streaming, life?.closeMs]);
  if (!enabled && !session?.notice) return null;
  const countdown = streaming ? lifeCountdown(life, now) : "";
  const notice = session?.notice || (life?.stopped ? closedLifeMessage(life?.outcome) : "");
  if (notice && (session?.closed || life?.stopped)) {
    return <div className="border-b border-border/70 bg-muted/70 px-3 py-1.5 text-[12px] leading-5 text-foreground">{notice}</div>;
  }
  if (!countdown) return null;
  return <div className="border-b border-border/70 px-3 py-1 text-[12px] text-muted-foreground">{countdown}</div>;
}

function liveBlock(block, canvas) {
  const datasetId = String(block?.datasetId || "").trim();
  if (datasetId) {
    const count = liveTradeDatasetStore.selectCount(datasetId);
    if (count > 0) {
      // Do not flatten the live tape into React props on every tick — grid/chart
      // read the store by datasetId (indexed / deltas). Keep prior saved records.
      return {
        ...block,
        datasetId,
        datasetRevision: liveTradeDatasetStore.getRevision(datasetId),
        rowCount: Math.max(Number(block?.rowCount) || 0, count),
        cells: null,
      };
    }
  }
  const session = liveSession(canvas, block?.id);
  if (Array.isArray(session?.liveRecords) && session.liveRecords.length) {
    return { ...block, records: session.liveRecords };
  }
  if (!session?.liveCells) return block;
  return { ...block, cells: session.liveCells, records: null };
}

function ChartCreationHost({ session, projectId, onClose, pendingTabs, fetchPendingTab, setBlocksByPage }) {
  const canvas = useWorkspaceCanvas();
  const { blocksByPage, tabs, tables } = canvas;
  const chart = (blocksByPage[session.pageId] || []).find((block) => block.id === session.id);

  useEffect(() => {
    pendingTabs.forEach((tabId) => fetchPendingTab(tabId));
  }, [fetchPendingTab, pendingTabs]);

  const missing = !chart;
  useEffect(() => {
    // Chart pulls can switch tabs while sheets land. Keep the editor open so the
    // default chart for that pull can still open when no chart was created first.
    if (missing) onClose();
  }, [missing, onClose]);

  const pages = useMemo(() => {
    const out = {};
    for (const [page, list] of Object.entries(blocksByPage || {})) {
      if (!Array.isArray(list)) continue;
      out[tabIdFromPage(page)] = list.map((block) => {
        if (block?.type !== "sheet") return block;
        const datasetId = String(block.datasetId || "").trim();
        if (datasetId) {
          const count = liveTradeDatasetStore.selectCount(datasetId);
          if (count > 0) {
            const records = [];
            for (let i = 0; i < Math.min(count, 1000); i += 1) {
              const row = liveTradeDatasetStore.getRowAt(datasetId, i);
              if (row) records.push(row);
            }
            if (records.length) return { ...block, records, rowCount: Math.max(Number(block.rowCount) || 0, count) };
          }
        }
        return liveBlock(block, { ...canvas, pageId: page });
      });
    }
    return out;
    // Live data is read when the canvas changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocksByPage, canvas?.realtimeById]);

  const onChange = useCallback(
    (chartData) => {
      setBlocksByPage((prev) => ({
        ...prev,
        [session.pageId]: (prev[session.pageId] || []).map((block) =>
          block.id === session.id ? { ...block, chartData } : block,
        ),
      }));
    },
    [session.id, session.pageId, setBlocksByPage],
  );

  const onDesignChange = useCallback(
    (chartDesign) => {
      setBlocksByPage((prev) => ({
        ...prev,
        [session.pageId]: (prev[session.pageId] || []).map((block) =>
          block.id === session.id ? { ...block, chartDesign } : block,
        ),
      }));
    },
    [session.id, session.pageId, setBlocksByPage],
  );

  const onAddBlankSheet = useCallback(() => {
    const id = newId();
    const blank = createCalculationSheetFields();
    setBlocksByPage((prev) => {
      const list = prev[session.pageId] || [];
      const bottom = list.reduce((max, block) => Math.max(max, (block.y || 0) + (block.h || 0)), 0);
      const block = {
        id,
        type: "sheet",
        x: canvasGridMetrics().x0,
        y: list.length ? bottom + 24 : 72,
        w: BLOCK_SIZE.chart.w,
        h: 280,
        title: "Data sheet",
        body: "",
        columns: blank.columns,
        cells: {},
        rowCount: 8,
      };
      return { ...prev, [session.pageId]: [...list, block] };
    });
    return id;
  }, [session.pageId, setBlocksByPage]);

  const onUpdateBlankSheet = useCallback(
    (id, cells, rowCount) => {
      setBlocksByPage((prev) => {
        let changed = false;
        const next = {};
        for (const [page, list] of Object.entries(prev || {})) {
          next[page] = (list || []).map((block) => {
            if (block?.id !== id || block?.type !== "sheet") return block;
            changed = true;
            return { ...block, cells, rowCount, records: null };
          });
        }
        return changed ? next : prev;
      });
    },
    [setBlocksByPage],
  );

  const onRenameSheetColumn = useCallback(
    (id, index, title) => {
      const nextTitle = String(title || "").trim().slice(0, 80);
      if (!nextTitle || !Number.isInteger(index) || index < 0) return;
      setBlocksByPage((prev) => {
        let changed = false;
        const next = {};
        for (const [page, list] of Object.entries(prev || {})) {
          next[page] = (list || []).map((block) => {
            if (block?.id !== id || block?.type !== "sheet" || !Array.isArray(block.columns)) return block;
            const column = block.columns[index];
            if (!column || String(column.title || "") === nextTitle) return block;
            changed = true;
            const previous = String(column.title || "");
            const columns = block.columns.map((item, col) => (col === index ? { ...item, title: nextTitle } : item));
            let records = block.records;
            if (Array.isArray(records) && previous) {
              records = records.map((record) => {
                if (!record || typeof record !== "object" || Array.isArray(record) || !(previous in record)) return record;
                const copy = { ...record, [nextTitle]: record[previous] };
                delete copy[previous];
                return copy;
              });
            }
            return { ...block, columns, ...(records !== block.records ? { records } : {}) };
          });
        }
        return changed ? next : prev;
      });
    },
    [setBlocksByPage],
  );

  if (!chart) return null;
  return (
    <ChartCreationMode
      chart={chart}
      initial={session.initial}
      startedAt={session.startedAt}
      projectId={projectId}
      pages={pages}
      tabs={tabs}
      tables={tables}
      loadingSheets={pendingTabs.length > 0}
      onChange={onChange}
      onDesignChange={onDesignChange}
      onClosed={onClose}
      onAddBlankSheet={onAddBlankSheet}
      onUpdateBlankSheet={onUpdateBlankSheet}
      onRenameSheetColumn={onRenameSheetColumn}
    />
  );
}

const rememberedMarkets = new Set();

function useRememberMarket(block) {
  const canvas = useWorkspaceCanvas();
  const complete = marketMetaComplete(block);
  const updateRef = useRef(canvas?.updateBlock);
  updateRef.current = canvas?.updateBlock;
  const stopRef = useRef(canvas?.stopSheetRealtime);
  stopRef.current = canvas?.stopSheetRealtime;
  const blockRef = useRef(block);
  blockRef.current = block;
  useEffect(() => {
    const snapshot = blockRef.current;
    if (canvas?.readOnly || complete || snapshot?.type !== "sheet" || rememberedMarkets.has(snapshot.id)) return undefined;
    rememberedMarkets.add(snapshot.id);
    void enqueueMarketLookup(() => lookupSheetMarket(snapshot))
      .then((meta) => {
        if (!meta) {
          rememberedMarkets.delete(snapshot.id);
          return;
        }
        updateRef.current?.(snapshot.id, marketMetaPatch(snapshot, meta));
        if (meta.closed) stopRef.current?.(snapshot.id);
      })
      .catch(() => {
        rememberedMarkets.delete(snapshot.id);
      });
    return undefined;
  }, [block?.id, canvas?.readOnly, complete]);
}

function SheetMarketCaption({ block }) {
  const life = sheetLife(block);
  const ticking = !!(life && !life.stopped && life.closeMs && life.closeMs > Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [ticking, life?.closeMs]);
  const caption = sheetMarketCaption(block, now);
  if (!caption) return null;
  return (
    <span className="min-w-0 truncate text-[12px] font-normal text-muted-foreground" title={caption}>
      {caption}
    </span>
  );
}

function SheetPresentation({ sheet, dataset, hidden, readOnly, onHideColumn }) {
  if (dataset?.datasetType === "trader_activity") {
    return <ActivityRichTableView sheet={sheet} dataset={dataset} />;
  }
  if (dataset?.datasetType === "markets" || dataset?.datasetType === "events" || dataset?.datasetType === "series") {
    return (
      <CatalogRichTableView
        sheet={sheet}
        dataset={dataset}
        hidden={hidden}
        readOnly={readOnly}
        onHideColumn={onHideColumn}
      />
    );
  }
  return (
    <VisualTableView
      sheet={sheet}
      dataset={dataset}
      hidden={hidden}
      readOnly={readOnly}
      onHideColumn={onHideColumn}
    />
  );
}

const FORMULA_INTRO_HINT = "Type = for formulas · click tab columns to insert refs";
const FORMULA_INTRO_MS = 5000;

function SheetFormulaIntroTip({ sheetId }) {
  const canvas = useWorkspaceCanvas();
  const dismissFormulaIntro = canvas?.dismissFormulaIntro;
  const show = !canvas?.readOnly && !!sheetId && !!canvas?.formulaIntroById?.[sheetId];
  useEffect(() => {
    if (!show) return undefined;
    const timer = window.setTimeout(() => dismissFormulaIntro?.(sheetId), FORMULA_INTRO_MS);
    return () => window.clearTimeout(timer);
  }, [dismissFormulaIntro, sheetId, show]);
  if (!show) return null;
  return (
    <span className="min-w-0 truncate text-[11px] text-muted-foreground" aria-live="polite">
      <TypingAnimation
        startOnView={false}
        typeSpeed={36}
        showCursor
        blinkCursor
        cursorStyle="line"
        className="truncate text-[11px] text-muted-foreground"
      >
        {FORMULA_INTRO_HINT}
      </TypingAnimation>
    </span>
  );
}

function SheetBlockBody({ block, onChange, booting }) {
  const canvas = useWorkspaceCanvas();
  const bodyRef = useRef(null);
  useRememberMarket(block);
  const session = liveSession(canvas, block.id);
  const view = liveBlock(block, canvas);
  const running = !!session?.running;
  const closed = sheetMarketClosed(block);
  const hasRealtime = !canvas?.readOnly && !closed && !!realtimeSheetForBlock(block, canvas?.blocks || []);
  const alertsSheet = isTradeAlertsSheet(block);
  const alertsNewCount = Math.max(0, Math.floor(Number(block.alertsNewCount) || 0));
  const hasAlertsPanel = useMemo(
    () => !!(canvas?.blocks || []).some((item) => isTradeAlertsSheet(item)),
    [canvas?.blocks],
  );
  const tradeAlertsOn = isSheetTradeAlertSource(block) && running && !canvas?.readOnly;
  const liveTradeRows = Array.isArray(session?.liveRecords) ? session.liveRecords : [];
  const tradeAlertsReady = tradeAlertsOn && Array.isArray(session?.liveRecords);
  const tradeAlertMeta = useMemo(
    () => ({
      venueHint: String(block.integrationId || block.provenance?.integrationId || "").trim(),
      sourceTitle: String(block.title || "Trades").trim() || "Trades",
      sourceSheetId: String(block.id || ""),
    }),
    [block.id, block.integrationId, block.provenance?.integrationId, block.title],
  );
  const tradeAlerts = useSheetTradeAlerts({
    rows: liveTradeRows,
    ready: tradeAlertsReady,
    sheetId: String(block.id || ""),
    title: tradeAlertMeta.sourceTitle,
    venue: tradeAlertMeta.venueHint,
    viewRef: bodyRef,
    hasAlertsPanel,
    onAddAlertsPanel: (trades) => {
      canvas?.addTradeAlertsPanel?.(trades, tradeAlertMeta);
    },
    onAppendAlerts: (trades) => {
      canvas?.appendTradeAlerts?.(trades, tradeAlertMeta);
    },
  });
  useEffect(() => {
    if (!alertsSheet || !alertsNewCount) return;
    if (canvas?.selectedId !== block.id) return;
    canvas?.acknowledgeTradeAlerts?.(block.id);
  }, [alertsNewCount, alertsSheet, block.id, canvas, canvas?.selectedId]);
  // Widen Alerts panels created at the old ~1/8 span so rich-table columns fit.
  useEffect(() => {
    if (!alertsSheet || canvas?.readOnly) return;
    const want = widthForSpan(TRADE_ALERTS_COL_SPAN);
    if ((block.w || 0) >= want - 1) return;
    onChange({ w: want });
  }, [alertsSheet, block.w, canvas?.readOnly, onChange]);
  const pulled = formatPulledAt(block.pulledAt);
  const shownCount = shownRowCount(view);
  const label = useTradeSheetLabel(usesHistoricalTradeSheet(block) ? block.id : "", shownCount);
  const dataset = booting ? null : describeSheet(view);
  const marketCard = isMarketCardSheet(block) || isMarketCardSheet(view);
  const visual = !marketCard && !alertsSheet && block.presentation === "visual" && hasVisualTable(dataset);
  if (marketCard) {
    return (
      <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col">
        {booting ? <SheetSkeleton /> : <CrossVenueMarketSummarySheetBody sheet={view} />}
      </div>
    );
  }
  return (
    <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col">
      <div className="relative z-[2] flex items-center gap-2 border-b border-border/70 px-3 py-2">
        <Table2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <EditableText
          value={alertsSheet || isCalculationSheet(block) ? block.title : customBlockTitle(block.title, "Data sheet")}
          placeholder={alertsSheet ? "Alerts" : isCalculationSheet(block) ? "Calculation" : ""}
          onChange={(title) => onChange({ title })}
          className="min-w-[1.25rem] max-w-[42%] shrink truncate text-[13px] font-semibold text-foreground"
        />
        {alertsSheet && alertsNewCount ? (
          <span
            className="shrink-0 rounded-md bg-[#0d99ff]/12 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#0b7fd4]"
            title="New alerts since you last focused this sheet"
          >
            {alertsNewCount} new
          </span>
        ) : null}
        <SheetFormulaIntroTip sheetId={block.id} />
        <span
          className={cn(
            "ml-auto flex min-w-0 max-w-[68%] items-center justify-end gap-2 text-[12px] tabular-nums text-muted-foreground transition-[padding] duration-200 ease-out",
            canvas?.readOnly ? "pr-1" : alertsSheet ? "pr-10" : "pr-8",
            hasRealtime &&
              (running
                ? "pr-[3.75rem]"
                : "group-hover/block:pr-[3.75rem] group-focus-within/block:pr-[3.75rem]"),
          )}
        >
          <SheetMarketCaption block={block} />
          {running ? <span className="shrink-0 text-[11px] font-medium text-emerald-600">Live</span> : null}
          {tradeAlertsOn ? (
            <SheetTradeAlertsToggle paused={tradeAlerts.paused} onChange={tradeAlerts.setPaused} />
          ) : null}
          <span className="shrink-0 whitespace-nowrap">
            {booting
              ? "Loading…"
              : alertsSheet
                ? `${Array.isArray(block.records) ? block.records.length : 0} alert${
                    (Array.isArray(block.records) ? block.records.length : 0) === 1 ? "" : "s"
                  }`
                : label}
          </span>
          {pulled && visual ? <span className="shrink-0 whitespace-nowrap">Pulled {pulled}</span> : null}
          {pulled && !visual ? (
            <span
              className={cn(
                "grid shrink-0 grid-cols-[0fr] opacity-0 transition-[grid-template-columns,opacity] duration-200 ease-out",
                "group-hover/block:grid-cols-[1fr] group-hover/block:opacity-100",
                "group-focus-within/block:grid-cols-[1fr] group-focus-within/block:opacity-100",
              )}
            >
              <span className="min-w-0 overflow-hidden">
                <span className="whitespace-nowrap">Pulled {pulled}</span>
              </span>
            </span>
          ) : null}
        </span>
        {alertsSheet && !canvas?.readOnly ? (
          <button
            type="button"
            data-block-close=""
            aria-label="Close Alerts panel"
            title="Close Alerts panel"
            className="absolute right-2 top-1/2 z-[30] inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              canvas?.removeBlock?.(block.id);
            }}
          >
            <X className="size-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
      <MarketLifeBar sheet={block} session={session} enabled={hasRealtime} />
      {booting ? (
        <SheetSkeleton />
      ) : alertsSheet ? (
        <AlertsRichTableView records={block.records} />
      ) : visual ? (
        <SheetPresentation
          sheet={view}
          dataset={dataset}
          hidden={block.visualHidden}
          readOnly={!!canvas?.readOnly}
          onHideColumn={(id) => {
            const next = new Set(Array.isArray(block.visualHidden) ? block.visualHidden : []);
            next.add(id);
            onChange({ visualHidden: [...next] });
          }}
        />
      ) : (
        <DashboardSheetGrid
          block={view}
          onChange={onChange}
          readOnly={!!canvas?.readOnly}
        />
      )}
    </div>
  );
}

function TextSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-3 py-3" aria-hidden>
      <span className="h-3 w-[72%] animate-pulse rounded bg-muted" />
      <span className="h-3 w-[54%] animate-pulse rounded bg-muted" style={{ animationDelay: "80ms" }} />
      <span className="h-3 w-[36%] animate-pulse rounded bg-muted" style={{ animationDelay: "160ms" }} />
    </div>
  );
}

function ChartSkeleton() {
  const bars = [42, 68, 50, 84, 58, 74];
  return (
    <div className="mx-3 mb-3 flex min-h-16 flex-1 items-end gap-2" aria-hidden>
      {bars.map((height, index) => (
        <span
          key={height}
          className="flex-1 animate-pulse rounded-t bg-muted"
          style={{ height: `${height}%`, animationDelay: `${index * 80}ms` }}
        />
      ))}
    </div>
  );
}

function BlockBody({ block, onChange, booting, liveSig: _liveSig }) {
  void _liveSig;
  if (block.type === "text") {
    if (booting) return <TextSkeleton />;
    const formatted = {
      textVariant: block.textVariant === "heading" ? "heading" : "paragraph",
      textTheme: block.textTheme,
      body: block.body,
    };
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EditableText
          value={block.body}
          placeholder="Text"
          onChange={(body) => onChange({ body })}
          className={cn("min-h-8 whitespace-pre-wrap px-3 py-2 leading-relaxed text-foreground", getFreeTextRowEditorClasses(formatted))}
          style={getFreeTextRowEditorStyle(formatted)}
        />
      </div>
    );
  }

  if (block.type === "sheet") {
    return <SheetBlockBody block={block} onChange={onChange} booting={booting} />;
  }

  if (block.type === "source") {
    return (
      <div className="flex items-start gap-2 px-3 py-3">
        <Database className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <EditableText
            value={block.title}
            placeholder="Data source"
            onChange={(title) => onChange({ title })}
            className="text-[13px] font-semibold text-foreground"
          />
          <EditableText
            value={block.body}
            placeholder="Connect a source"
            onChange={(body) => onChange({ body })}
            className="mt-0.5 text-[12px] text-muted-foreground"
          />
        </div>
      </div>
    );
  }

  if (isChartCreationBlock(block)) return <ChartCreationBlockBody block={block} onChange={onChange} />;
  return <ChartBlockBody block={block} onChange={onChange} booting={booting} />;
}

function SavedChartDesign({ block, compact = true }) {
  const canvas = useWorkspaceCanvas();
  const pages = useMemo(() => {
    const selected = block.chartData?.selected;
    if (!selected || selected.kind !== "sheet" || selected.projectId) return {};
    const out = {};
    for (const [page, list] of Object.entries(canvas?.blocksByPage || {})) {
      if (!Array.isArray(list)) continue;
      const tab = tabIdFromPage(page);
      const found = list.find((item) => item?.type === "sheet" && String(item.id) === String(selected.id));
      const sheets = list.filter((item) => item?.type === "sheet").map((item) => {
        if (!found || String(item.id) !== String(found.id)) return item;
        const datasetId = String(found.datasetId || "").trim();
        if (datasetId && liveTradeDatasetStore.selectCount(datasetId) > 0) {
          const count = liveTradeDatasetStore.selectCount(datasetId);
          const records = [];
          for (let i = 0; i < Math.min(count, 1000); i += 1) {
            const row = liveTradeDatasetStore.getRowAt(datasetId, i);
            if (row) records.push(row);
          }
          if (records.length) return { ...found, records, rowCount: Math.max(Number(found.rowCount) || 0, count) };
        }
        return liveBlock(found, { ...canvas, pageId: page });
      });
      if (sheets.length) out[tab] = sheets;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.chartData, canvas?.blocksByPage, canvas?.realtimeById]);
  return (
    <DashboardDesignedChart
      block={block}
      pages={pages}
      tables={canvas?.tables}
      projectId={canvas?.chartProjectId || ""}
      compact={compact}
    />
  );
}

function ChartCreationBlockBody({ block, onChange }) {
  const canvas = useWorkspaceCanvas();
  const chartPointer = useRef(null);
  const chartClickTimer = useRef(null);
  useEffect(() => () => clearTimeout(chartClickTimer.current), []);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#f7f4ef] dark:bg-[#161310]">
      <div className="flex items-center gap-2 px-3 py-2 pr-9">
        <BarChart3 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <EditableText
          value={customBlockTitle(block.title, "Chart")}
          placeholder=""
          onChange={(title) => onChange({ title })}
          className="min-w-[1.25rem] max-w-[70%] truncate text-[13px] font-semibold text-foreground"
        />
      </div>
      {canvas?.readOnly ? (
        block.chartDesign ? <SavedChartDesign block={block} /> : <EmptyChartAxes />
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Open ${block.title || "Chart"}`}
          data-open-chart-creation=""
          onClick={(event) => {
            if (event.target.closest?.("button, input, select, [role='tab'], .recharts-brush")) return;
            if (canvas?.tool !== "hand") canvas?.openChartCreation?.(block.id);
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              canvas?.openChartCreation?.(block.id);
            }
          }}
          onPointerDownCapture={(event) => {
            clearTimeout(chartClickTimer.current);
            chartPointer.current = block.chartDesign && event.button === 0 && event.isPrimary
              && !event.target.closest?.("button, input, select, [role='tab'], .recharts-brush")
              ? { x: event.clientX, y: event.clientY }
              : null;
          }}
          onPointerUpCapture={(event) => {
            const start = chartPointer.current;
            chartPointer.current = null;
            if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
            // Hover updates can replace chart elements between press and release, preventing a click.
            chartClickTimer.current = setTimeout(() => {
              if (canvas?.tool !== "hand") canvas?.openChartCreation?.(block.id);
            }, 0);
          }}
          onPointerCancelCapture={() => {
            chartPointer.current = null;
            clearTimeout(chartClickTimer.current);
          }}
          onClickCapture={() => {
            clearTimeout(chartClickTimer.current);
          }}
          className="flex min-h-0 flex-1 cursor-pointer flex-col outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0d99ff]"
        >
          {block.chartDesign ? <SavedChartDesign block={block} /> : <EmptyChartAxes />}
        </div>
      )}
    </div>
  );
}

/**
 * A block's content renders again only when its own props change, so opening the block's menu
 * or other state on the frame does not redraw its sheet or chart.
 */
const BlockContent = memo(BlockBody);
const PanelContent = memo(TerminalPanelBody);

function chartViewForBlock(block, canvas) {
  const datasetId = String(block.datasetId || "").trim();
  const source = block.sourceSheetId ? (canvas?.blocks || []).find((item) => item.id === block.sourceSheetId) : null;
  const sourceSession = source
    ? liveSession(canvas, source.id)
    : datasetId
      ? Object.values(canvas?.realtimeById || {}).find((session) => session?.datasetId === datasetId) || null
      : null;
  // New path: chart binds the shared dataset directly — works even if the source sheet UI is gone.
  // Do not flatten the live tape into chart props on every tick.
  // Also pass meta when count is 0 so reload can hydrate/register before bind (incl. chart-only).
  if (datasetId) {
    const meta = source?.type === "sheet" ? source : block;
    const count = liveTradeDatasetStore.selectCount(datasetId);
    if (count > 0 || meta) {
      return {
        source,
        sourceSession,
        chartSheet: {
          ...meta,
          type: "sheet",
          datasetId,
          datasetRevision: liveTradeDatasetStore.getRevision(datasetId),
          columns: Array.isArray(source?.columns) ? source.columns : Array.isArray(block.columns) ? block.columns : meta.columns,
          cells: count > 0 ? null : meta.cells,
          records: count > 0 ? meta.records : meta.records,
          table: source?.table || meta.table || "trades",
          title: source?.title || block.title || meta.title,
          integrationId: source?.integrationId || meta.integrationId || block.integrationId,
          pull: source?.pull || meta.pull || block.pull,
        },
      };
    }
  }
  // Legacy fallback: sourceSheetId → liveBlock(source).
  const sourceView = source?.type === "sheet" ? liveBlock(source, canvas) : null;
  return { source, sourceSession, chartSheet: sourceView };
}

function ChartCanvas({ block, onChange, booting, chartSheet, sourceSession }) {
  const canvas = useWorkspaceCanvas();
  const fitted = useRef(0);
  const fitLadder = useCallback(
    (height) => {
      const next = Math.round(Number(height) || 0);
      if (!next || fitted.current === next) return;
      fitted.current = next;
      if ((block.h || 0) >= next - 2) return;
      onChange({ h: next });
    },
    [block.h, onChange],
  );
  if (booting) return <ChartSkeleton />;
  // datasetId alone is enough on the shared-store path; sourceSheetId remains the nav/legacy link.
  if (!block.sourceSheetId && !block.datasetId) return <div className="min-h-16 flex-1 rounded-lg bg-muted/40" />;
  if (!chartSheet) return <div className="min-h-16 flex-1 rounded-lg bg-muted/40" />;
  return (
    <SheetBlockChart
      sheet={chartSheet}
      live={!!sourceSession?.running}
      lastDelta={sourceSession?.lastDelta || null}
      view={block.chartView || ""}
      annotations={block.chartDesign?.options?.annotations || []}
      vizCustom={Boolean(block.vizCustom)}
      onViewChange={(chartView) => onChange({ chartView, vizCustom: true })}
      onOpenRow={(row) => {
        if (block.sourceSheetId) canvas?.focusSheetRow?.(block.sourceSheetId, row);
      }}
      onFitHeight={block.chartView === "depth" ? undefined : fitLadder}
      snapshot={block.chart}
      onSnapshot={(chart) => {
        if (canvas?.readOnly) return;
        if (chartSnapshotKey(block.chart) === chartSnapshotKey(chart)) return;
        onChange({ chart });
      }}
    />
  );
}

function ChartBlockBody({ block, onChange, booting }) {
  const canvas = useWorkspaceCanvas();
  const { source, sourceSession, chartSheet } = chartViewForBlock(block, canvas);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 py-2">
        <BarChart3 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <EditableText
          value={customBlockTitle(block.title, "Chart")}
          placeholder=""
          onChange={(title) => onChange({ title })}
          className="min-w-[1.25rem] max-w-[70%] truncate text-[13px] font-semibold text-foreground"
        />
        {sourceSession?.running ? (
          <span
            className={cn(
              "ml-auto shrink-0 text-[11px] font-medium text-emerald-600",
              canvas?.readOnly ? "pr-1" : "pr-[3.75rem]",
            )}
          >
            Live
          </span>
        ) : null}
      </div>
      <MarketLifeBar
        sheet={source}
        session={sourceSession}
        enabled={!!source && !!realtimeSheetForBlock(source, canvas?.blocks || [])}
      />
      <ChartCanvas
        block={block}
        onChange={onChange}
        booting={booting}
        chartSheet={chartSheet}
        sourceSession={sourceSession}
      />
    </div>
  );
}

function ChartFullscreen({ block, onChange, onClose, booting }) {
  const canvas = useWorkspaceCanvas();
  const { source, sourceSession, chartSheet } = chartViewForBlock(block, canvas);
  return (
    <FullscreenFrame
      icon={<BarChart3 className="size-4 text-muted-foreground" aria-hidden />}
      title={block.title || "Chart"}
      caption={source ? <SheetMarketCaption block={source} /> : <span className="min-w-0 flex-1" />}
      meta={sourceSession?.running ? <span className="text-[12px] font-medium text-emerald-600">Live</span> : null}
      bar={
        <MarketLifeBar
          sheet={source}
          session={sourceSession}
          enabled={!!source && !!realtimeSheetForBlock(source, canvas?.blocks || [])}
        />
      }
      onClose={onClose}
    >
      <ChartCanvas
        block={block}
        onChange={onChange}
        booting={booting}
        chartSheet={chartSheet}
        sourceSession={sourceSession}
      />
    </FullscreenFrame>
  );
}

function blockLabel(block) {
  return block.type === "text" ? block.body || "Text" : block.title || "Element";
}

function FullscreenFrame({ icon, title, caption, meta, bar, onClose, children }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      data-sheet-fullscreen=""
      className="fixed inset-0 z-[640] flex flex-col bg-background"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
        {icon}
        <span className="w-fit max-w-[40%] shrink-0 truncate text-[15px] font-semibold">{title}</span>
        {caption}
        {meta}
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border/70 px-2.5 text-[13px] font-medium hover:bg-muted"
        >
          <X className="size-3.5" aria-hidden />
          Close
        </button>
      </div>
      {bar}
      <div className="flex min-h-0 flex-1 flex-col p-4">{children}</div>
    </div>,
    document.body,
  );
}

function SheetFullscreen({ block, onChange, onClose }) {
  const canvas = useWorkspaceCanvas();
  const view = liveBlock(block, canvas);
  const shownCount = shownRowCount(view);
  const label = useTradeSheetLabel(usesHistoricalTradeSheet(block) ? block.id : "", shownCount);
  const dataset = describeSheet(view);
  const visual = block.presentation === "visual" && hasVisualTable(dataset);
  const pulled = formatPulledAt(block.pulledAt);
  return (
    <FullscreenFrame
      icon={<Table2 className="size-4 text-muted-foreground" aria-hidden />}
      title={block.title || "Data sheet"}
      caption={<SheetMarketCaption block={block} />}
      meta={
        <span className="text-[12px] tabular-nums text-muted-foreground">
          {label}
          {pulled ? ` · Pulled ${pulled}` : ""}
        </span>
      }
      bar={
        <MarketLifeBar
          sheet={block}
          session={liveSession(canvas, block.id)}
          enabled={!!realtimeSheetForBlock(block, canvas?.blocks || [])}
        />
      }
      onClose={onClose}
    >
      {visual ? (
        <SheetPresentation sheet={view} dataset={dataset} hidden={block.visualHidden} readOnly />
      ) : (
        <DashboardSheetGrid block={view} onChange={onChange} />
      )}
    </FullscreenFrame>
  );
}

/** Feed charts that already showed the play tip, and feeds started once, this session. */
const feedTipsShown = new Set();
const feedsStarted = new Set();
const FEED_TIP_MS = 6000;

/** Bring a tip / ⋮ target into the user's viewport (page + nested scrollers). */
function scrollTargetIntoView(el) {
  if (!(el instanceof HTMLElement)) return;
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
}

function RealtimeToggle({ block, onMembersOnly }) {
  const canvas = useWorkspaceCanvas();
  const match = realtimeSheetForBlock(block, canvas?.blocks || []);
  const session = match ? liveSession(canvas, match.sheet.id) : null;
  const running = !!session?.running;
  const feedChart = block.type === "chart" && block.chartView === "liveline" && !!match && isPriceStreamSheet(match.sheet);
  const feedId = feedChart ? match.sheet.id : "";
  const [tip, setTip] = useState(() => feedChart && !!block.arrive && !feedTipsShown.has(block.id));
  // The run card sits over the canvas, so the tip waits until it is dismissed.
  const runCard = Boolean(canvas?.runFeed);
  useEffect(() => {
    if (!tip || runCard) return undefined;
    feedTipsShown.add(block.id);
    const timer = window.setTimeout(() => setTip(false), FEED_TIP_MS);
    return () => window.clearTimeout(timer);
  }, [tip, runCard, block.id]);
  useEffect(() => {
    if (running && feedId) feedsStarted.add(feedId);
  }, [feedId, running]);
  if (!match || canvas?.readOnly || (sheetMarketClosed(match.sheet) && !running)) return null;
  const nudge = Boolean(feedId) && !running && !feedsStarted.has(feedId);
  const showTip = tip && !running && !runCard;
  const button = (
    <button
      type="button"
      data-realtime-toggle=""
      title={showTip ? undefined : running ? "Stop realtime" : session?.status || "Start realtime"}
      aria-label={running ? "Stop realtime" : feedId ? "Start feed" : "Start realtime"}
      aria-pressed={running}
      className={cn(
        "absolute right-8 top-1.5 z-10 inline-flex size-5 items-center justify-center rounded-sm bg-background/80 transition-opacity duration-200",
        running
          ? "text-emerald-600 opacity-100"
          : nudge || showTip
            ? "lychee-play-nudge text-[#0d99ff] opacity-100"
            : "pointer-events-none text-muted-foreground opacity-0 group-hover/block:pointer-events-auto group-hover/block:opacity-100 group-focus-within/block:pointer-events-auto group-focus-within/block:opacity-100",
      )}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        setTip(false);
        // Homepage `#demo`: Realtime is members-only — show upgrade instead of starting the feed.
        if (onMembersOnly) {
          onMembersOnly();
          return;
        }
        if (running) canvas?.stopSheetRealtime?.(match.sheet.id);
        else canvas?.startSheetRealtime?.(match.sheet.id);
      }}
    >
      {running ? <Square className="size-3" /> : <Play className="size-3" />}
    </button>
  );
  if (!feedId) return button;
  return (
    <TooltipProvider>
      <Tooltip open={showTip}>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} className="!z-[520] text-xs">
          Hit play to start your feed
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const RESIZE_EDGES = [
  { edge: "n", edges: { top: true }, cursor: "ns-resize", className: "inset-x-3 top-0 h-2" },
  { edge: "s", edges: { bottom: true }, cursor: "ns-resize", className: "inset-x-3 bottom-0 h-2" },
  { edge: "e", edges: { right: true }, cursor: "ew-resize", className: "inset-y-3 right-0 w-2" },
  { edge: "w", edges: { left: true }, cursor: "ew-resize", className: "inset-y-3 left-0 w-2" },
  { edge: "nw", edges: { top: true, left: true }, cursor: "nwse-resize", className: "left-0 top-0 z-20 size-3" },
  { edge: "ne", edges: { top: true, right: true }, cursor: "nesw-resize", className: "right-0 top-0 z-20 size-3" },
  { edge: "sw", edges: { bottom: true, left: true }, cursor: "nesw-resize", className: "bottom-0 left-0 z-20 size-3" },
  { edge: "se", edges: { bottom: true, right: true }, cursor: "nwse-resize", className: "bottom-0 right-0 z-20 size-3" },
];

function CanvasBlock({ block, selected, spotlight = false, onSelect, onChange, booting = false, locked = false, exportTour = false, onExportTourDone }) {
  const canvas = useWorkspaceCanvas();
  const ctxDemo = useMyStateV2();
  const landingDemo = !!ctxDemo?.landingDemo;
  const exploreDemo = landingDemo && isLandingExploreSurface(ctxDemo?.landingDemoSurface);
  const exploreConnectDemo = landingDemo && isLandingConnectExploreSurface(ctxDemo?.landingDemoSurface);
  const exploreHolderDemo = landingDemo && isLandingTerminalExploreSurface(ctxDemo?.landingDemoSurface);
  /** Markets / Holders demo: search is just the bar — no card chrome. */
  const framelessSearch = exploreHolderDemo && block.panel === "search";
  const readOnly = !!canvas?.readOnly || locked;
  /** Landing demos keep a quiet border — no editor selection/hover chrome. */
  const calmBorder = readOnly || landingDemo;
  const dragRef = useRef(null);
  const rootRef = useRef(null);
  const blockRef = useRef(block);
  const onChangeRef = useRef(onChange);
  blockRef.current = block;
  onChangeRef.current = onChange;
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  const changeContent = useCallback((patch) => onChangeRef.current(patch), []);
  const fitContent = useCallback((h) => canvasRef.current?.fitBlock?.(blockRef.current.id, h), []);
  const liveSourceId = block.type === "chart" ? block.sourceSheetId : block.id;
  const liveSig = (() => {
    const bySource = liveSession(canvas, liveSourceId);
    if (bySource) return liveFeedSignature(bySource);
    const datasetId = String(block.datasetId || "").trim();
    if (!datasetId) return "";
    const byDataset =
      Object.values(canvas?.realtimeById || {}).find((session) => session?.datasetId === datasetId) || null;
    if (byDataset) return liveFeedSignature(byDataset);
    // Chart-alone: still bust memo when the shared store revision advances.
    const revision = liveTradeDatasetStore.getRevision(datasetId) || 0;
    return revision ? `d:${datasetId}:${revision}` : "";
  })();
  const [menuOpen, setMenuOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [resizing, setResizing] = useState(false);
  const arriveRef = useRef(!!block.arrive);
  const [dataReady, setDataReady] = useState(!block.arrive);
  useEffect(() => {
    if (dataReady) return undefined;
    const timer = window.setTimeout(() => setDataReady(true), 280);
    return () => window.clearTimeout(timer);
  }, [dataReady]);
  // A block still booting skips reading its rows; the tab's other blocks open first.
  const sheetDataset = block.type === "sheet" && !booting ? describeSheet(block) : null;
  const terminalPanel = isTerminalBlock(block);
  const panelTable = useTerminalPanelTable(block);
  const ctxState = useMyStateV2();
  const accountId = useUser()?.userId || "";
  // Read when a gesture ends, so it must see the tabs as they are then.
  const markEditedRef = useRef(null);
  markEditedRef.current = () => {
    if (isTerminalBlock(blockRef.current)) markTerminalTabEdited({ ctx: ctxState, tabId: tabIdFromPage(canvas?.pageId), accountId });
  };
  const createLabel =
    sheetDataset &&
    resolveVisualization(sheetDataset, {
      columnIds: (block.columns || []).map((column) => columnKey(column)).filter(Boolean),
    }).view === "stat-cards"
      ? "Create stats card"
      : "Create chart";
  const logLabel = visualPresentationLabel(sheetDataset);
  const logWidth = sheetDataset?.datasetType === "trader_activity" || sheetDataset?.datasetType === "markets" || sheetDataset?.datasetType === "events" || sheetDataset?.datasetType === "series"
    ? RICH_TABLE_WIDTH
    : VISUAL_TABLE_WIDTH;
  const bodyRef = useRef(null);
  const richTable = block.type === "sheet" && block.presentation === "visual" && hasVisualTable(sheetDataset);
  const exportFormats =
    block.type === "sheet"
      ? richTable
        ? IMAGE_EXPORT_FORMATS
        : SHEET_EXPORT_FORMATS
      : block.type === "chart"
        ? IMAGE_EXPORT_FORMATS
        : terminalPanel
          ? panelTable
            ? [...IMAGE_EXPORT_FORMATS, ...SHEET_EXPORT_FORMATS]
            : IMAGE_EXPORT_FORMATS
          : null;
  const runExport = async (format) => {
    try {
      if (block.type === "sheet" && !richTable) {
        await exportSheet(liveBlock(block, canvas), format);
        return;
      }
      if (panelTable && SHEET_EXPORT_FORMATS.some((item) => item.id === format)) {
        await exportSheet(panelTable, format);
        return;
      }
      await exportNodeImage(bodyRef.current, format, block.title || (block.type === "chart" ? "chart" : "table"), {
        background: rootRef.current ? getComputedStyle(rootRef.current).backgroundColor : undefined,
      });
    } catch {
      toast.error("That export didn't work. Try again.");
    }
  };

  /** Shared Members only gate for Export / Realtime / Duplicate on `#demo`. */
  const [membersFeature, setMembersFeature] = useState(null);
  const touring = exportTour && !!exportFormats && !readOnly;
  const [exportItem, setExportItem] = useState(null);
  const exportItemRef = useMemo(() => ({ current: exportItem }), [exportItem]);
  const [exportTipReady, setExportTipReady] = useState(false);
  useEffect(() => {
    setMenuOpen(touring);
  }, [touring]);
  useEffect(() => {
    if (!touring || !menuOpen || !exportItem) {
      setExportTipReady(false);
      return undefined;
    }
    // Let the menu finish its open animation so the tip lines up with the settled item.
    const timer = window.setTimeout(() => setExportTipReady(true), 220);
    return () => window.clearTimeout(timer);
  }, [touring, menuOpen, exportItem]);
  // Keep the Export ⋮ target (and tip) in view — landing page scroll often leaves them below the fold.
  useEffect(() => {
    if (!touring) return undefined;
    const menu = rootRef.current?.querySelector("[data-block-menu]");
    scrollTargetIntoView(menu);
    return undefined;
  }, [touring]);
  useEffect(() => {
    if (!exportTipReady || !exportItem) return undefined;
    const frame = window.requestAnimationFrame(() => scrollTargetIntoView(exportItem));
    return () => window.cancelAnimationFrame(frame);
  }, [exportTipReady, exportItem]);
  const endExportTour = () => {
    setMenuOpen(false);
    onExportTourDone?.();
  };

  useLayoutEffect(() => {
    const live = dragRef.current?.live;
    if (live) paintSnap(live);
  });

  useEffect(() => {
    if (canvas?.renameId !== block.id) return;
    const el = rootRef.current?.querySelector("[data-editable]");
    if (el instanceof HTMLElement) {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    canvas?.setRenameId?.(null);
  }, [block.id, canvas?.renameId, canvas?.setRenameId]);

  const paintSnap = (snapped) => {
    const el = rootRef.current;
    if (!el || !snapped) return;
    el.style.transition = "none";
    el.style.left = `${snapped.x}px`;
    el.style.top = `${snapped.y}px`;
    el.style.width = `${snapped.w}px`;
    el.style.height = `${snapped.h}px`;
  };

  const endGesture = (commit) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("pointerup", drag.onEnd);
    window.removeEventListener("pointercancel", drag.onEnd);
    window.removeEventListener("blur", drag.onEnd);
    canvas?.setHandDown?.(false);
    setLayoutGuide(false);
    if (commit && drag.moved && drag.snapped) {
      paintSnap(drag.snapped);
      const panel = isTerminalBlock(blockRef.current);
      // A panel the user sized keeps that size instead of following its content.
      onChangeRef.current(panel && drag.mode === "resize" ? { ...drag.snapped, fit: false } : drag.snapped);
      if (panel) markEditedRef.current?.();
      notifyBlockGesture(drag.mode);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setResizing(false));
      });
      return;
    }
    setResizing(false);
    if (drag.moved) {
      const current = blockRef.current;
      paintSnap({ x: current.x, y: current.y, w: current.w, h: current.h });
    }
  };

  const resizeLive = (drag, dx, dy) => {
    const edges = drag.edges || {};
    let x = drag.origX;
    let y = drag.origY;
    let w = drag.origW;
    let h = drag.origH;
    if (edges.right) w = drag.origW + dx;
    if (edges.left) {
      x = drag.origX + dx;
      w = drag.origW - dx;
    }
    if (edges.bottom) h = drag.origH + dy;
    if (edges.top) {
      y = drag.origY + dy;
      h = drag.origH - dy;
    }
    if (w < 32) {
      if (edges.left) x = drag.origX + drag.origW - 32;
      w = 32;
    }
    if (h < 32) {
      if (edges.top) y = drag.origY + drag.origH - 32;
      h = 32;
    }
    return { x, y: Math.max(0, y), w, h };
  };

  const beginGesture = (event, mode, edges) => {
    if (dragRef.current) endGesture(true);
    const pointerId = event.pointerId;
    const origin = blockRef.current;
    const drag = {
      mode,
      pointerId,
      x: event.clientX,
      y: event.clientY,
      origX: origin.x,
      origY: origin.y,
      origW: origin.w,
      origH: origin.h,
      moved: false,
      snapped: null,
      edges: edges || null,
      fromText: mode === "move" && event.target instanceof Element && !!event.target.closest("[data-editable]"),
      onMove: null,
      onEnd: null,
    };
    drag.onMove = (moveEvent) => {
      const active = dragRef.current;
      if (!active || moveEvent.pointerId !== active.pointerId) return;
      const dx = moveEvent.clientX - active.x;
      const dy = moveEvent.clientY - active.y;
      if (!active.moved && Math.hypot(dx, dy) < 4) return;
      if (!active.moved) {
        active.moved = true;
        setResizing(true);
        setLayoutGuide(true, null);
        if (active.fromText) {
          const focused = document.activeElement;
          if (focused instanceof HTMLElement) focused.blur();
        }
      }
      const current = blockRef.current;
      const others = canvas?.blocks || [];
      let live;
      let snapped;
      if (active.mode === "resize") {
        live = resizeLive(active, dx, dy);
        snapped = snapResizeEdges(
          { id: current.id, x: active.origX, y: active.origY, w: active.origW, h: active.origH },
          live,
          active.edges,
          others,
        );
      } else {
        live = { x: active.origX + dx, y: Math.max(0, active.origY + dy), w: active.origW, h: active.origH };
        snapped = snapMove({ ...current, id: current.id, x: live.x, y: live.y, w: live.w, h: live.h }, others);
      }
      active.live = live;
      active.snapped = snapped;
      paintSnap(live);
      const key = `${snapped.x}|${snapped.y}|${snapped.w}|${snapped.h}`;
      if (key !== active.previewKey) {
        active.previewKey = key;
        setLayoutGuide(true, snapped);
      }
    };
    drag.onEnd = (endEvent) => {
      if (endEvent?.pointerId != null && endEvent.pointerId !== pointerId) return;
      endGesture(true);
    };
    dragRef.current = drag;
    canvas?.setHandDown?.(true);
    window.addEventListener("pointermove", drag.onMove);
    window.addEventListener("pointerup", drag.onEnd);
    window.addEventListener("pointercancel", drag.onEnd);
    window.addEventListener("blur", drag.onEnd);
    onSelect(block.id);
  };

  useEffect(() => () => {
    const drag = dragRef.current;
    if (!drag) return;
    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("pointerup", drag.onEnd);
    window.removeEventListener("pointercancel", drag.onEnd);
    window.removeEventListener("blur", drag.onEnd);
    dragRef.current = null;
    setLayoutGuide(false);
  }, []);

  const onPointerDown = (e) => {
    if (readOnly || e.button !== 0) return;
    const hand = canvas?.tool === "hand";
    if (
      e.target instanceof Element &&
      e.target.closest(
        hand
          ? "[data-sheet-fullscreen],[data-resize],[data-block-menu],[data-block-close],[data-realtime-toggle],[role='menu'],[role='menuitem']"
          : "[data-sheet-fullscreen],[data-sheet-grid],[data-visual-table],[data-sheet-chart],[data-resize],[data-block-menu],[data-block-close],[data-realtime-toggle],[role='menu'],[role='menuitem'],.gdg-style,.gdg-unstyle,textarea,input",
      )
    ) {
      return;
    }
    if (!hand) {
      onSelect(block.id);
      return;
    }
    e.preventDefault();
    beginGesture(e, "move");
  };

  const onResizeDown = (edge) => (e) => {
    if (canvas?.tool !== "hand" || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    beginGesture(e, "resize", edge);
  };

  return (
    <div
      ref={rootRef}
      role="group"
      data-block-id={block.id}
      data-block-type={block.type || ""}
      data-block-title={block.title || ""}
      data-dataset-id={block.datasetId || ""}
      data-row-count={Array.isArray(block.records) ? block.records.length : Number(block.rowCount) || 0}
      data-integration-id={block.integrationId || ""}
      data-table={block.table || ""}
      aria-label={block.title || block.body || block.type}
      aria-hidden={locked || undefined}
      inert={locked ? "" : undefined}
      onPointerDown={readOnly ? undefined : onPointerDown}
      className={cn(
        "absolute flex flex-col",
        framelessSearch
          ? "overflow-visible border-0 bg-transparent shadow-none"
          : "overflow-hidden rounded-xl border bg-background shadow-sm",
        locked ? "pointer-events-none select-none blur-[6px] saturate-[0.85]" : "pointer-events-auto",
        block.arrive && (block.branch ? "lychee-sheet-branch" : "lychee-sheet-arrive"),
        canvas?.chartCreationInitial && canvas?.chartCreationId === block.id && "lychee-chart-pop",
        // Homepage `#demo` keeps a quiet border but still needs `group/block` so the ⋮ menu
        // reveals on hover like the full dashboard (conversion CTAs come later).
        !framelessSearch && (readOnly ? "border-border/70" : "group/block"),
        !framelessSearch &&
          (calmBorder
            ? "border-border/70"
            : spotlight
              ? "border-emerald-500 ring-2 ring-emerald-400/80"
              : selected
                ? "border-[#0d99ff] ring-2 ring-[#0d99ff]/25"
                : "border-border/70 hover:border-[#0d99ff]"),
        panelClassName(block),
      )}
      style={{
        left: block.x,
        top: block.y,
        width: block.w,
        height: block.h,
        cursor: canvas?.tool === "hand" && !readOnly && !framelessSearch ? "grab" : undefined,
        transition: resizing ? "none" : "left 480ms cubic-bezier(0.22, 1, 0.36, 1), top 480ms cubic-bezier(0.22, 1, 0.36, 1), width 480ms cubic-bezier(0.22, 1, 0.36, 1), height 480ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
    >
      {readOnly || framelessSearch ? null : (
        <RealtimeToggle
          block={block}
          onMembersOnly={landingDemo ? () => setMembersFeature("Realtime") : undefined}
        />
      )}
      {readOnly || framelessSearch || isTradeAlertsSheet(block) ? null : (
      <DropdownMenu
        open={menuOpen}
        modal={!touring}
        onOpenChange={(open) => {
          setMenuOpen(open);
          if (!open && touring) onExportTourDone?.();
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-block-menu=""
            aria-label={`Actions for ${blockLabel(block)}`}
            className={cn(
              "absolute right-1.5 top-1.5 z-10 inline-flex size-5 translate-x-1 items-center justify-center rounded-sm bg-background/80 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 ease-out hover:bg-muted hover:text-foreground",
              "pointer-events-none group-hover/block:pointer-events-auto group-hover/block:translate-x-0 group-hover/block:opacity-100 group-focus-within/block:pointer-events-auto group-focus-within/block:translate-x-0 group-focus-within/block:opacity-100 data-[state=open]:pointer-events-auto data-[state=open]:translate-x-0 data-[state=open]:opacity-100",
              // Historical / Present demo: keep ⋮ visible while the post-pull export tour is active.
              exploreConnectDemo && touring && "pointer-events-auto translate-x-0 opacity-100",
            )}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              // Selecting redraws every block on the tab; the menu opens first and that catches up after.
              startTransition(() => onSelect(block.id));
            }}
          >
            <MoreVertical className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="z-[520] w-48 rounded-xl p-1 shadow-lg"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onInteractOutside={touring ? (event) => event.preventDefault() : undefined}
        >
          {block.type === "sheet" || block.type === "chart" || terminalPanel ? (
            <DropdownMenuItem
              className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
              onSelect={() => setFullscreen(true)}
            >
              <Maximize2 className="size-4 text-muted-foreground" />
              Full screen
            </DropdownMenuItem>
          ) : null}
          {isChartCreationBlock(block) && !readOnly ? (
            <DropdownMenuItem
              className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
              onSelect={() => canvas?.openChartCreation?.(block.id)}
            >
              <Pencil className="size-4 text-muted-foreground" />
              Edit chart
            </DropdownMenuItem>
          ) : null}
          {block.type === "sheet" ? (
            <>
              {exploreDemo ? null : (
                <DropdownMenuItem
                  className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
                  onSelect={() => canvas?.createChartFromBlock?.(block.id)}
                >
                  <BarChart3 className="size-4 text-muted-foreground" />
                  {createLabel}
                </DropdownMenuItem>
              )}
              {hasVisualTable(sheetDataset) ? (
                block.visualReady ? (
                  <div
                    className="flex items-center gap-2.5 rounded-md px-2 py-2 text-[13px]"
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <Switch
                      size="sm"
                      checked={block.presentation === "visual"}
                      aria-label={logLabel}
                      onCheckedChange={(on) => {
                        if (on) {
                          onChange({
                            presentation: "visual",
                            visualReady: true,
                            sheetW: block.sheetW || block.w,
                            w: widthForSpan(spanOf({ w: logWidth })),
                          });
                          return;
                        }
                        onChange({
                          presentation: "sheet",
                          w: widthForSpan(spanOf({ w: block.sheetW || block.w })),
                        });
                      }}
                      onClick={(event) => event.stopPropagation()}
                    />
                    <span>{logLabel}</span>
                  </div>
                ) : (
                  <DropdownMenuItem
                    className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
                    onSelect={() =>
                      onChange({
                        presentation: "visual",
                        visualReady: true,
                        sheetW: block.w,
                        w: widthForSpan(spanOf({ w: logWidth })),
                      })
                    }
                  >
                    <Table2 className="size-4 text-muted-foreground" />
                    {logLabel}
                  </DropdownMenuItem>
                )
              ) : null}
              <DropdownMenuSeparator />
            </>
          ) : block.type === "chart" || terminalPanel ? (
            <DropdownMenuSeparator />
          ) : null}
          {exportFormats && landingDemo ? (
            <DropdownMenuItem
              ref={touring ? setExportItem : undefined}
              className={cn(
                "gap-2.5 rounded-md px-2 py-2 text-[13px]",
                touring && "bg-[#0d99ff]/10 text-[#0b6fc2] ring-1 ring-[#0d99ff]/40 dark:text-[#5cb8ff]",
              )}
              onSelect={() => setMembersFeature("Exporting")}
            >
              <Download className={cn("size-4 text-muted-foreground", touring && "text-[#0d99ff]")} />
              Export
            </DropdownMenuItem>
          ) : exportFormats ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger
                ref={touring ? setExportItem : undefined}
                className={cn(
                  "gap-2.5 rounded-md px-2 py-2 text-[13px] focus:bg-accent data-[state=open]:bg-accent dark:focus:bg-accent dark:data-[state=open]:bg-accent [&>svg:last-child]:size-3.5 [&>svg:last-child]:text-muted-foreground",
                  touring && "bg-[#0d99ff]/10 text-[#0b6fc2] ring-1 ring-[#0d99ff]/40 dark:text-[#5cb8ff]",
                )}
              >
                <Download className={cn("size-4 text-muted-foreground", touring && "text-[#0d99ff]")} />
                Export
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent
                  sideOffset={6}
                  className="z-[521] w-40 rounded-xl p-1 shadow-lg"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                >
                  {exportFormats.map((format) => (
                    <DropdownMenuItem
                      key={format.id}
                      className="rounded-md px-2 py-2 text-[13px]"
                      onSelect={() => void runExport(format.id)}
                    >
                      {format.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          ) : null}
          {terminalPanel ? null : (
            <>
              <DropdownMenuItem
                className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
                onSelect={() => {
                  if (landingDemo) {
                    setMembersFeature("Duplicate");
                    return;
                  }
                  canvas?.duplicateBlock?.(block.id);
                }}
              >
                <Copy className="size-4 text-muted-foreground" />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem
                className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
                onSelect={() => {
                  onSelect(block.id);
                  canvas?.setRenameId?.(block.id);
                }}
              >
                <Pencil className="size-4 text-muted-foreground" />
                Rename
              </DropdownMenuItem>
            </>
          )}
          <DestructiveConfirmMenuItem
            onConfirm={() => {
              canvas?.removeBlock?.(block.id);
              markEditedRef.current?.();
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      )}
      {touring && exportItem ? <ExportFeatureTip anchorRef={exportItemRef} open={exportTipReady} onDone={endExportTour} /> : null}
      {landingDemo ? (
        <LandingDemoMembersOnlyPortal
          open={!!membersFeature}
          feature={membersFeature || "This feature"}
          onClose={() => setMembersFeature(null)}
        />
      ) : null}
      {fullscreen && block.type === "sheet" && !readOnly ? (
        <SheetFullscreen block={block} onChange={onChange} onClose={() => setFullscreen(false)} />
      ) : fullscreen && isChartCreationBlock(block) && !readOnly ? (
        <FullscreenFrame
          icon={<BarChart3 className="size-4 text-muted-foreground" aria-hidden />}
          title={block.title || "Chart"}
          caption={<span className="min-w-0 flex-1" />}
          onClose={() => setFullscreen(false)}
        >
          {block.chartDesign ? <SavedChartDesign block={block} compact={false} /> : <EmptyChartAxes large />}
        </FullscreenFrame>
      ) : fullscreen && block.type === "chart" && !readOnly ? (
        <ChartFullscreen block={block} onChange={onChange} onClose={() => setFullscreen(false)} booting={booting} />
      ) : fullscreen && terminalPanel ? (
        <FullscreenFrame
          icon={<Maximize2 className="size-4 text-muted-foreground" aria-hidden />}
          title={block.title || terminalPanelSpec(block)?.title || "Panel"}
          caption={<span className="min-w-0 flex-1" />}
          onClose={() => setFullscreen(false)}
        >
          <TerminalPanelFull block={block} />
        </FullscreenFrame>
      ) : (
        <div ref={bodyRef} className={cn("flex min-h-0 min-w-0 flex-1 flex-col", arriveRef.current && dataReady && "lychee-sheet-fill")}>
          {terminalPanel ? (
            <PanelContent block={block} booting={booting} onFit={fitContent} />
          ) : (
            <BlockContent
              block={block}
              onChange={changeContent}
              booting={booting || !dataReady}
              liveSig={liveSig}
            />
          )}
        </div>
      )}
      {block.pulse ? <span key={block.pulse} aria-hidden className="lychee-sheet-pulse pointer-events-none absolute inset-0 z-20 rounded-xl" /> : null}
      {readOnly || canvas?.tool !== "hand" ? null : (
        <>
          {RESIZE_EDGES.map((handle) => (
            <div
              key={handle.edge}
              data-resize=""
              aria-hidden="true"
              onPointerDown={onResizeDown(handle.edges)}
              className={cn("absolute z-10", handle.className)}
              style={{ cursor: handle.cursor }}
            />
          ))}
        </>
      )}
    </div>
  );
}

/** Finished moves and resizes ("move" | "resize"), for tips that wait on the user doing one. */
const blockGestureListeners = new Set();

function notifyBlockGesture(mode) {
  blockGestureListeners.forEach((listener) => listener(mode));
}

function subscribeBlockGesture(listener) {
  blockGestureListeners.add(listener);
  return () => blockGestureListeners.delete(listener);
}

function blocksTopToBottom(blocks) {
  return (blocks || []).slice().sort((a, b) => (a.y || 0) - (b.y || 0) || (a.x || 0) - (b.x || 0));
}

/** Freeform blocks for the dashboard currently on screen. */
export function WorkspaceCanvas() {
  const canvas = useWorkspaceCanvas();
  const ctx = useMyStateV2();
  const blocks = canvas?.blocks || [];
  const scrollerRef = useRef(null);
  // Stands in for the scroller on an empty tab, so blocks placed there (a terminal's panels) use its real width.
  const sizerRef = useRef(null);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const accountId = useUser()?.userId || "";

  const pageTabId = tabIdFromPage(canvas?.pageId);
  const pageTab = ((canvas?.readOnly ? canvas?.previewTabs : ctx?.workspaceStartTabs) || []).find((tab) => tab?.id === pageTabId) || null;
  const exploreHolderCanvas =
    !!ctx?.landingDemo && isLandingTerminalExploreSurface(ctx?.landingDemoSurface);
  // A preview keeps the layouts it works out here, since it saves nothing.
  const [previewLayouts, setPreviewLayouts] = useState({});
  const previewLayout = canvas?.readOnly && pageTab ? previewLayouts[pageTab.id] : null;
  const terminalTab = useMemo(() => {
    if (!pageTab?.terminal) return null;
    return previewLayout ? { ...pageTab, terminalLayout: previewLayout } : pageTab;
  }, [pageTab, previewLayout]);
  const pageTabRef = useRef(pageTab);
  pageTabRef.current = pageTab;
  const laidPageRef = useRef("");
  const savedMargins = sanitizeTabMargins(pageTab?.margins);
  const marginsKey = savedMargins ? JSON.stringify(savedMargins) : pageTab?.terminal ? "terminal" : "";
  const terminalCustomized = !!terminalTab?.terminalLayout?.edited || blocks.some((block) => !isTerminalBlock(block));
  useTerminalTabLayout({
    tab: terminalTab,
    blocks,
    // A preview also lays out panels a tab never saved (one not opened since it was made), without keeping them.
    enabled: !!terminalTab && !!canvas?.ready && !canvas?.tabLoading,
    onBlocks: (next) => canvas?.replacePageBlocks?.(canvas.pageId, next),
    onLayout: (layout) => {
      const tabId = terminalTab?.id;
      if (!tabId || JSON.stringify(terminalTab.terminalLayout || null) === JSON.stringify(layout)) return;
      if (canvas?.readOnly) setPreviewLayouts((prev) => ({ ...prev, [tabId]: layout }));
      else updateTerminalTab({ ctx, tabId, accountId, patch: { terminalLayout: layout } });
    },
  });
  const terminalToTop = useCallback(() => scrollerRef.current?.scrollTo({ top: 0, behavior: "smooth" }), []);
  useEffect(() => {
    if (!canvas?.ready) return undefined;
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    scroller.scrollTo({ top: 0, left: 0 });
    return undefined;
  }, [canvas?.ready, canvas?.pageId]);
  const selectTab = useCallback((id) => canvas?.requestTab?.(id), [canvas]);

  const firstPullTip = useFeatureTipDismissal(FIRST_PULL_TIP_ID);
  const exportTip = useFeatureTipDismissal(EXPORT_TIP_ID);
  const dismissExportTip = exportTip.dismiss;
  const [exportTourId, setExportTourId] = useState("");
  const tipBlockId = useMemo(
    () => blocksTopToBottom(blocks).find((block) => block.type === "sheet" || block.type === "chart")?.id || "",
    [blocks],
  )
  const recipeTourOn = !!canvas?.tour && !!canvas?.ready && !canvas?.runFeed && !canvas?.readOnly;
  const exportTourDue =
    !!tipBlockId &&
    !!canvas?.ready &&
    !canvas?.runFeed &&
    !canvas?.tour &&
    !canvas?.readOnly &&
    firstPullTip.dismissed === true &&
    exportTip.dismissed === false;

  useEffect(() => {
    if (!exportTourDue) {
      setExportTourId("");
      return undefined;
    }
    if (exportTourId) return undefined;
    const timers = [];
    // After the run card closes: let the dashboard settle, bring the sheet into the page
    // viewport (landing `#demo` often scrolls the stage off-screen), then open its ⋮ menu.
    timers.push(
      window.setTimeout(() => {
        const el =
          scrollerRef.current?.querySelector(`[data-block-id="${CSS.escape(tipBlockId)}"]`) ||
          document.querySelector(`[data-block-id="${CSS.escape(tipBlockId)}"]`);
        scrollTargetIntoView(el);
        timers.push(window.setTimeout(() => setExportTourId(tipBlockId), 650));
      }, 900),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [exportTourDue, exportTourId, tipBlockId]);

  const endExportTour = useCallback(() => {
    dismissExportTip();
    setExportTourId("");
  }, [dismissExportTip]);

  const handTip = useFeatureTipDismissal(HAND_TIP_ID);
  const resizeTip = useFeatureTipDismissal(RESIZE_TIP_ID);
  const moveTip = useFeatureTipDismissal(MOVE_TIP_ID);
  const dismissResizeTip = resizeTip.dismiss;
  const dismissMoveTip = moveTip.dismiss;
  const editTipsOn =
    !!tipBlockId &&
    !!canvas?.ready &&
    !canvas?.runFeed &&
    !canvas?.tour &&
    !canvas?.readOnly &&
    canvas?.tool === "hand" &&
    handTip.dismissed === true;
  const editTip = !editTipsOn
    ? null
    : resizeTip.dismissed === false
      ? "resize"
      : resizeTip.dismissed === true && moveTip.dismissed === false
        ? "move"
        : null;
  const tipBlock = editTip ? blocks.find((block) => block.id === tipBlockId) : null;

  useEffect(() => {
    if (!editTip) return undefined;
    // After any reflow settles (blocks glide for 480ms), bring the block's top into view if it's off screen.
    const timer = window.setTimeout(() => {
      const scroller = scrollerRef.current;
      const el = scroller?.querySelector(`[data-block-id="${CSS.escape(tipBlockId)}"]`);
      if (!scroller || !(el instanceof HTMLElement)) return;
      const view = scroller.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      if (rect.top >= view.top && rect.top + 120 <= view.bottom) return;
      scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + rect.top - view.top - 24), behavior: "smooth" });
    }, 520);
    return () => window.clearTimeout(timer);
  }, [editTip, tipBlockId]);

  useEffect(() => {
    if (!editTip) return undefined;
    return subscribeBlockGesture((mode) => {
      if (editTip === "resize" && mode === "resize") dismissResizeTip();
      if (editTip === "move" && mode === "move") dismissMoveTip();
    });
  }, [editTip, dismissResizeTip, dismissMoveTip]);

  const editTipAnchorRef = useMemo(() => {
    const element = () => scrollerRef.current?.querySelector(`[data-block-id="${CSS.escape(tipBlockId)}"]`) || null;
    return {
      current: {
        get contextElement() {
          return element() || undefined;
        },
        getBoundingClientRect() {
          const rect = element()?.getBoundingClientRect();
          if (!rect) return new DOMRect();
          if (editTip === "move") return new DOMRect(rect.left, rect.top, rect.width, Math.min(44, rect.height));
          // The right edge, trimmed to what's on screen so the tip points at a visible spot.
          const top = Math.max(rect.top, 0);
          const bottom = Math.min(rect.bottom, window.innerHeight);
          return bottom > top ? new DOMRect(rect.right - 1, top, 2, bottom - top) : new DOMRect(rect.right - 1, rect.top, 2, rect.height);
        },
      },
    };
  }, [editTip, tipBlockId]);

  const [bootingIds, setBootingIds] = useState(() => new Set());
  const [layoutGuide, setGuideVisible] = useState(false);
  const [snapPreview, setSnapPreview] = useState(null);
  const [gridMetrics, setGridMetrics] = useState(() => canvasGridMetrics());
  const skipNearestScrollRef = useRef(false);

  useEffect(() => subscribeLayoutGuide((state) => {
    setGuideVisible(!!state?.active);
    if (state?.preview) setSnapPreview(state.preview);
  }), []);

  useEffect(() => {
    if (canvas?.tool === "hand") return undefined;
    canvas?.setHandDown?.(false);
    return undefined;
  }, [canvas?.setHandDown, canvas?.tool]);

  useEffect(() => {
    if (canvas?.tool !== "hand") return undefined;
    const setDown = canvas.setHandDown;
    const down = (event) => {
      if (event.button !== 0) return;
      if (event.target instanceof Element && event.target.closest("[role='toolbar']")) return;
      setDown?.(true);
    };
    const up = () => setDown?.(false);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [canvas?.setHandDown, canvas?.tool]);

  const relayoutPage = canvas?.readOnly ? null : canvas?.relayoutPage;
  const page = canvas?.pageId;
  useLayoutEffect(() => {
    const scroller = scrollerRef.current || sizerRef.current;
    if (!scroller) return undefined;
    const compactQuery =
      typeof window !== "undefined" ? window.matchMedia(COMPACT_SCREEN_QUERY) : null;
    const apply = () => {
      const width = Math.floor(scroller.clientWidth);
      if (!Number.isFinite(width) || width < 320) return;
      const before = canvasGridMetrics();
      // Homepage Markets/Holders: no dashboard header tabs — drop extra clearance and tighten top on mobile.
      const tightMobileExplore = exploreHolderCanvas && !!compactQuery?.matches;
      setCanvasTabBarClearance(tightMobileExplore ? 0 : TAB_BAR_CLEARANCE);
      let margins = resolveTabMargins(pageTabRef.current, width);
      if (tightMobileExplore) {
        margins = { ...margins, top: 8, bottom: Math.min(margins.bottom, 32) };
      }
      const targetOriginY = (tightMobileExplore ? 0 : TAB_BAR_CLEARANCE) + margins.top;
      const gridChanged = !sameTabMargins(margins, before.margins) || before.originY !== targetOriginY;
      // Blocks sit where the tab's grid was when they were saved; only a change on the tab on screen moves them.
      if (laidPageRef.current === page && gridChanged) {
        if (relayoutPage) {
          relayoutPage(page, margins, width);
        } else {
          // Landing demos are read-only — still shift panels when we drop the phantom tab-bar gap.
          setCanvasGridWidth(width);
          setCanvasGridMargins(margins);
          if (exploreHolderCanvas && blocksRef.current?.length && canvas?.replacePageBlocks) {
            canvas.replacePageBlocks(page, relayoutForMargins(blocksRef.current, margins, width));
          }
        }
      } else {
        setCanvasGridWidth(width);
        setCanvasGridMargins(margins);
      }
      laidPageRef.current = page;
      setGridMetrics((prev) => {
        const next = canvasGridMetrics();
        if (
          prev.width === next.width &&
          prev.unit === next.unit &&
          prev.track === next.track &&
          prev.inner === next.inner &&
          prev.x0 === next.x0 &&
          prev.originY === next.originY &&
          prev.bottom === next.bottom
        ) {
          return prev;
        }
        return next;
      });
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(scroller);
    compactQuery?.addEventListener("change", apply);
    return () => {
      observer.disconnect();
      compactQuery?.removeEventListener("change", apply);
      setCanvasTabBarClearance(TAB_BAR_CLEARANCE);
    };
  }, [
    canvas?.ready,
    canvas?.tabLoading,
    canvas?.replacePageBlocks,
    blocks.length,
    marginsKey,
    page,
    relayoutPage,
    exploreHolderCanvas,
  ]);

  const hasBlocks = blocks.length > 0;
  const bootedPageRef = useRef("");
  const markTabSettled = canvas?.markTabSettled;
  // Empty Duplicate/Place tab: allow the progressive boot path when the first sheet lands.
  useLayoutEffect(() => {
    if (!hasBlocks) bootedPageRef.current = "";
  }, [hasBlocks, canvas?.pageId]);
  useLayoutEffect(() => {
    const pageId = canvas?.pageId || "";
    if (!canvas?.ready || !hasBlocks || bootedPageRef.current === pageId) return undefined;
    bootedPageRef.current = pageId;
    const scroller = scrollerRef.current;
    const top = scroller?.scrollTop || 0;
    const bottom = top + (scroller?.clientHeight || window.innerHeight) + 160;
    const ordered = blocksTopToBottom(blocksRef.current);
    const inView = (block) => (block.y || 0) < bottom && (block.y || 0) + (block.h || 0) > top;
    const visible = ordered.filter(inView).map((block) => block.id);
    const below = ordered.filter((block) => !inView(block)).map((block) => block.id);
    setBootingIds(new Set([...visible, ...below]));
    // One block opens per task, as a transition, so a heavy tab never holds the page for all of its blocks at once.
    // On-screen blocks go top to bottom after each paint; the rest wait for idle time unless scrolled near.
    const release = (id) =>
      startTransition(() =>
        setBootingIds((current) => {
          if (!current.has(id)) return current;
          const next = new Set(current);
          next.delete(id);
          return next;
        }),
      );
    const soon = [...visible];
    let stopped = false;
    let settled = false;
    let cancel = null;
    const schedule = (urgent) => {
      cancel?.();
      cancel = urgent ? afterPaint(step, 60) : whenIdle(step, 800);
    };
    function step() {
      cancel = null;
      if (stopped) return;
      const id = soon.shift();
      if (id) {
        release(id);
        schedule(true);
        return;
      }
      if (!settled) {
        settled = true;
        markTabSettled?.(pageId);
      }
      const next = below.shift();
      if (!next) return;
      release(next);
      schedule(false);
    }
    schedule(true);
    const onScroll = () => {
      const view = scrollerRef.current;
      if (!view) return;
      const from = view.scrollTop - 160;
      const to = view.scrollTop + view.clientHeight + 320;
      const near = blocksRef.current
        .filter((block) => (block.y || 0) < to && (block.y || 0) + (block.h || 0) > from)
        .map((block) => block.id)
        .filter((id) => below.includes(id));
      if (!near.length) return;
      for (const id of near) below.splice(below.indexOf(id), 1);
      soon.push(...near);
      schedule(true);
    };
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      stopped = true;
      cancel?.();
      scroller?.removeEventListener("scroll", onScroll);
      bootedPageRef.current = "";
      setBootingIds(new Set());
    };
  }, [canvas?.ready, canvas?.pageId, hasBlocks, markTabSettled]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") canvas?.setSelectedId?.(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canvas]);

  useEffect(() => {
    const id = canvas?.spotlightId;
    const scroller = scrollerRef.current;
    if (!canvas?.revealNonce || !id || !scroller) return;
    skipNearestScrollRef.current = true;
    const scrollToBlock = () => {
      const el = scroller.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
      if (!(el instanceof HTMLElement)) return false;
      const top = scroller.scrollTop + el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
      scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      return true;
    };
    if (scrollToBlock()) return undefined;
    const frame = window.requestAnimationFrame(() => {
      scrollToBlock();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [canvas?.revealNonce, canvas?.spotlightId, canvas?.pageId]);

  useEffect(() => {
    const id = canvas?.selectedId;
    const scroller = scrollerRef.current;
    if (skipNearestScrollRef.current) {
      skipNearestScrollRef.current = false;
      return;
    }
    if (!id || !scroller) return;
    const el = scroller.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
    if (el instanceof HTMLElement) el.scrollIntoView({ block: "nearest" });
  }, [canvas?.selectedId]);

  const landingDemo = !!ctx?.landingDemo;

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    const onWheel = (event) => {
      if (scrollsInsideTerminalPanel(event.target, event.deltaX, event.deltaY)) return;
      const visual = event.target instanceof Element ? event.target.closest("[data-visual-scroll]") : null;
      if (visual instanceof HTMLElement) {
        const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
        const maxTop = visual.scrollHeight - visual.clientHeight;
        const maxLeft = visual.scrollWidth - visual.clientWidth;
        const canY =
          vertical &&
          ((event.deltaY > 0 && visual.scrollTop < maxTop - 1) || (event.deltaY < 0 && visual.scrollTop > 0));
        const canX =
          !vertical &&
          ((event.deltaX > 0 && visual.scrollLeft < maxLeft - 1) || (event.deltaX < 0 && visual.scrollLeft > 0));
        if (canY || canX) {
          event.preventDefault();
          event.stopPropagation();
          if (canY) visual.scrollTop += event.deltaY;
          else visual.scrollLeft += event.deltaX;
          return;
        }
      }
      const grid = event.target instanceof Element ? event.target.closest("[data-sheet-grid]") : null;
      if (grid) {
        const inner = grid.querySelector(".dvn-scroller");
        if (inner instanceof HTMLElement) {
          const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
          const maxTop = inner.scrollHeight - inner.clientHeight;
          const maxLeft = inner.scrollWidth - inner.clientWidth;
          const canY =
            vertical &&
            ((event.deltaY > 0 && inner.scrollTop < maxTop - 1) || (event.deltaY < 0 && inner.scrollTop > 0));
          const canX =
            !vertical &&
            ((event.deltaX > 0 && inner.scrollLeft < maxLeft - 1) || (event.deltaX < 0 && inner.scrollLeft > 0));
          if (canY || canX) {
            event.preventDefault();
            event.stopPropagation();
            if (canY) inner.scrollTop += event.deltaY;
            else inner.scrollLeft += event.deltaX;
            return;
          }
        }
      }
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      // Homepage explore: native overflow + `[data-landing-explore]` overscroll chaining.
      // Do not preventDefault / window.scrollBy — that felt sticky and trapped the page.
      if (landingDemo) return;
      const maxTop = scroller.scrollHeight - scroller.clientHeight;
      if (maxTop <= 1) return;
      const scrollingDown = event.deltaY > 0;
      const atTop = scroller.scrollTop <= 0;
      const atBottom = scroller.scrollTop >= maxTop - 1;
      if ((scrollingDown && atBottom) || (!scrollingDown && atTop)) return;
      event.preventDefault();
      event.stopPropagation();
      scroller.scrollTop += event.deltaY;
    };
    scroller.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => scroller.removeEventListener("wheel", onWheel, { capture: true });
  }, [blocks.length, landingDemo]);

  if (!canvas?.ready) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[var(--dashboard-tab-clearance,0px)] z-20 flex items-center justify-center">
        <SpectrumLoadingState label={canvas?.loadStage || "Loading dashboard"} />
      </div>
    );
  }

  const progress = canvas.runFeed ? (
    <RunProgressCard feed={canvas.runFeed} chartPull={!!canvas.chartCreationId} onDismiss={canvas.dismissRun} onReplay={canvas.replayReady ? canvas.replayRun : undefined} />
  ) : null;

  if (!blocks.length && canvas.tabLoading) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[var(--dashboard-tab-clearance,0px)] z-20 flex items-center justify-center">
        <SpectrumLoadingState label="Loading sheets" />
      </div>
    );
  }

  if (!blocks.length) {
    return (
      <>
        <div ref={sizerRef} aria-hidden="true" className="pointer-events-none invisible absolute inset-0" />
        {progress}
      </>
    );
  }

  const blockElements = blocks.map((block) => (
    <CanvasBlock
      key={block.id}
      block={block}
      booting={bootingIds.has(block.id)}
      exportTour={exportTourId === block.id}
      onExportTourDone={endExportTour}
      selected={canvas.selectedId === block.id}
      spotlight={canvas.spotlightId === block.id}
      onSelect={canvas.setSelectedId}
      onChange={(patch) => canvas.updateBlock(block.id, patch)}
    />
  ));

  const contentHeight = blocks.reduce(
    (max, block) => Math.max(max, (block.y || 0) + (block.h || 0) + gridMetrics.bottom),
    0,
  );
  const contentWidth = Math.max(
    gridMetrics.width,
    blocks.reduce((max, block) => Math.max(max, (block.x || 0) + (block.w || 0) + 32), 0),
  );
  // Homepage `#demo` explore: size to content so the outer stage can grow; do not clip in a short absolute frame.
  const exploreGrow = landingDemo && isLandingExploreSurface(ctx?.landingDemoSurface);

  return (
    <>
    <div
      ref={scrollerRef}
      className={cn(
        "pointer-events-auto z-20",
        exploreGrow
          ? "relative w-full overflow-visible overscroll-y-auto"
          : "absolute inset-x-0 top-0 overflow-auto bottom-[var(--jarvis-dock-height,0px)]",
        // Landing explore demos chain to the page at edges; real dashboard keeps contain.
        !exploreGrow && (landingDemo ? "overscroll-y-auto" : "overscroll-contain"),
        // Markets / Holders demos: slight canvas tint vs the stage background.
        exploreHolderCanvas && "bg-zinc-100 dark:bg-zinc-900",
      )}
      style={{
        ...(canvas?.tool === "hand" ? { cursor: canvas.handDown ? "grabbing" : "grab" } : null),
        ...(exploreGrow
          ? { minHeight: "100%", height: Math.max(contentHeight, 1) }
          : { bottom: "var(--jarvis-dock-height, 0px)" }),
      }}
    >
      <div
        className={cn("relative min-w-full", exploreGrow ? "" : "min-h-full")}
        style={{
          height: contentHeight + (exploreGrow ? 0 : 160),
          width: contentWidth,
        }}
      >
      <div
        aria-hidden="true"
        data-layout-guide=""
        className={cn(
          "pointer-events-none absolute inset-0 z-0 transition-opacity duration-300 ease-out",
          layoutGuide ? "opacity-100" : "opacity-0",
        )}
      >
        <div
          className="absolute inset-0 dark:hidden"
          style={{
            backgroundImage: "radial-gradient(circle, rgba(23, 23, 23, 0.28) 1px, transparent 1.2px)",
            backgroundSize: `${gridMetrics.unit}px ${gridMetrics.unit}px`,
            backgroundPosition: `${gridMetrics.x0}px ${gridMetrics.originY}px`,
          }}
        />
        <div
          className="absolute inset-0 hidden dark:block"
          style={{
            backgroundImage: "radial-gradient(circle, rgba(255, 255, 255, 0.3) 1px, transparent 1.2px)",
            backgroundSize: `${gridMetrics.unit}px ${gridMetrics.unit}px`,
            backgroundPosition: `${gridMetrics.x0}px ${gridMetrics.originY}px`,
          }}
        />
      </div>
      {terminalTab ? (
        <TerminalCanvasSession key={terminalTab.id} tab={terminalTab} customized={terminalCustomized} onTop={terminalToTop} selectTab={selectTab}>
          <LiveSessionRelay tabId={terminalTab.id} />
          {blockElements}
        </TerminalCanvasSession>
      ) : (
        blockElements
      )}
      {editTip === "resize" && tipBlock ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-30 w-1 rounded-full bg-[#0d99ff] motion-safe:animate-pulse"
          style={{ left: tipBlock.x + tipBlock.w - 2, top: tipBlock.y + 16, height: Math.max(24, tipBlock.h - 32) }}
        />
      ) : null}
      {editTip === "move" && tipBlock ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-30 rounded-xl ring-2 ring-[#0d99ff]/70 motion-safe:animate-pulse"
          style={{ left: tipBlock.x, top: tipBlock.y, width: tipBlock.w, height: tipBlock.h }}
        />
      ) : null}
      {editTip === "resize" ? <ResizeFeatureTip anchorRef={editTipAnchorRef} /> : null}
      {editTip === "move" ? <MoveFeatureTip anchorRef={editTipAnchorRef} /> : null}
      {recipeTourOn ? <RecipeTourLayer canvas={canvas} tour={canvas.tour} scrollerRef={scrollerRef} /> : null}
      {snapPreview ? (
        <div
          aria-hidden="true"
          data-snap-outline=""
          className={cn(
            "pointer-events-none absolute z-30 rounded-xl border border-[#0d99ff]/80 shadow-[0_0_0_1px_rgba(13,153,255,0.35),0_0_18px_rgba(13,153,255,0.35)] transition-[left,top,width,height,opacity] duration-150 ease-out dark:border-[#7cc4ff]/90 dark:shadow-[0_0_0_1px_rgba(124,196,255,0.45),0_0_22px_rgba(124,196,255,0.4)]",
            layoutGuide ? "opacity-100" : "opacity-0",
          )}
          style={{ left: snapPreview.x, top: snapPreview.y, width: snapPreview.w, height: snapPreview.h }}
        />
      ) : null}
      </div>
    </div>
    {bootingIds.size > 0 || (hasBlocks && bootedPageRef.current !== (canvas?.pageId || "")) ? (
      <div
        data-dashboard-load-status=""
        className="pointer-events-none absolute inset-x-0 z-40 flex justify-center px-4"
        style={{ top: "calc(var(--dashboard-tab-clearance, 0px) + 12px)" }}
      >
        <div className="rounded-full border border-border/70 bg-background/95 px-3 py-1.5 shadow-sm backdrop-blur">
          <SpectrumLoadingState label={dashboardBootLabel(blocks, bootingIds)} />
        </div>
      </div>
    ) : null}
    {progress}
    </>
  );
}

function dashboardBootLabel(blocks, bootingIds) {
  const opening = blocks.find((block) => bootingIds.has(block.id)) || blocks[0];
  const name = String(opening?.title || "").trim() || (opening?.type === "chart" ? "chart" : "sheet");
  const left = bootingIds.size;
  if (left > 1) return `Loading ${name} · ${left} left`;
  return `Loading ${name}`;
}
