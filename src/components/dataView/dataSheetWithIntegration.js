"use client";

import { useState, useCallback, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { useMyStateV2 } from "@/context/stateContextV2";
import DataView from "@/components/dataView";
import { ChartBuilderProvider, ChartCanvas } from "@/components/chartView";
import ChartControls from "@/components/chartView/ChartControls";
import Polymarket from "@/components/integrationsView/integrationPlayground/integrations/polymarket";
import PolymarketHistorical from "@/components/integrationsView/integrationPlayground/integrations/polymarketHistorical";
import KalshiHistorical from "@/components/integrationsView/integrationPlayground/integrations/kalshiHistorical";
import KalshiLive from "@/components/integrationsView/integrationPlayground/integrations/kalshiLive";
import KalshiHistoricalV2 from "@/components/integrationsView/integrationPlayground/integrations/kalshiHistoricalV2";
import CoinGecko from "@/components/integrationsView/integrationPlayground/integrations/coinGecko";
import Twitter from "@/components/integrationsView/integrationPlayground/integrations/twitter";
import WallStreetBets from "@/components/integrationsView/integrationPlayground/integrations/wallStreetBets";
import GeckoDex from "@/components/integrationsView/integrationPlayground/integrations/geckoDex";
import Binance from "@/components/integrationsView/integrationPlayground/integrations/binance";
import Chainlink from "@/components/integrationsView/integrationPlayground/integrations/chainlink";
import { setDataPullSurfaceContext } from "@/lib/analytics/trackDataPull";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Image from "next/image";
import {
  BarChart3,
  Cable,
  FunctionSquare,
  GitBranch,
  History,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LayoutDashboard,
  Share2,
  Table2,
  Zap,
  X,
  Plus,
  Info,
  GripVertical,
} from "lucide-react";
import { FormulaEquationsCatalog } from "@/components/dashboardComposer/formulaEquationsCatalog";
import { RelatedMarketsPanel } from "@/components/dashboardComposer/relatedMarketsPanel";
import { resolvePaletteSeedForNewChart } from "@/lib/chartPaletteSnapshot";
import { isPlottableBuilderSnapshot } from "@/lib/inferDefaultBuilderSnapshot";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ConnectHomeIntegrationWorkflow } from "@/components/connectData/ConnectHomeIntegrationWorkflow";
import { ConnectHomeAnalyzeSection } from "@/components/connectData/ConnectHomeAnalyzeSection";
import { ConnectHomeWorkspaceNav } from "@/components/connectData/ConnectHomeWorkspaceNav";
import { ConnectHomeRequestHistory } from "@/components/connectData/ConnectHomeRequestHistory";
import { ConnectHomeSheetPanel } from "@/components/connectData/ConnectHomeSheetPanel";
import { ConnectIntegrationsPickerList } from "@/components/connectData/ConnectIntegrationsPickerList";
import { collectRequestCardEntries } from "@/lib/connectHomeRequestCards";
import { connectHomeAnySheetHasData, isConnectUserDataPullActive } from "@/lib/connectHomePullDestination";
import { EventCandlesticksLiveFeedControls } from "@/components/liveFeeds/EventCandlesticksLiveFeedControls";
import { TradesLiveFeedControls } from "@/components/liveFeeds/TradesLiveFeedControls";
import { OrderbookLiveFeedControls } from "@/components/liveFeeds/OrderbookLiveFeedControls";
import { discoverKalshiCandlesticksLiveGroup, discoverOrderbookFeedGroup, discoverTradesFeedGroup } from "@/lib/liveFeeds/feedConfig";
import { KALSHI_GUIDED_TARGETS } from "@/lib/guidedWorkflows/targets";
import { GUIDED_TARGET_ATTR } from "@/lib/guidedWorkflows/types";
import {
  CONNECT_HOME_CENTER_VIEW,
  isConnectHomeDesignPanelTab,
  normalizeConnectHomeCenterView,
} from "@/lib/connectHomeFlow";
import {
  connectAnalyzeAnchorClass,
  connectAnalyzeSectionFitClass,
  connectDemoAnalyzeFitClass,
  connectDemoAnalyzeMainClass,
  connectHomeAnalyzeMainClass,
  connectHomeAnalyzeRowClass,
  connectHomeAnalyzeRowDemoClass,
  connectHomeComposeScrollerClass,
  connectHomeDrawerAsideDemoClass,
  connectHomeDrawerAsideFixedClass,
  connectHomeWorkspaceRowClass,
  CONNECT_HOME_WORKSPACE_MIN_H,
} from "@/lib/connectHubLayout";
import {
  isConnectBlankWorkspace,
  isConnectIntegrationWorkspace,
  isConnectSavedProjectWorkspace,
  isConnectUploadAnalyzeWorkspace,
  isConnectUploadWorkspace,
} from "@/lib/connectHomeWorkspace";
import OpenApiPanelTab from "@/components/dataView/OpenApiPanelTab";
import ExportPanel from "@/components/dataView/ExportPanel";
import DashboardComposerPage from "@/components/dashboardComposer/DashboardComposerPage";
import { useDashboardDockInset } from "@/components/dashboardComposer/workspaceComposerDock";
import {
  getPageTextBlockSidebarClasses,
  getPageTextBlockSidebarStyle,
  PAGE_SUBHEADING_PLACEHOLDER,
} from "@/lib/pageTitleTheme";
import { DashboardExportPanel } from "@/components/dashboardComposer/DashboardExportPanel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChartColorPalettePopover } from "@/components/chartView/ChartColorPalettePopover";
import { DemoSignUpBadge } from "@/components/demo/DemoSignUpBadge";
import { ReplaceOrNewSheetDialog } from "@/components/dataView/replaceOrNewSheetDialog";
import {
  DestructiveIconButton,
  YellowIconButton,
} from "@/components/primitives/destructive-icon-button";
import { toast } from "sonner";
import {
  removeDashboardChartSlotFromDraft,
  removeDashboardLayoutRowFromDraft,
} from "@/lib/removeDashboardChartSlot";
import { patchChartDashboardColumn } from "@/lib/patchChartDashboardColumn";
import { runEventCandlesticksDashboardPowerMove } from "@/lib/kalshiLive/eventCandlesticksPowerMove";
import { runHistoricalV2CandlesticksDashboardPowerMove } from "@/lib/kalshiHistoricalV2/historicalCandlesticksPowerMove";
import { ConnectProgressWithLabel } from "@/components/integrationsView/integrationPlayground/integrations/polymarketHistorical/ConnectProgressWithLabel";
import { PolymarketLiveRealtimeDashboard } from "@/components/connectData/polymarketLive/PolymarketLiveRealtimeDashboard";
import {
  flattenDashboardLayers,
  findRowIdForColumn,
  reorderDashboardPageBlocks,
} from "@/lib/reorderDashboardPageBlocks";
import {
  mapSavedChartsToPickerOptions,
  projectNameForDataSetId,
  stripProjectPrefixFromPickerLabel,
} from "@/lib/dashboardChartPickerLabels";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
const INTEGRATION_OPTIONS = [
  { value: "binance", label: "Binance", logo: "/binance.jpeg" },
  { value: "chainlink", label: "Chainlink", logo: "/chainlink.png" },
  { value: "coinGecko", label: "CoinGecko", logo: "/coinGecko.png" },
  { value: "geckoDex", label: "GeckoTerminal", logo: "/geckoDex1.png" },
  { value: "polymarket", label: "Polymarket", logo: "/polymarket.png" },
  { value: "polymarketHistorical", label: "Polymarket Historical", logo: "/polymarket.png" },
  {
    value: "kalshiHistorical",
    label: "Kalshi Historical",
    logo: "/kalshi.png",
    avatarBgClass: "bg-black",
    avatarImageClass: "object-contain p-0.5",
  },
  {
    value: "kalshiLive",
    label: "Kalshi Live",
    logo: "/kalshi.png",
    avatarBgClass: "bg-black",
    avatarImageClass: "object-contain p-0.5",
  },
  { value: "twitter", label: "Twitter", logo: "/x.png" },
  { value: "wallStreetBets", label: "Wall Street Bets", logo: "/wallStreetBets.png" },
].sort((a, b) => a.label.localeCompare(b.label));

const PANEL_CLOSE_MS = 300;

function pageFormatDockTargetKey(t) {
  if (t == null) return "";
  if (t === "pageTitle" || t === "pageSubheading") return t;
  if (typeof t === "object" && t.type && t.rowId) {
    if (t.colId) return `${t.type}:${t.rowId}:${t.colId}`;
    return `${t.type}:${t.rowId}`;
  }
  return String(t);
}

const RIGHT_PANEL_TAB_ITEMS = [
  { value: "sheet", label: "Sheet", Icon: Table2 },
  { value: "requestHistory", label: "Query history", Icon: History },
  { value: "integrations", label: "Integrations", Icon: Cable },
  { value: "powerMoves", label: "Power moves", Icon: Zap },
  { value: "equations", label: "Equations", Icon: FunctionSquare },
  { value: "relatedMarkets", label: "Related markets", Icon: GitBranch },
  { value: "charts", label: "Charts", Icon: BarChart3 },
  { value: "dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { value: "export", label: "Export", Icon: Share2 },
];

/** Compact controls for the dashboard tab in the narrow right drawer only. */
const DASH_PANEL_SCROLL =
  "h-full min-w-0 w-full max-w-full overflow-x-hidden overflow-y-auto px-1.5 py-1 text-[10px] leading-snug text-muted-foreground";
const DASH_PANEL_ROOT = "grid w-full min-w-0 max-w-full gap-2 overflow-hidden [&>*]:min-w-0";
const DASH_PANEL_SECTION = "grid w-full min-w-0 max-w-full gap-1 overflow-hidden";
const DASH_PANEL_LABEL = "text-[10px] font-medium leading-tight text-foreground";
const DASH_PANEL_INPUT =
  "h-7 w-full min-w-0 max-w-full px-2 text-xs text-foreground";
const DASH_PANEL_SELECT = cn(
  "h-7 w-full min-w-0 max-w-full overflow-hidden px-2 text-xs text-foreground",
  "[&>span]:min-w-0 [&>span]:flex-1 [&>span]:truncate [&>span]:text-left",
  "[&_svg]:ml-1 [&_svg]:shrink-0",
);
const DASH_PANEL_COLLAPSIBLE =
  "w-full min-w-0 max-w-full overflow-hidden rounded-md border border-border/70 bg-muted/15";
const DASH_PANEL_COLLAPSE_TRIGGER =
  "flex w-full min-w-0 items-center justify-between gap-1.5 overflow-hidden px-1.5 py-1 text-left text-[10px] font-medium text-foreground hover:bg-muted/40 [&[data-state=open]>svg]:rotate-180";
const DASH_PANEL_LAYER_ITEM =
  "flex min-w-0 max-w-full flex-col gap-1 overflow-hidden rounded border border-border/50 bg-background/80 px-1.5 py-1 text-[10px] text-foreground";
const DASH_PANEL_DRAG_HANDLE =
  "-ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:bg-muted hover:text-foreground cursor-grab touch-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring";

export default function DataSheetWithIntegration({
  user,
  startNew,
  setStartNew,
  chartMode,
  dashboardMode = false,
  connectHomeMode = false,
  connectHomePanelsVisible = true,
  connectHomePreferredPanelTab = null,
  connectHomeAnalyzeLocked = false,
  connectHomeComposeOnly = false,
  onConnectHomePanelUserDismiss,
  onConnectHomePanelManualOpen,
}) {
  const hasDbBackedUserId =
    !!user?.userId && user.userId !== "dev-bypass-no-db" && /^[a-f0-9]{24}$/i.test(user.userId);
  const contextStateV2 = useMyStateV2();
  const isDemo = !!contextStateV2?.isDemo;
  const guidedWorkflowPull = !!contextStateV2?.guidedWorkflowPull;
  const viewing = contextStateV2?.viewing;
  const setViewing = contextStateV2?.setViewing;
  const integrationSidebar = contextStateV2?.integrationSidebar;
  const setIntegrationSidebar = contextStateV2?.setIntegrationSidebar;
  const connectWorkspace = contextStateV2?.connectWorkspace;
  const dataConnected = !!contextStateV2?.dataConnected;
  const showConnectIntegrationIntro =
    connectHomeMode && isConnectIntegrationWorkspace(connectWorkspace);
  const isConnectBlankSheetWorkspace =
    connectHomeMode && isConnectBlankWorkspace(connectWorkspace);
  const isSavedProjectWorkspace =
    connectHomeMode && isConnectSavedProjectWorkspace(connectWorkspace);
  /** Mount data-lake pull handler when Connect home drawer is closed (DataLakeParquetPanel + handleLoad). */
  const connectHomeDataLakePullBridge =
    connectHomeMode &&
    (connectWorkspace === "kalshiHistorical" || connectWorkspace === "polymarketHistorical");
  const connectHomeIntegrationPullBridge =
    connectHomeMode &&
    (connectWorkspace === "polymarket" ||
      connectWorkspace === "kalshiHistoricalV2" ||
      connectWorkspace === "kalshiLive" ||
      connectWorkspace === "chainlink" ||
      connectWorkspace === "binance");
  const connectHomeAnalyzeActive = !!contextStateV2?.connectHomeAnalyzeActive;
  const setConnectHomeAnalyzeActive = contextStateV2?.setConnectHomeAnalyzeActive;
  const polymarketLiveRealtimeSession =
    contextStateV2?.providerValue?.polymarketLiveRealtimeSession || null;
  const polymarketLiveDashboardActive =
    !!contextStateV2?.providerValue?.polymarketLiveDashboardActive;
  const setPolymarketLiveRealtimeSession =
    contextStateV2?.providerValue?.setPolymarketLiveRealtimeSession;
  const setPolymarketLiveRealtimeMode =
    contextStateV2?.providerValue?.setPolymarketLiveRealtimeMode;
  const setPolymarketLiveDashboardActive =
    contextStateV2?.providerValue?.setPolymarketLiveDashboardActive;

  useEffect(() => {
    setDataPullSurfaceContext({
      isDemo,
      connectHomeMode,
      connectWorkspace: connectWorkspace || null,
      isLoggedIn: !!(user?.email || user?.userId),
      userId: user?.userId || user?._id || null,
    });
  }, [isDemo, connectHomeMode, connectWorkspace, user]);

  const connectDataLakePullState = contextStateV2?.connectDataLakePullState ?? {};
  const connectUserPullActive = isConnectUserDataPullActive(connectDataLakePullState, {
    analyzeActive: connectHomeAnalyzeActive,
  });
  const rightPanelOpen = contextStateV2?.rightPanelOpen;
  const setRightPanelOpen = contextStateV2?.setRightPanelOpen;
  const rightPanelTab = contextStateV2?.rightPanelTab;
  const setRightPanelTab = contextStateV2?.setRightPanelTab;
  const connectPowerMove = contextStateV2?.connectPowerMove ?? null;
  const connectPowerMoveBuild = contextStateV2?.connectPowerMoveBuild;
  const setConnectPowerMoveBuild = contextStateV2?.setConnectPowerMoveBuild;
  const connectHomeCenterView = normalizeConnectHomeCenterView(
    contextStateV2?.connectHomeCenterView,
  );
  const setConnectHomeCenterView = contextStateV2?.setConnectHomeCenterView;
  const connectedData = contextStateV2?.connectedData ?? [];
  const setConnectedDataRaw = contextStateV2?.setConnectedData;
  const dataSheets = contextStateV2?.dataSheets || {};
  const hasConnectSheetData = useMemo(() => {
    const sheets = dataSheets && typeof dataSheets === "object" ? Object.values(dataSheets) : [];
    return sheets.some((s) => Array.isArray(s?.data) && s.data.length > 0);
  }, [dataSheets]);
  const kalshiCandlesLiveGroup = useMemo(
    () => discoverKalshiCandlesticksLiveGroup(dataSheets),
    [dataSheets],
  );
  const hasEventCandlesticksLiveGroup = kalshiCandlesLiveGroup?.kind === "event";
  const hasMarketCandlesticksLiveGroup = kalshiCandlesLiveGroup?.kind === "market";
  const showEventCandlesticksPowerMoves =
    connectPowerMove === "event_candlesticks" || hasEventCandlesticksLiveGroup;
  const showMarketCandlesticksLiveControls = hasMarketCandlesticksLiveGroup;
  const showKalshiCandlesticksLiveControls =
    showEventCandlesticksPowerMoves || showMarketCandlesticksLiveControls;
  const hasTradesLiveGroup = useMemo(
    () => !!discoverTradesFeedGroup(dataSheets),
    [dataSheets],
  );
  const showTradesLiveControls = hasTradesLiveGroup;
  const hasOrderbookLiveGroup = useMemo(
    () => !!discoverOrderbookFeedGroup(dataSheets),
    [dataSheets],
  );
  const showOrderbookLiveControls = hasOrderbookLiveGroup;
  const showAnyLivePowerMoveControls =
    showKalshiCandlesticksLiveControls || showTradesLiveControls || showOrderbookLiveControls;
  const hasAnySheetRows = useMemo(
    () => connectHomeAnySheetHasData(dataSheets, connectedData),
    [dataSheets, connectedData],
  );
  const guidedDataSheetTargetReady =
    guidedWorkflowPull &&
    hasAnySheetRows &&
    !connectDataLakePullState.error &&
    (!connectDataLakePullState.loading ||
      (Number(connectDataLakePullState.progress) || 0) >= 100);
  const isConnectUploadWithSheetData =
    connectHomeMode &&
    isConnectUploadWorkspace(connectWorkspace) &&
    hasConnectSheetData;
  const isConnectUploadAnalyze =
    isConnectUploadWithSheetData &&
    isConnectUploadAnalyzeWorkspace(connectWorkspace, {
      dataConnected,
      hasSheetData: hasConnectSheetData,
      analyzeActive: connectHomeAnalyzeActive,
    });
  const showConnectAnalyzeSection =
    showConnectIntegrationIntro &&
    (connectHomeAnalyzeActive || connectUserPullActive || hasConnectSheetData);
  const connectHomeDesignSurfaceReady =
    showConnectIntegrationIntro ||
    isSavedProjectWorkspace ||
    isConnectUploadWithSheetData ||
    isConnectBlankSheetWorkspace ||
    (connectHomeAnalyzeActive && hasConnectSheetData);
  const connectHomeChartsActive =
    connectHomeMode &&
    connectHomeDesignSurfaceReady &&
    connectHomeCenterView === CONNECT_HOME_CENTER_VIEW.CHARTS;
  const connectHomeDashboardActive =
    connectHomeMode &&
    connectHomeDesignSurfaceReady &&
    connectHomeCenterView === CONNECT_HOME_CENTER_VIEW.DASHBOARD;
  const effectiveChartMode = chartMode || connectHomeChartsActive;
  const effectiveDashboardMode = dashboardMode || connectHomeDashboardActive;
  const connectHomeAnalyzeDashboard =
    connectHomeMode &&
    (showConnectIntegrationIntro || isConnectUploadWithSheetData) &&
    connectHomeAnalyzeActive &&
    hasConnectSheetData &&
    !connectUserPullActive;
  const showConnectWorkspaceNav =
    connectHomeMode &&
    ((showConnectIntegrationIntro &&
      (showConnectAnalyzeSection ||
        effectiveChartMode ||
        effectiveDashboardMode ||
        rightPanelTab === "export" ||
        connectUserPullActive)) ||
      (isSavedProjectWorkspace && hasConnectSheetData) ||
      (isConnectUploadWithSheetData &&
        (connectHomeAnalyzeActive ||
          effectiveChartMode ||
          effectiveDashboardMode ||
          rightPanelTab === "export" ||
          connectHomeCenterView !== CONNECT_HOME_CENTER_VIEW.SHEET)) ||
      (isConnectBlankSheetWorkspace &&
        hasConnectSheetData &&
        connectHomeAnalyzeActive));
  const addNewSheetAndActivate = contextStateV2?.addNewSheetAndActivate;
  const setSheetData = contextStateV2?.setSheetData;
  const loadedChartBuilderSnapshot = contextStateV2?.loadedChartBuilderSnapshot;
  const chartSheets = contextStateV2?.chartSheets || {};
  const setChartSheets = contextStateV2?.setChartSheets;
  const activeChartSheetId = contextStateV2?.activeChartSheetId;
  const setActiveChartSheetId = contextStateV2?.setActiveChartSheetId;
  const addNewChartAndActivate = contextStateV2?.addNewChartAndActivate;
  const setLoadedChartBuilderSnapshot = contextStateV2?.setLoadedChartBuilderSnapshot;
  const setLoadedChartMeta = contextStateV2?.setLoadedChartMeta;
  const loadedChartMeta = contextStateV2?.loadedChartMeta;
  const setChartSnapshotFlusher = contextStateV2?.setChartSnapshotFlusher;
  const chartDashboardDraft = contextStateV2?.chartDashboardDraft;
  const setChartDashboardDraft = contextStateV2?.setChartDashboardDraft;
  const setActiveChartDashboardId = contextStateV2?.setActiveChartDashboardId;
  const setRefetchChartDashboardsTick = contextStateV2?.setRefetchChartDashboardsTick;
  const setSelectedDashboardCard = contextStateV2?.setSelectedDashboardCard;
  const setPageTitleFormatDockOpen = contextStateV2?.setPageTitleFormatDockOpen;
  const setPageFormatDockTarget = contextStateV2?.setPageFormatDockTarget;
  const pageFormatDockTarget = contextStateV2?.pageFormatDockTarget;
  const setChartComposerDock = contextStateV2?.setChartComposerDock;
  const setCardGridComposerDock = contextStateV2?.setCardGridComposerDock;
  const chartPickerEmphasis = contextStateV2?.chartPickerEmphasis;
  const setChartPickerEmphasis = contextStateV2?.setChartPickerEmphasis;
  const savedCharts = contextStateV2?.savedCharts;
  const setSavedCharts = contextStateV2?.setSavedCharts;
  const savedDataSets = contextStateV2?.savedDataSets ?? [];
  const setSavedDataSets = contextStateV2?.setSavedDataSets;
  const loadedDataMeta = contextStateV2?.loadedDataMeta;
  const setLoadedDataMeta = contextStateV2?.setLoadedDataMeta;
  const setLoadedDataId = contextStateV2?.setLoadedDataId;
  const connectKalshiLiveEventCandlesticksEventTicker =
    contextStateV2?.connectKalshiLiveEventCandlesticksEventTicker || "";
  const connectKalshiLiveEventCandlesticksTickerMeta =
    contextStateV2?.connectKalshiLiveEventCandlesticksTickerMeta || {};
  const connectKalshiLiveCandlestickTickerMeta =
    contextStateV2?.connectKalshiLiveCandlestickTickerMeta || {};
  const powerMoveBuildAbortRef = useRef(/** @type {AbortController | null} */ (null));

  const [isPanelClosing, setIsPanelClosing] = useState(false);
  const [replaceOrNewSheetOpen, setReplaceOrNewSheetOpen] = useState(false);
  /** Sync with context on mount so remounts (or SSR) don’t replay the slide-in while the panel is already open. */
  const [isPanelOpen, setIsPanelOpen] = useState(() => !!rightPanelOpen);
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const closeTimeoutRef = useRef(null);
  const snapshotGetterRef = useRef(null);
  const wasOpenRef = useRef(!!rightPanelOpen);
  const autoExpandedEmptySheetRef = useRef(false);
  const autoOpenedRequestHistoryRef = useRef(false);
  const prevConnectPullActiveRef = useRef(false);
  const prevConnectSheetDataRef = useRef(hasConnectSheetData);
  const prevDashboardModeRef = useRef(false);
  const mainColumnRef = useRef(null);
  const [mainColumnRect, setMainColumnRect] = useState(null);

  const openPageTitleDock = useCallback(() => {
    setPageTitleFormatDockOpen?.(true);
  }, [setPageTitleFormatDockOpen]);

  const openPageSubheadingDock = useCallback(() => {
    setPageFormatDockTarget?.("pageSubheading");
  }, [setPageFormatDockTarget]);

  const onDashboardChartSlotsDragEnd = useCallback(
    (result) => {
      if (!result.destination) return;
      if (result.source.droppableId !== "dashboard-chart-slots") return;
      if (result.destination.droppableId !== "dashboard-chart-slots") return;
      if (result.source.index === result.destination.index) return;
      setChartDashboardDraft?.((prev) => {
        if (!prev?.layout) return prev;
        const nextLayout = reorderDashboardPageBlocks(
          prev.layout,
          result.source.index,
          result.destination.index,
        );
        const reconcile = (pick) => {
          if (!pick?.colId) return pick;
          const rowId = findRowIdForColumn(nextLayout, pick.colId);
          return rowId ? { rowId, colId: pick.colId } : null;
        };
        queueMicrotask(() => {
          setChartComposerDock?.((dock) => reconcile(dock));
          setSelectedDashboardCard?.((sel) => reconcile(sel));
          setChartPickerEmphasis?.((em) => reconcile(em));
        });
        return { ...prev, layout: nextLayout };
      });
    },
    [
      setChartDashboardDraft,
      setChartComposerDock,
      setSelectedDashboardCard,
      setChartPickerEmphasis,
    ],
  );

  /** Sidebar "Headings" collapsible: expand when user edits title/subheading (canvas dock or sidebar fields). */
  const [headingsPanelOpen, setHeadingsPanelOpen] = useState(false);
  const prevFormatDockTargetRef = useRef(null);
  useEffect(() => {
    const prevKey = pageFormatDockTargetKey(prevFormatDockTargetRef.current);
    prevFormatDockTargetRef.current = pageFormatDockTarget;
    const nextKey = pageFormatDockTargetKey(pageFormatDockTarget);
    const chartTextDock =
      pageFormatDockTarget &&
      typeof pageFormatDockTarget === "object" &&
      (pageFormatDockTarget.type === "chartHeading" ||
        pageFormatDockTarget.type === "chartSubheading" ||
        pageFormatDockTarget.type === "chartMicrotext");
    const freeTextDock =
      pageFormatDockTarget &&
      typeof pageFormatDockTarget === "object" &&
      (pageFormatDockTarget.type === "freeTextHeading" ||
        pageFormatDockTarget.type === "freeTextParagraph");
    if (
      (pageFormatDockTarget === "pageTitle" ||
        pageFormatDockTarget === "pageSubheading" ||
        chartTextDock ||
        freeTextDock) &&
      nextKey !== prevKey
    ) {
      setHeadingsPanelOpen(true);
    }
  }, [pageFormatDockTarget]);

  useEffect(() => {
    if (!dashboardMode || !chartDashboardDraft) {
      setPageFormatDockTarget?.(null);
      setChartComposerDock?.(null);
      setChartPickerEmphasis?.(null);
    }
  }, [
    dashboardMode,
    chartDashboardDraft,
    setPageFormatDockTarget,
    setChartComposerDock,
    setChartPickerEmphasis,
  ]);

  const dashboardChartPickerOptions = useMemo(
    () => mapSavedChartsToPickerOptions(savedCharts, savedDataSets, loadedDataMeta),
    [savedCharts, savedDataSets, loadedDataMeta],
  );

  const layersComposerProjectName = useMemo(
    () =>
      projectNameForDataSetId(chartDashboardDraft?.data_set_id, savedDataSets, loadedDataMeta),
    [chartDashboardDraft?.data_set_id, savedDataSets, loadedDataMeta],
  );

  useEffect(() => {
    if (dashboardMode && !prevDashboardModeRef.current) {
      setRightPanelOpen?.(true);
      // Narrow (~300px) panel, not half-viewport expanded.
      setDrawerExpanded(false);
      setRightPanelTab?.("dashboard");
    }
    prevDashboardModeRef.current = dashboardMode;
  }, [dashboardMode, setRightPanelOpen, setRightPanelTab]);

  const dashboardDataSetOptions = useMemo(() => {
    const list = Array.isArray(savedDataSets) ? savedDataSets : [];
    return list.map((d) => ({ id: String(d._id), name: d.data_set_name || "Project" }));
  }, [savedDataSets]);

  useEffect(() => {
    if (!dashboardMode || !chartDashboardDraft) return;
    if (chartDashboardDraft.data_set_id) return;
    const oid = loadedDataMeta?._id;
    if (!oid) return;
    setChartDashboardDraft?.((prev) => {
      if (!prev || prev.data_set_id) return prev;
      return { ...prev, data_set_id: String(oid) };
    });
  }, [
    dashboardMode,
    chartDashboardDraft?._id,
    chartDashboardDraft?.data_set_id,
    loadedDataMeta?._id,
    setChartDashboardDraft,
  ]);

  const anySheetHasData = Object.values(dataSheets).some(
    (sheet) => Array.isArray(sheet?.data) && sheet.data.length > 0,
  );
  const existingColumnNames = useMemo(() => {
    const rows = connectedData;
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const seen = new Set();
    const ordered = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      for (const k of Object.keys(row)) {
        if (!seen.has(k)) {
          seen.add(k);
          ordered.push(k);
        }
      }
    }
    return ordered;
  }, [connectedData]);
  const resolveDestinationRef = useRef(null);

  const requestSheetDestination = useCallback(async () => {
    if (!anySheetHasData) return "replace";
    return new Promise((resolve) => {
      resolveDestinationRef.current = resolve;
      setReplaceOrNewSheetOpen(true);
    });
  }, [anySheetHasData]);

  const resolveSheetDestination = useCallback((decision) => {
    if (resolveDestinationRef.current) {
      const resolve = resolveDestinationRef.current;
      resolveDestinationRef.current = null;
      resolve(decision);
    }
    setReplaceOrNewSheetOpen(false);
  }, []);

  // When arriving to charts view, default the panel tab to charts (don't override if user chose Export)
  useEffect(() => {
    if (chartMode && setRightPanelTab && rightPanelTab !== "charts" && rightPanelTab !== "export") {
      setRightPanelTab("charts");
    }
  }, [chartMode, rightPanelTab, setRightPanelTab]);

  useEffect(() => {
    if (!setRightPanelTab) return;
    const valid = new Set([
      "sheet",
      "integrations",
      "requestHistory",
      "powerMoves",
      "equations",
      "relatedMarkets",
      "charts",
      "dashboard",
      "export",
    ]);
    if (rightPanelTab != null && rightPanelTab !== "" && !valid.has(rightPanelTab)) {
      setRightPanelTab("integrations");
    }
  }, [rightPanelTab, setRightPanelTab]);

  useEffect(() => {
    if (connectHomeMode) return;
    if (!chartMode && !dashboardMode && setRightPanelTab && rightPanelTab === "dashboard") {
      setRightPanelTab("integrations");
    }
  }, [chartMode, dashboardMode, connectHomeMode, rightPanelTab, setRightPanelTab]);

  const beginPanelClose = useCallback((onAfterClose) => {
    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    setIsPanelOpen(false); // animate to off-screen
    setIsPanelClosing(true);
    closeTimeoutRef.current = setTimeout(() => {
      onAfterClose?.();
      setIsPanelClosing(false);
      closeTimeoutRef.current = null;
    }, PANEL_CLOSE_MS);
  }, []);

  // Slide-in when panel opens and ensure externally-triggered closes animate out.
  useEffect(() => {
    const isOpen = !!rightPanelOpen;
    if (isOpen && !wasOpenRef.current) {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
        closeTimeoutRef.current = null;
      }
      setIsPanelClosing(false);
      wasOpenRef.current = true;
      if (connectHomeMode) {
        setIsPanelOpen(true);
        return;
      }
      setIsPanelOpen(false);
      const id = requestAnimationFrame(() => {
        setIsPanelOpen(true);
      });
      return () => cancelAnimationFrame(id);
    }
    if (!isOpen && wasOpenRef.current && !isPanelClosing) {
      beginPanelClose();
      wasOpenRef.current = false;
    }
  }, [rightPanelOpen, isPanelClosing, beginPanelClose, connectHomeMode]);

  useEffect(() => {
    if (!rightPanelOpen) setDrawerExpanded(false);
  }, [rightPanelOpen]);

  // If there is no data loaded into the active sheet, default Integrations panel to full expanded
  // (but only once per "empty sheet" session so we don't fight the user).
  useEffect(() => {
    // Demo should start semi-collapsed, never auto-expand.
    if (isDemo) return;
    if (dashboardMode) return;
    if (!rightPanelOpen) return;
    if (rightPanelTab !== "integrations") return;
    if (drawerExpanded) return;
    if (hasConnectSheetData) return;
    const isEmpty = !Array.isArray(connectedData) || connectedData.length === 0;
    if (!isEmpty) return;
    if (autoExpandedEmptySheetRef.current) return;
    autoExpandedEmptySheetRef.current = true;
    setDrawerExpanded(true);
  }, [
    isDemo,
    dashboardMode,
    rightPanelOpen,
    rightPanelTab,
    drawerExpanded,
    connectedData,
    hasConnectSheetData,
  ]);

  useEffect(() => {
    const isEmpty = !Array.isArray(connectedData) || connectedData.length === 0;
    if (!isEmpty) autoExpandedEmptySheetRef.current = false;
  }, [connectedData]);

  // A finished pull hands the workspace over to the data sheet: drop the drawer back to its
  // narrow width instead of keeping the half-viewport compose width over the rows.
  useEffect(() => {
    const wasPulling = prevConnectPullActiveRef.current;
    const hadSheetData = prevConnectSheetDataRef.current;
    prevConnectPullActiveRef.current = connectUserPullActive;
    prevConnectSheetDataRef.current = hasConnectSheetData;
    if (!hasConnectSheetData) return;
    const pullFinished = wasPulling && !connectUserPullActive;
    const rowsJustLanded = !hadSheetData;
    if (!pullFinished && !rowsJustLanded) return;
    setDrawerExpanded(false);
  }, [connectUserPullActive, hasConnectSheetData]);

  const closePanel = useCallback(() => {
    if (isPanelClosing) return;
    setDrawerExpanded(false);
    if (connectHomeMode) onConnectHomePanelUserDismiss?.();
    setRightPanelOpen?.(false);
  }, [isPanelClosing, connectHomeMode, onConnectHomePanelUserDismiss, setRightPanelOpen]);

  /** Workspace nav / tab bar — sync context + local slide state (fixes stuck closed after X). */
  const handleConnectHomePanelManualOpen = useCallback(
    (tab) => {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
        closeTimeoutRef.current = null;
      }
      setIsPanelClosing(false);
      wasOpenRef.current = true;
      setIsPanelOpen(true);
      if (tab) setRightPanelTab?.(tab);
      setRightPanelOpen?.(true);
      if (connectHomeMode) {
        if (tab === "sheet") {
          setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.SHEET);
        } else if (tab === "charts") {
          setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.CHARTS);
        } else if (tab === "dashboard") {
          setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
        }
        setConnectHomeAnalyzeActive?.(true);
        onConnectHomePanelManualOpen?.(tab);
      }
    },
    [
      connectHomeMode,
      onConnectHomePanelManualOpen,
      setConnectHomeAnalyzeActive,
      setConnectHomeCenterView,
      setRightPanelOpen,
      setRightPanelTab,
    ],
  );

  const handleEventCandlesticksPowerMove = useCallback(async () => {
    if (connectPowerMoveBuild?.active) return;
    // Plotting is entirely in-memory, so no sign-in is needed to preview. Demo
    // still can't compose dashboards in production.
    if (isDemo && process.env.NODE_ENV === "production") {
      toast.error("Sign up to use power moves.");
      return;
    }

    powerMoveBuildAbortRef.current?.abort();
    const ac = new AbortController();
    powerMoveBuildAbortRef.current = ac;

    const eventTicker = String(connectKalshiLiveEventCandlesticksEventTicker || "").trim();
    const tickerMetaTitle = eventTicker
      ? String(connectKalshiLiveEventCandlesticksTickerMeta?.[eventTicker] || "").trim()
      : "";

    setConnectPowerMoveBuild?.({
      active: true,
      label: "Preparing dashboard…",
      progress: 2,
      error: null,
    });

    // Navigate first so the user watches charts stream into the composer.
    setSelectedDashboardCard?.(null);
    setChartComposerDock?.(null);
    setCardGridComposerDock?.(null);
    setConnectHomeAnalyzeActive?.(true);
    if (connectHomeMode) {
      setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
    } else {
      setViewing?.("dashboardComposer");
    }
    setRightPanelTab?.("dashboard");
    setRightPanelOpen?.(true);

    try {
      const result = await runEventCandlesticksDashboardPowerMove({
        dataSheets,
        tickerMetaTitle,
        signal: ac.signal,
        setChartDashboardDraft,
        setActiveChartDashboardId,
        onProgress: ({ label, progress }) => {
          setConnectPowerMoveBuild?.({
            active: true,
            label,
            progress,
            error: null,
          });
        },
      });

      if (ac.signal.aborted) return;

      setConnectPowerMoveBuild?.({
        active: false,
        label: `Dashboard ready — ${result.marketCount} charts (not saved yet)`,
        progress: 100,
        error: null,
      });
      toast.success(
        `Plotted ${result.marketCount} candlestick charts on “${result.eventTitle}”. Nothing is saved until you save the dashboard.`,
      );
    } catch (e) {
      if (e?.name === "AbortError" || ac.signal.aborted) return;
      const message = e instanceof Error ? e.message : "Failed to build dashboard.";
      setConnectPowerMoveBuild?.({
        active: false,
        label: "",
        progress: 0,
        error: message,
      });
      toast.error(message);
    }
  }, [
    connectHomeMode,
    connectKalshiLiveEventCandlesticksEventTicker,
    connectKalshiLiveEventCandlesticksTickerMeta,
    connectPowerMoveBuild?.active,
    dataSheets,
    isDemo,
    setActiveChartDashboardId,
    setCardGridComposerDock,
    setChartComposerDock,
    setChartDashboardDraft,
    setConnectHomeAnalyzeActive,
    setConnectHomeCenterView,
    setConnectPowerMoveBuild,
    setRightPanelOpen,
    setRightPanelTab,
    setSelectedDashboardCard,
    setViewing,
  ]);

  const handleHistoricalV2CandlesticksPowerMove = useCallback(async () => {
    if (connectPowerMoveBuild?.active) return;
    if (isDemo && process.env.NODE_ENV === "production") {
      toast.error("Sign up to use power moves.");
      return;
    }

    powerMoveBuildAbortRef.current?.abort();
    const ac = new AbortController();
    powerMoveBuildAbortRef.current = ac;

    setConnectPowerMoveBuild?.({
      active: true,
      label: "Preparing dashboard…",
      progress: 2,
      error: null,
    });

    setSelectedDashboardCard?.(null);
    setChartComposerDock?.(null);
    setCardGridComposerDock?.(null);
    setConnectHomeAnalyzeActive?.(true);
    if (connectHomeMode) {
      setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
    } else {
      setViewing?.("dashboardComposer");
    }
    setRightPanelTab?.("dashboard");
    setRightPanelOpen?.(true);

    try {
      const result = await runHistoricalV2CandlesticksDashboardPowerMove({
        dataSheets,
        tickerMeta: connectKalshiLiveCandlestickTickerMeta,
        signal: ac.signal,
        setChartDashboardDraft,
        setActiveChartDashboardId,
        onProgress: ({ label, progress }) => {
          setConnectPowerMoveBuild?.({
            active: true,
            label,
            progress,
            error: null,
          });
        },
      });

      if (ac.signal.aborted) return;

      setConnectPowerMoveBuild?.({
        active: false,
        label: `Dashboard ready — ${result.marketCount} charts (not saved yet)`,
        progress: 100,
        error: null,
      });
      toast.success(
        `Plotted ${result.marketCount} candlestick charts on “${result.title}”. Nothing is saved until you save the dashboard.`,
      );
    } catch (e) {
      if (e?.name === "AbortError" || ac.signal.aborted) return;
      const message = e instanceof Error ? e.message : "Failed to build dashboard.";
      setConnectPowerMoveBuild?.({
        active: false,
        label: "",
        progress: 0,
        error: message,
      });
      toast.error(message);
    }
  }, [
    connectHomeMode,
    connectKalshiLiveCandlestickTickerMeta,
    connectPowerMoveBuild?.active,
    dataSheets,
    isDemo,
    setActiveChartDashboardId,
    setCardGridComposerDock,
    setChartComposerDock,
    setChartDashboardDraft,
    setConnectHomeAnalyzeActive,
    setConnectHomeCenterView,
    setConnectPowerMoveBuild,
    setRightPanelOpen,
    setRightPanelTab,
    setSelectedDashboardCard,
    setViewing,
  ]);

  const handleOpenApiPanelFromTab = useCallback(() => {
    if (effectiveDashboardMode) {
      if (connectHomeMode) {
        handleConnectHomePanelManualOpen("dashboard");
      } else {
        setRightPanelTab?.("dashboard");
        setViewing?.("dashboardComposer");
        setRightPanelOpen?.(true);
      }
    } else if (effectiveChartMode) {
      if (connectHomeMode) {
        handleConnectHomePanelManualOpen("charts");
      } else {
        setRightPanelTab?.("charts");
        setViewing?.("charts");
        setRightPanelOpen?.(true);
      }
    } else if (connectHomeMode) {
      handleConnectHomePanelManualOpen("integrations");
      setIntegrationSidebar?.((prev) => prev ?? "polymarket");
    } else {
      setRightPanelTab?.("integrations");
      setViewing?.("dataStart");
      setIntegrationSidebar?.((prev) => prev ?? "polymarket");
      setRightPanelOpen?.(true);
    }
  }, [
    connectHomeMode,
    effectiveChartMode,
    effectiveDashboardMode,
    handleConnectHomePanelManualOpen,
    setIntegrationSidebar,
    setRightPanelOpen,
    setRightPanelTab,
    setViewing,
  ]);

  const backToDashboardLoadScreen = useCallback(() => {
    if (!dashboardMode) return;
    setSelectedDashboardCard?.(null);
    setActiveChartDashboardId?.(null);
    setChartDashboardDraft?.(null);
  }, [dashboardMode, setSelectedDashboardCard, setActiveChartDashboardId, setChartDashboardDraft]);

  const openPolymarketLiveDashboard = useCallback(() => {
    if (!polymarketLiveRealtimeSession) return;
    setPolymarketLiveDashboardActive?.(true);
    setConnectHomeAnalyzeActive?.(true);
    setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
    setRightPanelOpen?.(false);
    contextStateV2?.requestConnectAnalyzeScroll?.();
  }, [
    contextStateV2,
    polymarketLiveRealtimeSession,
    setConnectHomeAnalyzeActive,
    setConnectHomeCenterView,
    setPolymarketLiveDashboardActive,
    setRightPanelOpen,
  ]);

  const openPolymarketLiveEditor = useCallback(() => {
    if (!polymarketLiveRealtimeSession) return;
    const firstSheetId = Object.values(polymarketLiveRealtimeSession.sheetsByFeed || {})[0];
    if (firstSheetId) contextStateV2?.setActiveSheetId?.(firstSheetId);
    const firstChartId = polymarketLiveRealtimeSession.chartIds?.[0];
    if (firstChartId) {
      setActiveChartSheetId?.(firstChartId);
      setLoadedChartBuilderSnapshot?.(chartSheets?.[firstChartId]?.snapshot || null);
      setLoadedChartMeta?.(null);
    }
    setPolymarketLiveDashboardActive?.(false);
    setConnectHomeAnalyzeActive?.(true);
    setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.CHARTS);
    setRightPanelTab?.("charts");
    setRightPanelOpen?.(true);
  }, [
    chartSheets,
    contextStateV2,
    polymarketLiveRealtimeSession,
    setActiveChartSheetId,
    setConnectHomeAnalyzeActive,
    setConnectHomeCenterView,
    setLoadedChartBuilderSnapshot,
    setLoadedChartMeta,
    setPolymarketLiveDashboardActive,
    setRightPanelOpen,
    setRightPanelTab,
  ]);

  const subscribeMorePolymarketLiveMarkets = useCallback(() => {
    if (!polymarketLiveRealtimeSession) return;
    setPolymarketLiveDashboardActive?.(false);
    setPolymarketLiveRealtimeMode?.("wizard");
    setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.SHEET);
    setConnectHomeAnalyzeActive?.(false);
    contextStateV2?.setIntegrationSidebar?.("polymarket");
    contextStateV2?.requestConnectComposeScroll?.();
  }, [
    contextStateV2,
    polymarketLiveRealtimeSession,
    setConnectHomeAnalyzeActive,
    setConnectHomeCenterView,
    setPolymarketLiveDashboardActive,
    setPolymarketLiveRealtimeMode,
  ]);

  const stopPolymarketLiveDashboard = useCallback(() => {
    for (const sheetId of Object.values(polymarketLiveRealtimeSession?.sheetsByFeed || {})) {
      contextStateV2?.liveStreamActions?.stop?.(sheetId);
    }
    setPolymarketLiveDashboardActive?.(false);
    setPolymarketLiveRealtimeSession?.(null);
    setPolymarketLiveRealtimeMode?.("hub");
    setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.SHEET);
    setConnectHomeAnalyzeActive?.(false);
  }, [
    contextStateV2,
    polymarketLiveRealtimeSession,
    setConnectHomeAnalyzeActive,
    setConnectHomeCenterView,
    setPolymarketLiveDashboardActive,
    setPolymarketLiveRealtimeMode,
    setPolymarketLiveRealtimeSession,
  ]);

  const deleteDashboardFromComposer = useCallback(async () => {
    if (!chartDashboardDraft || !dashboardMode) return;
    const id = chartDashboardDraft._id;
    let removedFromDb = false;
    if (id && !isDemo && hasDbBackedUserId) {
      try {
        const res = await fetch(`/api/chart-dashboards/${id}`, { method: "DELETE" });
        const j = await res.json();
        if (!j?.success) {
          toast.error(j?.message || "Delete failed");
          return;
        }
        removedFromDb = true;
      } catch {
        toast.error("Delete failed");
        return;
      }
    }
    setSelectedDashboardCard?.(null);
    setActiveChartDashboardId?.(null);
    setChartDashboardDraft?.(null);
    setRefetchChartDashboardsTick?.((t) => (t || 0) + 1);
    if (removedFromDb) toast.success("Dashboard deleted");
    else if (id) toast.success("Dashboard removed");
    else toast.success("Draft discarded");
  }, [
    chartDashboardDraft,
    dashboardMode,
    isDemo,
    hasDbBackedUserId,
    setSelectedDashboardCard,
    setActiveChartDashboardId,
    setChartDashboardDraft,
    setRefetchChartDashboardsTick,
  ]);

  useEffect(() => () => {
    if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
  }, []);

  const renderIntegrationAvatar = (opt) => {
    if (opt.logo) {
      return (
        <span
          className={cn(
            "relative flex h-7 w-7 shrink-0 overflow-hidden rounded-full ring-1 ring-border/60",
            opt.avatarBgClass ?? "bg-muted/30",
          )}
        >
          <Image
            src={opt.logo}
            alt={opt.label || opt.value}
            fill
            className={cn(opt.avatarImageClass ?? "object-cover")}
            sizes="28px"
          />
        </span>
      );
    }
    const letter = (opt.label || opt.value)[0].toUpperCase();
    return (
      <div className="flex h-7 w-7 shrink-0 self-center place-items-center place-content-center rounded-full bg-muted/30 text-xs font-medium text-muted-foreground">
        {letter}
      </div>
    );
  };

  const renderIntegration = () => {
    switch (integrationSidebar) {
      case "polymarket":
        return (
          <Polymarket
            setConnectedData={setConnectedDataRaw}
            requestSheetDestination={requestSheetDestination}
          />
        );
      case "polymarketHistorical":
        return <PolymarketHistorical setConnectedData={setConnectedDataRaw} />;
      case "kalshiHistorical":
        return connectHomeMode ? (
          <p className="text-xs text-muted-foreground">
            Build and run your query in the compose area above.
          </p>
        ) : (
          <KalshiHistorical setConnectedData={setConnectedDataRaw} />
        );
      case "kalshiLive":
        return connectHomeMode ? (
          <p className="text-xs text-muted-foreground">
            Build and run your query in the compose area above.
          </p>
        ) : (
          <KalshiLive setConnectedData={setConnectedDataRaw} />
        );
      case "coinGecko":
        return (
          <CoinGecko
            setConnectedData={setConnectedDataRaw}
            requestSheetDestination={requestSheetDestination}
          />
        );
      case "twitter":
        return (
          <Twitter
            setConnectedData={setConnectedDataRaw}
            requestSheetDestination={requestSheetDestination}
          />
        );
      case "wallStreetBets":
        return (
          <WallStreetBets
            setConnectedData={setConnectedDataRaw}
            requestSheetDestination={requestSheetDestination}
          />
        );
      case "geckoDex":
        return (
          <GeckoDex
            setConnectedData={setConnectedDataRaw}
            requestSheetDestination={requestSheetDestination}
          />
        );
      case "binance":
        return <Binance setConnectedData={setConnectedDataRaw} />;
      case "chainlink":
        return <Chainlink setConnectedData={setConnectedDataRaw} />;
      default:
        return null;
    }
  };

  const connectAnalyzePullActive =
    showConnectIntegrationIntro && connectUserPullActive;

  const showComposeBlock =
    showConnectIntegrationIntro &&
    !guidedWorkflowPull &&
    !connectHomeAnalyzeActive &&
    !connectUserPullActive &&
    (connectHomeComposeOnly || !connectHomeAnalyzeLocked);

  const showSheetWorkspace =
    (!connectHomeComposeOnly || connectAnalyzePullActive) &&
    (!showConnectIntegrationIntro || showConnectAnalyzeSection);

  /** Connect integrations: drawer only in Step 2 analyze block, not beside compose UI. */
  const connectHomeWorkspaceLive =
    connectHomeMode &&
    showSheetWorkspace &&
    showConnectAnalyzeSection &&
    (connectHomeAnalyzeLocked || showConnectIntegrationIntro);

  /** Step 2 table view — integration pull, upload, or saved project (shared analyze shell + fillViewport grid). */
  const showConnectSheetAnalyzeUi =
    connectHomeMode &&
    (hasConnectSheetData || connectUserPullActive) &&
    !effectiveChartMode &&
    !effectiveDashboardMode &&
    !showComposeBlock &&
    ((showConnectIntegrationIntro && showConnectAnalyzeSection) ||
      isConnectUploadWithSheetData ||
      (isSavedProjectWorkspace && hasConnectSheetData) ||
      (isConnectBlankSheetWorkspace && connectHomeAnalyzeActive));

  const connectHomeSheetLayoutLive =
    connectHomeWorkspaceLive ||
    showConnectSheetAnalyzeUi ||
    connectHomeChartsActive ||
    connectHomeDashboardActive;

  const connectHomeSidebarTab =
    rightPanelTab === "sheet" ||
    rightPanelTab === "integrations" ||
    rightPanelTab === "requestHistory" ||
    rightPanelTab === "powerMoves" ||
    rightPanelTab === "equations" ||
    rightPanelTab === "relatedMarkets" ||
    rightPanelTab === "export";
  const connectHomeInAnalyzeContext = connectHomeAnalyzeActive || hasConnectSheetData;
  const connectHomeDrawerAllowed =
    !connectHomeMode ||
    (connectHomeInAnalyzeContext &&
      (connectHomePanelsVisible ||
        hasConnectSheetData ||
        connectHomeSidebarTab ||
        rightPanelTab === "charts" ||
        rightPanelTab === "dashboard") &&
      (connectHomeComposeOnly ||
        !showConnectIntegrationIntro ||
        showConnectAnalyzeSection ||
        isConnectUploadWithSheetData));
  const showSidebar = !!rightPanelOpen && connectHomeDrawerAllowed;
  const isPanelVisible = showSidebar || isPanelClosing;
  /** Edge tab to reopen the drawer after X / collapse (demo: also during compose). */
  const showPanelReopenTab =
    !showSidebar &&
    !isPanelClosing &&
    (showSheetWorkspace || (isDemo && connectHomeMode && showComposeBlock));

  const connectRequestSummaryReady = useMemo(() => {
    if (!connectHomeMode || !showConnectIntegrationIntro) return false;
    return (
      connectHomeAnalyzeActive &&
      !connectUserPullActive &&
      collectRequestCardEntries(dataSheets).length > 0
    );
  }, [
    connectHomeMode,
    showConnectIntegrationIntro,
    connectHomeAnalyzeActive,
    connectUserPullActive,
    dataSheets,
  ]);

  useEffect(() => {
    if (!connectHomeMode || !showConnectIntegrationIntro) return;
    if (!connectHomePanelsVisible || !connectHomeAnalyzeActive) return;

    if (!connectRequestSummaryReady) {
      autoOpenedRequestHistoryRef.current = false;
      return;
    }

    const designPanelTab = isConnectHomeDesignPanelTab(rightPanelTab);
    if (designPanelTab) {
      setDrawerExpanded(false);
      return;
    }

    if (connectHomePreferredPanelTab) return;
    if (autoOpenedRequestHistoryRef.current) return;

    autoOpenedRequestHistoryRef.current = true;
    setDrawerExpanded(false);
    setRightPanelTab?.("requestHistory");
  }, [
    connectHomeMode,
    showConnectIntegrationIntro,
    connectHomePanelsVisible,
    connectHomeAnalyzeActive,
    connectRequestSummaryReady,
    connectHomePreferredPanelTab,
    rightPanelTab,
    setRightPanelTab,
  ]);

  const prevConnectCenterViewRef = useRef("");
  const connectHomeCoreWorkspaceEngaged =
    connectHomeWorkspaceLive ||
    showConnectSheetAnalyzeUi ||
    connectHomeChartsActive ||
    connectHomeDashboardActive;

  useEffect(() => {
    if (!connectHomeMode || !connectHomeCoreWorkspaceEngaged) return;
    const center = connectHomeCenterView;
    const prev = prevConnectCenterViewRef.current;
    prevConnectCenterViewRef.current = center;
    const enteredChart =
      center === CONNECT_HOME_CENTER_VIEW.CHARTS &&
      prev !== CONNECT_HOME_CENTER_VIEW.CHARTS;
    const enteredDashboard =
      center === CONNECT_HOME_CENTER_VIEW.DASHBOARD &&
      prev !== CONNECT_HOME_CENTER_VIEW.DASHBOARD;
    if (!enteredChart && !enteredDashboard) return;
    handleConnectHomePanelManualOpen(
      enteredChart ? "charts" : "dashboard",
    );
  }, [
    connectHomeMode,
    connectHomeCoreWorkspaceEngaged,
    connectHomeCenterView,
    handleConnectHomePanelManualOpen,
  ]);

  useLayoutEffect(() => {
    if (!effectiveDashboardMode) {
      setMainColumnRect(null);
      return;
    }
    const el = mainColumnRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setMainColumnRect({ left: r.left, width: r.width });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [effectiveDashboardMode, rightPanelOpen, isPanelOpen, drawerExpanded, isPanelClosing]);
  useDashboardDockInset(effectiveDashboardMode ? mainColumnRect : null);
  const panelAnimatingOpen = isPanelOpen && !isPanelClosing;
  const chartSheetIds = useMemo(() => Object.keys(chartSheets || {}), [chartSheets]);
  const chartSnapshotSeed = useMemo(() => {
    if (activeChartSheetId && chartSheets?.[activeChartSheetId]) {
      return chartSheets[activeChartSheetId].snapshot ?? null;
    }
    return loadedChartBuilderSnapshot ?? null;
  }, [activeChartSheetId, chartSheets, loadedChartBuilderSnapshot]);

  const persistActiveChartSnapshot = useCallback(() => {
    if (!activeChartSheetId || typeof snapshotGetterRef.current !== "function") return;
    const snap = snapshotGetterRef.current();
    if (!snap) return;
    setChartSheets?.((prev) => {
      const cur = prev?.[activeChartSheetId] || { name: "Chart", snapshot: null, chartMeta: null };
      const markCreated = cur.userCreated === true || isPlottableBuilderSnapshot(snap);
      return {
        ...(prev || {}),
        [activeChartSheetId]: {
          ...cur,
          snapshot: snap,
          ...(markCreated ? { userCreated: true } : null),
        },
      };
    });
  }, [activeChartSheetId, setChartSheets]);

  const flushActiveChartSnapshot = useCallback(async () => {
    if (!activeChartSheetId || typeof snapshotGetterRef.current !== "function") return null;
    const snap = snapshotGetterRef.current();
    if (!snap) return null;
    setChartSheets?.((prev) => {
      const cur = prev?.[activeChartSheetId] || { name: "Chart", snapshot: null, chartMeta: null };
      const markCreated = cur.userCreated === true || isPlottableBuilderSnapshot(snap);
      return {
        ...(prev || {}),
        [activeChartSheetId]: {
          ...cur,
          snapshot: snap,
          ...(markCreated ? { userCreated: true } : null),
        },
      };
    });
    return snap;
  }, [activeChartSheetId, setChartSheets]);

  const activateChartSheet = useCallback((nextId) => {
    if (!nextId || nextId === activeChartSheetId) return;
    persistActiveChartSnapshot();
    const next = chartSheets?.[nextId];
    setActiveChartSheetId?.(nextId);
    setLoadedChartBuilderSnapshot?.(next?.snapshot ?? null);
    setLoadedChartMeta?.(next?.chartMeta ?? null);
  }, [
    activeChartSheetId,
    chartSheets,
    persistActiveChartSnapshot,
    setActiveChartSheetId,
    setLoadedChartBuilderSnapshot,
    setLoadedChartMeta,
  ]);

  const deleteActiveChartSheet = useCallback(() => {
    if (!activeChartSheetId) return;
    const ids = Object.keys(chartSheets || {});
    if (ids.length <= 1) {
      toast.message("Keep at least one chart.");
      return;
    }
    const idx = ids.indexOf(activeChartSheetId);
    if (idx < 0) return;
    const removeId = activeChartSheetId;
    const remaining = ids.filter((id) => id !== removeId);
    const nextActive = idx > 0 ? remaining[idx - 1] : remaining[0];
    const nextEntry = chartSheets?.[nextActive];
    setChartSheets?.((prev) => {
      const next = { ...(prev || {}) };
      delete next[removeId];
      return next;
    });
    setActiveChartSheetId?.(nextActive);
    setLoadedChartBuilderSnapshot?.(nextEntry?.snapshot ?? null);
    setLoadedChartMeta?.(nextEntry?.chartMeta ?? null);
  }, [
    activeChartSheetId,
    chartSheets,
    setChartSheets,
    setActiveChartSheetId,
    setLoadedChartBuilderSnapshot,
    setLoadedChartMeta,
  ]);

  useEffect(() => {
    if (!effectiveChartMode) return;
    // Activate a sheet when none is selected, or the active id was removed.
    if (activeChartSheetId && chartSheets?.[activeChartSheetId]) return;
    const firstId = Object.keys(chartSheets || {})[0];
    if (firstId) {
      setActiveChartSheetId?.(firstId);
      return;
    }
    // First visit to charts with no chart tabs yet — seed one so controls + canvas have a target.
    if (typeof addNewChartAndActivate === "function") {
      addNewChartAndActivate(() => {
        setLoadedChartBuilderSnapshot?.(null);
      });
    }
  }, [
    effectiveChartMode,
    chartSheets,
    activeChartSheetId,
    setActiveChartSheetId,
    addNewChartAndActivate,
    setLoadedChartBuilderSnapshot,
  ]);

  useEffect(() => {
    if (!setChartSnapshotFlusher) return;
    setChartSnapshotFlusher(() => flushActiveChartSnapshot);
    return () => setChartSnapshotFlusher(() => async () => null);
  }, [flushActiveChartSnapshot, setChartSnapshotFlusher]);

  useEffect(() => {
    if (!activeChartSheetId) return;
    if (!loadedChartMeta && !loadedChartBuilderSnapshot) return;
    setChartSheets?.((prev) => {
      const cur = prev?.[activeChartSheetId] || { name: "Chart", snapshot: null, chartMeta: null };
      const curId = cur.chartMeta?._id != null ? String(cur.chartMeta._id) : "";
      const loadedId = loadedChartMeta?._id != null ? String(loadedChartMeta._id) : "";
      // Only sync meta when this tab already owns that chart document. Never attach a
      // foreign chart _id onto a tab that has none / a different id (multi-chart publish bug).
      const metaMatches =
        !!loadedChartMeta && !!curId && !!loadedId && curId === loadedId;
      return {
        ...(prev || {}),
        [activeChartSheetId]: {
          ...cur,
          name: metaMatches ? loadedChartMeta?.chart_name || cur.name : cur.name,
          chartMeta: metaMatches ? loadedChartMeta : cur.chartMeta || null,
          // Prefer in-memory chartSheets snapshot — it is flushed from the live builder and may include
          // edits (e.g. chartLineFilters) that loadedChartBuilderSnapshot has not caught up with yet.
          snapshot: cur.snapshot ?? loadedChartBuilderSnapshot ?? null,
        },
      };
    });
  }, [activeChartSheetId, loadedChartBuilderSnapshot, loadedChartMeta, setChartSheets]);

  /** Collapsed (default) vs expanded — spacer reserves width; aside is fixed (mobile: inset-x-0 + w-auto). */
  const drawerWidthCollapsed = "w-[18rem] min-w-[18rem] sm:w-[300px] sm:min-w-[300px]";
  const drawerSpacerWidthClass = drawerExpanded
    ? "max-md:w-[100dvw] max-md:min-w-0 max-md:max-w-[100dvw] md:w-1/2 md:min-w-0 md:max-w-[50vw] 2xl:w-1/3 2xl:max-w-[33.333vw]"
    : drawerWidthCollapsed;
  const drawerAsideWidthClass = drawerExpanded
    ? "max-md:w-auto max-md:min-w-0 max-md:max-w-none md:w-1/2 md:min-w-0 md:max-w-[50vw] 2xl:w-1/3 2xl:max-w-[33.333vw]"
    : drawerWidthCollapsed;

  /** Demo: overlay on spacer (one column). App connect-home: fixed to viewport. */
  const drawerAsidePositionClass =
    isDemo && connectHomeMode
      ? connectHomeDrawerAsideDemoClass
      : cn(
          connectHomeDrawerAsideFixedClass,
          connectHomeMode
            ? "right-0 top-[calc(4.5rem+0.5rem)] max-h-[calc(100dvh-4.5rem-0.75rem)]"
            : "right-2 sm:right-4",
        );

  const connectHomeGridSurface =
    "[&_.ag-theme-balham]:bg-white [&_.ag-theme-balham]:[--ag-background-color:#ffffff] [&_.ag-theme-balham]:[--ag-odd-row-background-color:#ffffff] [&_.ag-theme-balham]:[--ag-header-background-color:#ffffff]";

  const connectWorkspaceNav = showConnectWorkspaceNav ? (
    <ConnectHomeWorkspaceNav
      compact
      className="mb-1 shrink-0 px-0.5 sm:px-1"
      onPanelManualOpen={handleConnectHomePanelManualOpen}
    />
  ) : null;

  const layout = (
    <div className={cn(
      "flex min-h-0 w-full max-w-full flex-1 flex-col gap-4 overflow-x-hidden px-2 py-2 sm:gap-6 sm:px-4",
      // In demo embeds, treat this component as the "viewport" for the right panel.
      // The parent container should clip overflow; we still set relative here so `absolute` works.
      isDemo && "relative",
      connectHomeMode && "bg-white dark:bg-background",
      connectHomeMode && connectHomeGridSurface,
      connectHomeAnalyzeDashboard &&
        !showConnectIntegrationIntro &&
        "px-0 sm:px-1 md:px-2",
      showConnectIntegrationIntro &&
        "min-h-0 gap-0 px-0 py-0 sm:gap-0 sm:px-0 sm:py-0 md:px-0 lg:px-0",
      isDemo && connectHomeMode && "overflow-x-visible",
      connectHomeComposeOnly && "flex min-h-0 flex-1 flex-col overflow-hidden",
      connectHomeWorkspaceLive && "flex min-h-0 flex-1 flex-col",
      connectAnalyzePullActive && connectHomeWorkspaceLive && "min-h-0 flex-1 overflow-hidden",
    )}>
      <ReplaceOrNewSheetDialog
        open={replaceOrNewSheetOpen}
        existingColumnNames={existingColumnNames}
        onOpenChange={(open) => {
          if (!open) resolveSheetDestination(null);
          else setReplaceOrNewSheetOpen(true);
        }}
        onAddToCurrent={(sameSheet) =>
          resolveSheetDestination({ action: "append", sameSheet })
        }
        onReplace={() => resolveSheetDestination("replace")}
        onAddNewSheet={() => resolveSheetDestination("new_sheet")}
      />
      {connectHomeDataLakePullBridge || connectHomeIntegrationPullBridge ? (
        <div
          className="pointer-events-none fixed h-px w-px overflow-hidden opacity-0"
          aria-hidden
        >
          {connectHomeDataLakePullBridge ? (
            connectWorkspace === "polymarketHistorical" ? (
              <PolymarketHistorical setConnectedData={setConnectedDataRaw} connectHomePullBridge />
            ) : (
              <KalshiHistorical setConnectedData={setConnectedDataRaw} connectHomePullBridge />
            )
          ) : null}
          {connectHomeIntegrationPullBridge ? (
            connectWorkspace === "polymarket" ? (
              <Polymarket
                setConnectedData={setConnectedDataRaw}
                requestSheetDestination={requestSheetDestination}
                connectHomePullBridge
              />
            ) : connectWorkspace === "kalshiHistoricalV2" ? (
              <KalshiHistoricalV2 setConnectedData={setConnectedDataRaw} connectHomePullBridge />
            ) : connectWorkspace === "kalshiLive" ? (
              <KalshiLive setConnectedData={setConnectedDataRaw} connectHomePullBridge />
            ) : connectWorkspace === "chainlink" ? (
              <Chainlink connectHomePullBridge />
            ) : (
              <Binance setConnectedData={setConnectedDataRaw} connectHomePullBridge />
            )
          ) : null}
        </div>
      ) : null}
      {showComposeBlock ? (
        <div
          id="connect-home-compose"
          className={cn(
            connectHomeComposeOnly
              ? cn(
                  connectHomeComposeScrollerClass,
                  isDemo ? "pb-12 sm:pb-14" : "pb-6 sm:pb-8",
                )
              : cn("w-full min-w-0 shrink-0", isDemo ? "pb-16" : "pb-96"),
          )}
        >
          <ConnectHomeIntegrationWorkflow integrationId={connectWorkspace} />
        </div>
      ) : null}
      {showSheetWorkspace ? (
      <div
        className={cn(
          connectHomeSheetLayoutLive
            ? connectHomeAnalyzeLocked || isDemo
              ? cn(connectHomeAnalyzeRowClass, isDemo && connectHomeAnalyzeRowDemoClass)
              : connectHomeWorkspaceRowClass
            : "flex min-h-0 w-full max-w-full min-w-0 flex-1 flex-row gap-4 transition-[gap] duration-300 ease-out sm:w-full sm:gap-6",
          connectAnalyzePullActive && "min-h-0 flex-1",
        )}
      >
        <main
          ref={mainColumnRef}
          id={connectHomeSheetLayoutLive ? "connect-home-analyze-sheet" : undefined}
          {...(guidedDataSheetTargetReady && connectHomeSheetLayoutLive
            ? { [GUIDED_TARGET_ATTR]: KALSHI_GUIDED_TARGETS.dataSheet }
            : {})}
          className={cn(
            connectHomeSheetLayoutLive
              ? isDemo
                ? connectDemoAnalyzeMainClass
                : connectHomeAnalyzeMainClass
              : "relative min-w-0 flex-1",
            !connectHomeSheetLayoutLive &&
              (effectiveChartMode || connectHomeAnalyzeDashboard
                ? "flex min-h-0 flex-col overflow-hidden"
                : "overflow-auto"),
            effectiveDashboardMode && "scroll-pb-40",
            connectHomeMode && "bg-white dark:bg-background",
          )}
        >
          {connectHomeSheetLayoutLive && !connectHomeAnalyzeLocked ? (
            <div
              id="connect-home-analyze-anchor"
              className={cn("h-0 w-full shrink-0 snap-start", connectAnalyzeAnchorClass)}
              aria-hidden
            />
          ) : null}
          {!isDemo && showPanelReopenTab ? (
            <OpenApiPanelTab
              contained={false}
              instantOpen={connectHomeMode}
              onOpen={handleOpenApiPanelFromTab}
            />
          ) : null}
          {effectiveDashboardMode ? (
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col",
                connectHomeSheetLayoutLive &&
                  !isDemo &&
                  CONNECT_HOME_WORKSPACE_MIN_H,
              )}
            >
              {connectWorkspaceNav}
              {connectPowerMoveBuild?.active ? (
                <div className="shrink-0 border-b border-amber-500/30 bg-amber-50/80 px-3 py-2 dark:bg-amber-950/40">
                  <ConnectProgressWithLabel
                    label={connectPowerMoveBuild.label || "Constructing dashboard…"}
                    progress={connectPowerMoveBuild.progress ?? 0}
                  />
                </div>
              ) : null}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                {polymarketLiveDashboardActive && polymarketLiveRealtimeSession ? (
                  <div className="min-h-0 flex-1 overflow-auto px-4 py-5 sm:px-6 lg:px-8">
                    <div className="mx-auto w-full max-w-[90rem]">
                      <PolymarketLiveRealtimeDashboard
                        session={polymarketLiveRealtimeSession}
                        onSubscribeMore={subscribeMorePolymarketLiveMarkets}
                        onStop={stopPolymarketLiveDashboard}
                        onOpenEditor={openPolymarketLiveEditor}
                      />
                    </div>
                  </div>
                ) : (
                  <DashboardComposerPage user={user} />
                )}
              </div>
            </div>
          ) : effectiveChartMode ? (
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col",
                connectHomeSheetLayoutLive &&
                  !isDemo &&
                  CONNECT_HOME_WORKSPACE_MIN_H,
              )}
            >
              {connectWorkspaceNav}
              {!showConnectWorkspaceNav ? (
              <div className="mb-2 flex flex-wrap items-center gap-1">
                {chartSheetIds.map((id) => (
                  <code
                    key={id}
                    className={`${id === activeChartSheetId ? "bg-violet-300/80 text-violet-950 dark:bg-violet-800/70 dark:text-violet-50" : "bg-violet-100/70 text-violet-950 cursor-pointer hover:bg-violet-200/90 dark:bg-violet-950/40 dark:text-violet-100 dark:hover:bg-violet-900/60"} relative rounded px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold`}
                    onClick={() => activateChartSheet(id)}
                  >
                    {chartSheets?.[id]?.name || id}
                  </code>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-[10px]"
                  onClick={async () => {
                    const flushedSnapshot = await flushActiveChartSnapshot();
                    const paletteSeed = resolvePaletteSeedForNewChart({
                      chartSheets,
                      activeChartSheetId,
                      flushedSnapshot,
                    });
                    setLoadedChartMeta?.(null);
                    addNewChartAndActivate?.(
                      () => {
                        setLoadedChartBuilderSnapshot?.(paletteSeed);
                      },
                      { initialSnapshot: paletteSeed },
                    );
                  }}
                >
                  <Plus className="mr-1 h-3 w-3" /> New chart
                </Button>
                {chartSheetIds.length > 1 ? (
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex shrink-0">
                          <DestructiveIconButton
                            ariaLabel="Delete current chart"
                            title="Delete current chart"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteActiveChartSheet();
                            }}
                          />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="bottom" sideOffset={6} className="text-xs">
                        Delete current chart
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                ) : null}
              </div>
              ) : null}
              {isDemo ? (
                <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 pb-2 sm:justify-start">
                  <h2 className="text-sm font-semibold leading-snug tracking-tight text-foreground sm:text-base">
                    Charts
                  </h2>
                  <DemoSignUpBadge />
                </div>
              ) : null}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <ChartCanvas />
              </div>
            </div>
          ) : showConnectSheetAnalyzeUi ? (
            <ConnectHomeAnalyzeSection
              user={user}
              startNew={startNew}
              setStartNew={setStartNew}
              showWorkspaceNav
              showIntro={
                !isConnectUploadAnalyze &&
                !isSavedProjectWorkspace &&
                !isConnectBlankSheetWorkspace
              }
              embeddedInFixedViewport={connectHomeAnalyzeLocked}
              onPanelManualOpen={handleConnectHomePanelManualOpen}
            />
          ) : (
            <>
              {showConnectWorkspaceNav ? connectWorkspaceNav : null}
              <DataView
                user={user}
                startNew={startNew}
                setStartNew={setStartNew}
                fillViewport={!!showConnectWorkspaceNav}
              />
            </>
          )}
        </main>

        {/* Right: API playground — slide in when opened, slide out when X is clicked */}
        {isPanelVisible && (
          <>
            {/* Spacer: keeps main from expanding when panel is fixed */}
            <div
              className={cn(
                "shrink-0 transition-[width,min-width,max-width] duration-300 ease-out",
                isPanelClosing || !isPanelOpen ? "w-0 min-w-0 max-w-0 overflow-hidden" : drawerSpacerWidthClass,
              )}
              aria-hidden
            />
            <aside
              className={cn(
                drawerAsidePositionClass,
                !connectHomeMode &&
                  (drawerExpanded
                    ? "max-md:left-0 max-md:right-0 md:right-4"
                    : "right-2 sm:right-4"),
                drawerAsideWidthClass,
                isPanelClosing || !isPanelOpen ? "translate-x-full" : "translate-x-0",
                connectHomeMode && "shadow-lg",
              )}
            >
              <div className="h-full min-h-0 w-full flex flex-col">
                <div
                  className={cn(
                    "flex h-full flex-col border bg-background/80 backdrop-blur-sm shadow-sm",
                    connectHomeMode ? "rounded-l-lg rounded-r-none border-r-0" : "rounded-lg",
                  )}
                >
                  <Tabs
                    value={rightPanelTab || "integrations"}
                    onValueChange={(v) => {
                      setRightPanelTab?.(v);
                      setRightPanelOpen?.(true);
                      if (connectHomeMode) {
                        if (v === "sheet") {
                          setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.SHEET);
                        } else if (v === "charts") {
                          setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.CHARTS);
                        } else if (v === "dashboard") {
                          setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
                        }
                        handleConnectHomePanelManualOpen(v);
                        if (v === "integrations") {
                          setIntegrationSidebar?.((prev) => prev ?? "polymarket");
                        }
                        if (v === "sheet" || v === "charts" || v === "dashboard" || v === "export") {
                          setDrawerExpanded(false);
                        }
                        return;
                      }
                      if (v === "dashboard") {
                        setViewing?.("dashboardComposer");
                        return;
                      }
                      if (v === "charts") {
                        setViewing?.("charts");
                        return;
                      }
                      if (v === "integrations") {
                        setViewing?.("dataStart");
                        setIntegrationSidebar?.((prev) => prev ?? "polymarket");
                        return;
                      }
                      // export: keep current main workspace
                    }}
                    className="flex h-full flex-col"
                  >
                    <TooltipProvider delayDuration={200}>
                      <div className="relative flex min-w-0 items-center gap-1 p-1.5">
                        <TabsList
                          className={cn(
                            "h-auto min-h-0 w-fit max-w-full justify-start gap-0.5 overflow-x-auto overflow-y-hidden rounded bg-slate-100 p-px text-slate-500 dark:bg-slate-800 dark:text-slate-400",
                            drawerExpanded && "flex-wrap",
                          )}
                        >
                          {RIGHT_PANEL_TAB_ITEMS.map(({ value, label, Icon }) => {
                            const iconOnly = !drawerExpanded;
                            // Gradual flash to surface an available power move until the tab is opened.
                            const flashPowerMove =
                              value === "powerMoves" &&
                              (!!connectPowerMove ||
                                hasEventCandlesticksLiveGroup ||
                                hasMarketCandlesticksLiveGroup ||
                                !!polymarketLiveRealtimeSession) &&
                              rightPanelTab !== "powerMoves";
                            return (
                              <TabsTrigger
                                key={value}
                                value={value}
                                title={iconOnly ? label : undefined}
                                className={cn(
                                  "shrink-0 gap-1 py-0 text-[10px] transition-colors aria-selected:z-[1] aria-selected:bg-white aria-selected:text-slate-950 aria-selected:shadow-sm dark:aria-selected:bg-slate-950 dark:aria-selected:text-slate-50",
                                  iconOnly
                                    ? "h-5 w-5 px-0"
                                    : "h-6 px-1.5",
                                  flashPowerMove &&
                                    "animate-pulse bg-amber-400/20 text-amber-600 dark:bg-amber-400/15 dark:text-amber-400",
                                )}
                                aria-label={label}
                              >
                                {drawerExpanded ? (
                                  <>
                                    <Icon className="h-3 w-3 shrink-0" aria-hidden />
                                    <span className="truncate">{label}</span>
                                  </>
                                ) : (
                                  <Icon className="h-3 w-3 shrink-0" aria-hidden />
                                )}
                              </TabsTrigger>
                            );
                          })}
                        </TabsList>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {drawerExpanded ? (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-5 w-5 shrink-0"
                                    onClick={() => setDrawerExpanded(false)}
                                    aria-label="Narrow panel"
                                  >
                                    <ChevronRight className="h-3 w-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="text-xs">
                                  Narrow panel
                                </TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-5 w-5 shrink-0"
                                    onClick={closePanel}
                                    aria-label="Close panel"
                                  >
                                    <X className="h-3 w-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="text-xs">
                                  Close panel
                                </TooltipContent>
                              </Tooltip>
                            </>
                          ) : (
                            <>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-5 w-5 shrink-0"
                                    onClick={() => setDrawerExpanded(true)}
                                    aria-label="Expand panel"
                                  >
                                    <ChevronLeft className="h-3 w-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="text-xs">
                                  Expand
                                </TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-5 w-5 shrink-0"
                                    onClick={closePanel}
                                    aria-label="Close panel"
                                  >
                                    <X className="h-3 w-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="text-xs">
                                  Close panel
                                </TooltipContent>
                              </Tooltip>
                            </>
                          )}
                        </div>
                      </div>
                    </TooltipProvider>

                    <div
                      className={cn(
                        "min-h-0 min-w-0 flex-1 pb-2",
                        drawerExpanded ? "w-full max-w-none px-3 sm:px-4" : "max-w-full px-2",
                      )}
                    >
                      <TabsContent value="sheet" className="m-0 h-full w-full min-w-0 max-w-full overflow-hidden">
                        <ConnectHomeSheetPanel />
                      </TabsContent>

                      <TabsContent value="integrations" className="m-0 h-full w-full min-w-0 max-w-full">
                        <div className="flex h-full w-full min-w-0 max-w-full flex-col gap-2 px-0.5">
                          <ConnectIntegrationsPickerList connectHomeMode={connectHomeMode} />
                          {!connectHomeMode && integrationSidebar ? (
                            <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-auto overflow-x-hidden rounded-md border bg-muted/30 p-3">
                              {renderIntegration()}
                            </div>
                          ) : null}
                        </div>
                      </TabsContent>

                      <TabsContent
                        value="requestHistory"
                        className="m-0 flex h-full w-full min-w-0 max-w-full flex-col overflow-hidden"
                      >
                        <ConnectHomeRequestHistory />
                      </TabsContent>

                      <TabsContent
                        value="equations"
                        className="m-0 h-full w-full min-w-0 max-w-full overflow-auto"
                      >
                        <FormulaEquationsCatalog className="p-3" />
                      </TabsContent>

                      <TabsContent
                        value="relatedMarkets"
                        className="m-0 h-full w-full min-w-0 max-w-full overflow-hidden"
                      >
                        <RelatedMarketsPanel />
                      </TabsContent>

                      <TabsContent
                        value="powerMoves"
                        className="m-0 h-full w-full min-w-0 max-w-full overflow-auto"
                      >
                        <div className="flex w-full min-w-0 flex-col gap-2 p-2">
                          {connectPowerMoveBuild?.active ||
                          (connectPowerMoveBuild?.progress === 100 &&
                            !connectPowerMoveBuild?.error) ||
                          connectPowerMoveBuild?.error ? (
                            <div className="space-y-2 rounded-md border border-border/60 bg-muted/20 p-2">
                              {connectPowerMoveBuild?.error ? (
                                <p className="text-xs text-destructive">{connectPowerMoveBuild.error}</p>
                              ) : (
                                <ConnectProgressWithLabel
                                  label={
                                    connectPowerMoveBuild?.label || "Constructing dashboard…"
                                  }
                                  progress={connectPowerMoveBuild?.progress ?? 0}
                                />
                              )}
                            </div>
                          ) : null}

                          {polymarketLiveRealtimeSession ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-auto w-full justify-start gap-2 whitespace-normal px-2.5 py-2 text-left text-xs"
                                onClick={openPolymarketLiveDashboard}
                              >
                                <LayoutDashboard
                                  className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                                  aria-hidden
                                />
                                <span className="min-w-0">Live Dashboard</span>
                              </Button>
                              <p className="px-1 text-[11px] leading-snug text-muted-foreground">
                                Return to the active Polymarket WebSocket dashboard.
                              </p>
                            </>
                          ) : null}

                          {showKalshiCandlesticksLiveControls ? (
                            <>
                              <EventCandlesticksLiveFeedControls />
                              {showEventCandlesticksPowerMoves ? (
                                <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!!connectPowerMoveBuild?.active}
                                className="h-auto w-full justify-start gap-2 whitespace-normal px-2.5 py-2 text-left text-xs"
                                onClick={handleEventCandlesticksPowerMove}
                              >
                                <Zap
                                  className="h-3.5 w-3.5 shrink-0 text-amber-500"
                                  aria-hidden
                                />
                                <span className="min-w-0">
                                  One click plot all candlesticks on dashboard
                                </span>
                              </Button>
                              <p className="px-1 text-[11px] leading-snug text-muted-foreground">
                                Plots from the data already in memory, ordered by current chance.
                                Save the project to keep the charts and candles.
                              </p>
                                </>
                              ) : null}
                            </>
                          ) : null}
                          {showTradesLiveControls ? <TradesLiveFeedControls /> : null}
                          {showOrderbookLiveControls ? <OrderbookLiveFeedControls /> : null}
                          {!showAnyLivePowerMoveControls &&
                          connectPowerMove === "historical_v2_candlesticks" ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!!connectPowerMoveBuild?.active}
                                className="h-auto w-full justify-start gap-2 whitespace-normal px-2.5 py-2 text-left text-xs"
                                onClick={handleHistoricalV2CandlesticksPowerMove}
                              >
                                <Zap
                                  className="h-3.5 w-3.5 shrink-0 text-amber-500"
                                  aria-hidden
                                />
                                <span className="min-w-0">
                                  One click plot all candlesticks on dashboard
                                </span>
                              </Button>
                              <p className="px-1 text-[11px] leading-snug text-muted-foreground">
                                Plots every historical candlestick sheet already in memory onto one
                                dashboard. Save the project to keep the charts and candles.
                              </p>
                            </>
                          ) : !polymarketLiveRealtimeSession &&
                            !showAnyLivePowerMoveControls &&
                            connectPowerMove !== "historical_v2_candlesticks" ? (
                            <p className="px-1 py-2 text-xs text-muted-foreground">
                              No power moves available yet.
                            </p>
                          ) : null}                        </div>
                      </TabsContent>

                      <TabsContent
                        value="charts"
                        className="m-0 flex h-full min-h-0 min-w-0 w-full max-w-full flex-col overflow-hidden data-[state=inactive]:hidden"
                      >
                        <div
                          className={cn(
                            "min-h-0 min-w-0 flex-1 max-w-full overflow-x-hidden overflow-y-auto",
                            drawerExpanded ? "w-full p-1 sm:p-2" : "p-1",
                          )}
                        >
                          {effectiveDashboardMode ? (
                            <div className="space-y-3 p-2 text-xs text-muted-foreground">
                              <p>
                                Build and save charts in the Chart workspace. They appear in each dashboard
                                card&apos;s chart picker.
                              </p>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                className="w-full"
                                onClick={() => {
                                  if (!connectHomeMode) setViewing?.("charts");
                                  setRightPanelOpen?.(false);
                                }}
                              >
                                Open chart workspace
                              </Button>
                            </div>
                          ) : (
                            <ChartControls />
                          )}
                        </div>
                      </TabsContent>

                      <TabsContent value="dashboard" className="m-0 h-full min-w-0 w-full max-w-full overflow-hidden">
                        <div className={DASH_PANEL_SCROLL}>
                          {!effectiveDashboardMode ? (
                            <p>
                              Open the dashboard composer to edit rows and cards, or choose this tab again after
                              switching workspace.
                            </p>
                          ) : chartDashboardDraft ? (
                            <div className={DASH_PANEL_ROOT}>
                              <div className={DASH_PANEL_SECTION}>
                                <div className="flex w-full min-w-0 items-center justify-between gap-1 overflow-hidden">
                                  <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                                    <Label
                                      htmlFor="dash-associated-project"
                                      className={DASH_PANEL_LABEL}
                                    >
                                      Associated Project
                                    </Label>
                                    <TooltipProvider delayDuration={200}>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <button
                                            type="button"
                                            className="-m-0.5 inline-flex rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                                            aria-label="About associated project"
                                          >
                                            <Info className="h-3 w-3 shrink-0" />
                                          </button>
                                        </TooltipTrigger>
                                        <TooltipContent
                                          side="bottom"
                                          sideOffset={6}
                                          className="z-[100] max-w-[260px] text-xs leading-snug"
                                        >
                                          All dashboards need to be associated with a parent project. Click the
                                          dropdown to select a parent project.
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  </div>
                                  <div className="inline-flex shrink-0 items-center gap-1">
                                    <TooltipProvider delayDuration={200}>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <span className="inline-flex shrink-0">
                                            <YellowIconButton
                                              className="h-2.5 w-2.5 min-h-0 min-w-0 shrink-0"
                                              ariaLabel="back to load screen"
                                              title="back to load screen"
                                              onClick={backToDashboardLoadScreen}
                                            />
                                          </span>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom" sideOffset={6} className="z-[100] text-xs">
                                          back to load screen
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                    <TooltipProvider delayDuration={200}>
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <span className="inline-flex shrink-0">
                                            <DestructiveIconButton
                                              ariaLabel="delete"
                                              title="delete"
                                              onClick={deleteDashboardFromComposer}
                                            />
                                          </span>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom" sideOffset={6} className="z-[100] text-xs">
                                          delete
                                        </TooltipContent>
                                      </Tooltip>
                                    </TooltipProvider>
                                  </div>
                                </div>
                                <div className="w-full min-w-0 max-w-full overflow-hidden">
                                  <Select
                                    value={
                                      chartDashboardDraft.data_set_id
                                        ? String(chartDashboardDraft.data_set_id)
                                        : "__"
                                    }
                                    onValueChange={(v) => {
                                      if (v === "__") return;
                                      setChartDashboardDraft?.((prev) => ({
                                        ...(prev || {}),
                                        data_set_id: v,
                                      }));
                                    }}
                                  >
                                    <SelectTrigger
                                      id="dash-associated-project"
                                      className={DASH_PANEL_SELECT}
                                    >
                                      <SelectValue placeholder="Select project" />
                                    </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__">Select project</SelectItem>
                                    {dashboardDataSetOptions.map((d) => (
                                      <SelectItem key={d.id} value={d.id}>
                                        {d.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                  </Select>
                                </div>
                              </div>
                              <div className={DASH_PANEL_SECTION}>
                                <Label htmlFor="dash-name-panel" className={DASH_PANEL_LABEL}>
                                  Internal name
                                </Label>
                                <Input
                                  id="dash-name-panel"
                                  className={DASH_PANEL_INPUT}
                                  placeholder="name your dashboard"
                                  value={chartDashboardDraft.dashboard_name || ""}
                                  onChange={(e) =>
                                    setChartDashboardDraft?.((prev) => ({
                                      ...(prev || {}),
                                      dashboard_name: e.target.value,
                                    }))
                                  }
                                />
                              </div>
                              <Collapsible
                                open={headingsPanelOpen}
                                onOpenChange={setHeadingsPanelOpen}
                                className={DASH_PANEL_COLLAPSIBLE}
                              >
                                <CollapsibleTrigger asChild>
                                  <button type="button" className={DASH_PANEL_COLLAPSE_TRIGGER}>
                                    <span>Headings</span>
                                    <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform duration-200" />
                                  </button>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="space-y-2 border-t border-border/60 px-1.5 pb-2 pt-1.5">
                                  <div className="grid gap-1">
                                    <Label htmlFor="dash-page-title-panel" className={DASH_PANEL_LABEL}>
                                      Page title
                                    </Label>
                                    <Input
                                      id="dash-page-title-panel"
                                      className={cn(
                                        DASH_PANEL_INPUT,
                                        getPageTextBlockSidebarClasses(chartDashboardDraft?.theme, "pageTitle"),
                                      )}
                                      style={getPageTextBlockSidebarStyle(chartDashboardDraft?.theme, "pageTitle")}
                                      value={chartDashboardDraft.page_heading || ""}
                                      onChange={(e) =>
                                        setChartDashboardDraft?.((prev) => ({
                                          ...(prev || {}),
                                          page_heading: e.target.value,
                                        }))
                                      }
                                      onFocus={() => {
                                        setHeadingsPanelOpen(true);
                                        openPageTitleDock();
                                      }}
                                      placeholder="Your Title"
                                    />
                                  </div>
                                  <div className="grid gap-1">
                                    <Label htmlFor="dash-page-subheading-panel" className={DASH_PANEL_LABEL}>
                                      Page subheading
                                    </Label>
                                    <Textarea
                                      id="dash-page-subheading-panel"
                                      rows={2}
                                      className={cn(
                                        "min-h-[2.75rem] w-full min-w-0 resize-y px-2 py-1 text-xs text-foreground",
                                        getPageTextBlockSidebarClasses(chartDashboardDraft?.theme, "pageSubheading"),
                                      )}
                                      style={getPageTextBlockSidebarStyle(chartDashboardDraft?.theme, "pageSubheading")}
                                      value={chartDashboardDraft.page_subheading || ""}
                                      onChange={(e) =>
                                        setChartDashboardDraft?.((prev) => ({
                                          ...(prev || {}),
                                          page_subheading: e.target.value,
                                        }))
                                      }
                                      onFocus={() => {
                                        setHeadingsPanelOpen(true);
                                        openPageSubheadingDock();
                                      }}
                                      placeholder={PAGE_SUBHEADING_PLACEHOLDER}
                                    />
                                  </div>
                                </CollapsibleContent>
                              </Collapsible>

                              <Collapsible
                                defaultOpen={false}
                                className={DASH_PANEL_COLLAPSIBLE}
                              >
                                <CollapsibleTrigger asChild>
                                  <button type="button" className={DASH_PANEL_COLLAPSE_TRIGGER}>
                                    <span>Design</span>
                                    <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform duration-200" />
                                  </button>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="space-y-2 border-t border-border/60 px-1.5 pb-2 pt-1.5">
                                  <div className="grid gap-1">
                                    <Label htmlFor="dash-bg-style" className={DASH_PANEL_LABEL}>
                                      Background style
                                    </Label>
                                    <div className="w-full min-w-0 max-w-full overflow-hidden">
                                      <Select
                                        value={chartDashboardDraft.theme?.background || "none"}
                                        onValueChange={(v) =>
                                          setChartDashboardDraft?.((prev) => ({
                                            ...(prev || {}),
                                            theme: { ...(prev?.theme || {}), background: v },
                                          }))
                                        }
                                      >
                                        <SelectTrigger
                                          id="dash-bg-style"
                                          className={DASH_PANEL_SELECT}
                                        >
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="none">None</SelectItem>
                                          <SelectItem value="dotPattern">Dot pattern</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Label className={DASH_PANEL_LABEL}>Background color</Label>
                                    <ChartColorPalettePopover
                                      value={chartDashboardDraft.theme?.background_color || null}
                                      onChange={(color) =>
                                        setChartDashboardDraft?.((prev) => ({
                                          ...(prev || {}),
                                          theme: { ...(prev?.theme || {}), background_color: color },
                                        }))
                                      }
                                      ariaLabel="Dashboard background color"
                                      triggerClassName="h-6 w-6"
                                      onClear={() =>
                                        setChartDashboardDraft?.((prev) => ({
                                          ...(prev || {}),
                                          theme: { ...(prev?.theme || {}), background_color: "" },
                                        }))
                                      }
                                    />
                                  </div>
                                </CollapsibleContent>
                              </Collapsible>

                              <Collapsible
                                defaultOpen
                                className={DASH_PANEL_COLLAPSIBLE}
                              >
                                <CollapsibleTrigger asChild>
                                  <button type="button" className={DASH_PANEL_COLLAPSE_TRIGGER}>
                                    <span>Layers</span>
                                    <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground transition-transform duration-200" />
                                  </button>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="border-t border-border/60 px-1.5 pb-2 pt-1.5">
                                  {(() => {
                                    const rows = chartDashboardDraft?.layout?.rows ?? [];
                                    const layers = flattenDashboardLayers(
                                      chartDashboardDraft?.layout || { version: 1, rows: [] },
                                    );
                                    if (!layers.length) {
                                      return (
                                        <p className="text-[10px] leading-snug text-muted-foreground">
                                          No blocks yet. Use Chart, Cards, or Text in the bottom bar.
                                        </p>
                                      );
                                    }
                                    return (
                                      <DragDropContext onDragEnd={onDashboardChartSlotsDragEnd}>
                                        <Droppable droppableId="dashboard-chart-slots">
                                          {(dropProvided) => (
                                            <ul
                                              ref={dropProvided.innerRef}
                                              {...dropProvided.droppableProps}
                                              className="flex w-full min-w-0 max-w-full flex-col gap-1 overflow-hidden"
                                              aria-label="Dashboard layers in order"
                                            >
                                              {layers.map((item, i) => {
                                              if (item.kind === "cardGrid") {
                                                const block = rows.find(
                                                  (r) => r.id === item.rowId && r.type === "cardGrid",
                                                );
                                                if (!block) {
                                                  return (
                                                    <Draggable
                                                      key={`cardgrid-missing-${item.rowId}`}
                                                      draggableId={`cardgrid-${item.rowId}`}
                                                      index={i}
                                                    >
                                                      {(dragProvided, snapshot) => (
                                                        <li
                                                          ref={dragProvided.innerRef}
                                                          {...dragProvided.draggableProps}
                                                          className={cn(
                                                            "rounded border border-border/50 px-1.5 py-1 text-[10px] text-muted-foreground",
                                                            snapshot.isDragging &&
                                                              "border-primary ring-1 ring-primary/20",
                                                          )}
                                                          style={dragProvided.draggableProps.style}
                                                        >
                                                          Cards (missing)
                                                        </li>
                                                      )}
                                                    </Draggable>
                                                  );
                                                }
                                                const draggableId = `cardgrid-${block.id}`;
                                                const rowLabel = stripProjectPrefixFromPickerLabel(
                                                  block.h2?.trim() || "Cards",
                                                  layersComposerProjectName,
                                                ) || "Cards";
                                                return (
                                                  <Draggable
                                                    key={draggableId}
                                                    draggableId={draggableId}
                                                    index={i}
                                                  >
                                                    {(dragProvided, snapshot) => (
                                                      <li
                                                        ref={dragProvided.innerRef}
                                                        {...dragProvided.draggableProps}
                                                        className={cn(
                                                          DASH_PANEL_LAYER_ITEM,
                                                          snapshot.isDragging &&
                                                            "border-primary shadow-md ring-1 ring-primary/20",
                                                        )}
                                                        style={dragProvided.draggableProps.style}
                                                      >
                                                        <div className="flex items-center justify-between gap-1">
                                                          <div className="flex min-w-0 flex-1 items-center gap-0.5">
                                                            <button
                                                              type="button"
                                                              className={DASH_PANEL_DRAG_HANDLE}
                                                              aria-label={`Drag to reorder ${rowLabel}`}
                                                              {...dragProvided.dragHandleProps}
                                                            >
                                                              <GripVertical
                                                                className="h-3 w-3"
                                                                aria-hidden
                                                              />
                                                            </button>
                                                            <span
                                                              className="min-w-0 flex-1 truncate font-medium leading-tight"
                                                              title={rowLabel}
                                                            >
                                                              {rowLabel}
                                                            </span>
                                                          </div>
                                                          <TooltipProvider delayDuration={200}>
                                                            <Tooltip>
                                                              <TooltipTrigger asChild>
                                                                <span className="inline-flex shrink-0">
                                                                  <DestructiveIconButton
                                                                    ariaLabel="delete"
                                                                    title="delete"
                                                                    onClick={() => {
                                                                      setChartDashboardDraft?.((prev) => {
                                                                        if (!prev) return prev;
                                                                        return removeDashboardLayoutRowFromDraft(
                                                                          prev,
                                                                          block.id,
                                                                        );
                                                                      });
                                                                      setCardGridComposerDock?.((dock) =>
                                                                        dock?.rowId === block.id ? null : dock,
                                                                      );
                                                                      setPageFormatDockTarget?.((t) =>
                                                                        t &&
                                                                        typeof t === "object" &&
                                                                        t.rowId === block.id
                                                                          ? null
                                                                          : t,
                                                                      );
                                                                    }}
                                                                  />
                                                                </span>
                                                              </TooltipTrigger>
                                                              <TooltipContent
                                                                side="bottom"
                                                                sideOffset={6}
                                                                className="z-[100] text-xs"
                                                              >
                                                                delete
                                                              </TooltipContent>
                                                            </Tooltip>
                                                          </TooltipProvider>
                                                        </div>
                                                      </li>
                                                    )}
                                                  </Draggable>
                                                );
                                              }

                                              if (item.kind === "text") {
                                                const block = rows.find(
                                                  (r) => r.id === item.rowId && r.type === "text",
                                                );
                                                if (!block) {
                                                  return (
                                                    <Draggable
                                                      key={`text-missing-${item.rowId}`}
                                                      draggableId={`text-${item.rowId}`}
                                                      index={i}
                                                    >
                                                      {(dragProvided, snapshot) => (
                                                        <li
                                                          ref={dragProvided.innerRef}
                                                          {...dragProvided.draggableProps}
                                                          className={cn(
                                                            "rounded border border-border/50 px-1.5 py-1 text-[10px] text-muted-foreground",
                                                            snapshot.isDragging &&
                                                              "border-primary ring-1 ring-primary/20",
                                                          )}
                                                          style={dragProvided.draggableProps.style}
                                                        >
                                                          Text block (missing)
                                                        </li>
                                                      )}
                                                    </Draggable>
                                                  );
                                                }
                                                const draggableId = `text-${block.id}`;
                                                const rowLabel =
                                                  block.textVariant === "heading"
                                                    ? "Heading"
                                                    : "Paragraph";
                                                return (
                                                  <Draggable
                                                    key={draggableId}
                                                    draggableId={draggableId}
                                                    index={i}
                                                  >
                                                    {(dragProvided, snapshot) => (
                                                      <li
                                                        ref={dragProvided.innerRef}
                                                        {...dragProvided.draggableProps}
                                                        className={cn(
                                                          DASH_PANEL_LAYER_ITEM,
                                                          snapshot.isDragging &&
                                                            "border-primary shadow-md ring-1 ring-primary/20",
                                                        )}
                                                        style={dragProvided.draggableProps.style}
                                                      >
                                                        <div className="flex items-center justify-between gap-1">
                                                          <div className="flex min-w-0 flex-1 items-center gap-0.5">
                                                            <button
                                                              type="button"
                                                              className={DASH_PANEL_DRAG_HANDLE}
                                                              aria-label={`Drag to reorder ${rowLabel}`}
                                                              {...dragProvided.dragHandleProps}
                                                            >
                                                              <GripVertical
                                                                className="h-3 w-3"
                                                                aria-hidden
                                                              />
                                                            </button>
                                                            <span
                                                              className="min-w-0 flex-1 truncate font-medium leading-tight"
                                                              title={rowLabel}
                                                            >
                                                              {rowLabel}
                                                            </span>
                                                          </div>
                                                          <TooltipProvider delayDuration={200}>
                                                            <Tooltip>
                                                              <TooltipTrigger asChild>
                                                                <span className="inline-flex shrink-0">
                                                                  <DestructiveIconButton
                                                                    ariaLabel="delete"
                                                                    title="delete"
                                                                    onClick={() => {
                                                                      setChartDashboardDraft?.((prev) => {
                                                                        if (!prev) return prev;
                                                                        return removeDashboardLayoutRowFromDraft(
                                                                          prev,
                                                                          block.id,
                                                                        );
                                                                      });
                                                                      setSelectedDashboardCard?.((sel) =>
                                                                        sel?.rowId === block.id ? null : sel,
                                                                      );
                                                                      setChartComposerDock?.((dock) =>
                                                                        dock?.rowId === block.id ? null : dock,
                                                                      );
                                                                      setChartPickerEmphasis?.((em) =>
                                                                        em?.rowId === block.id ? null : em,
                                                                      );
                                                                      setPageFormatDockTarget?.((t) =>
                                                                        t &&
                                                                        typeof t === "object" &&
                                                                        t.rowId === block.id
                                                                          ? null
                                                                          : t,
                                                                      );
                                                                    }}
                                                                  />
                                                                </span>
                                                              </TooltipTrigger>
                                                              <TooltipContent
                                                                side="bottom"
                                                                sideOffset={6}
                                                                className="z-[100] text-xs"
                                                              >
                                                                delete
                                                              </TooltipContent>
                                                            </Tooltip>
                                                          </TooltipProvider>
                                                        </div>
                                                      </li>
                                                    )}
                                                  </Draggable>
                                                );
                                              }

                                              const col = (() => {
                                                const r = rows.find(
                                                  (x) => x.id === item.rowId && x.type === "cards",
                                                );
                                                return r?.columns?.find((c) => c.id === item.colId) ?? null;
                                              })();
                                              if (!col) {
                                                return (
                                                  <Draggable
                                                    key={`slot-missing-${item.rowId}-${item.colId}`}
                                                    draggableId={`slot-${item.rowId}-${item.colId}`}
                                                    index={i}
                                                  >
                                                    {(dragProvided, snapshot) => (
                                                      <li
                                                        ref={dragProvided.innerRef}
                                                        {...dragProvided.draggableProps}
                                                        className={cn(
                                                          "rounded border border-border/50 px-1.5 py-1 text-[10px] text-muted-foreground",
                                                          snapshot.isDragging &&
                                                            "border-primary ring-1 ring-primary/20",
                                                        )}
                                                        style={dragProvided.draggableProps.style}
                                                      >
                                                        Chart (missing)
                                                      </li>
                                                    )}
                                                  </Draggable>
                                                );
                                              }
                                              const draggableId = `slot-${item.rowId}-${item.colId}`;
                                              const chartIdStr = col.chart_id ? String(col.chart_id) : "";
                                              const pickedName = dashboardChartPickerOptions.find(
                                                (c) => c.id === chartIdStr,
                                              )?.name;
                                              const rowLabel = stripProjectPrefixFromPickerLabel(
                                                pickedName?.trim() || col.h2?.trim() || "Chart",
                                                layersComposerProjectName,
                                              ) || "Chart";
                                              const shortPickedName = pickedName
                                                ? stripProjectPrefixFromPickerLabel(
                                                    pickedName,
                                                    layersComposerProjectName,
                                                  )
                                                : "";
                                              const emphasizePicker =
                                                chartPickerEmphasis?.rowId === item.rowId &&
                                                chartPickerEmphasis?.colId === col.id;
                                              return (
                                                <Draggable
                                                  key={draggableId}
                                                  draggableId={draggableId}
                                                  index={i}
                                                >
                                                  {(dragProvided, snapshot) => (
                                                    <li
                                                      ref={dragProvided.innerRef}
                                                      {...dragProvided.draggableProps}
                                                      className={cn(
                                                        DASH_PANEL_LAYER_ITEM,
                                                        snapshot.isDragging &&
                                                          "border-primary shadow-md ring-1 ring-primary/20",
                                                      )}
                                                      style={dragProvided.draggableProps.style}
                                                    >
                                                      <div className="flex items-center justify-between gap-1">
                                                        <div className="flex min-w-0 flex-1 items-center gap-0.5">
                                                          <button
                                                            type="button"
                                                            className={DASH_PANEL_DRAG_HANDLE}
                                                            aria-label={`Drag to reorder ${rowLabel}`}
                                                            {...dragProvided.dragHandleProps}
                                                          >
                                                            <GripVertical
                                                              className="h-3 w-3"
                                                              aria-hidden
                                                            />
                                                          </button>
                                                          <span
                                                            className="min-w-0 flex-1 truncate font-medium leading-tight"
                                                            title={pickedName?.trim() || rowLabel}
                                                          >
                                                            {rowLabel}
                                                          </span>
                                                        </div>
                                                        <TooltipProvider delayDuration={200}>
                                                          <Tooltip>
                                                            <TooltipTrigger asChild>
                                                              <span className="inline-flex shrink-0">
                                                                <DestructiveIconButton
                                                                  ariaLabel="delete"
                                                                  title="delete"
                                                                  onClick={() => {
                                                                    setChartDashboardDraft?.((prev) => {
                                                                      if (!prev) return prev;
                                                                      return removeDashboardChartSlotFromDraft(
                                                                        prev,
                                                                        item.rowId,
                                                                        item.colId,
                                                                      );
                                                                    });
                                                                    setSelectedDashboardCard?.((sel) =>
                                                                      sel?.rowId === item.rowId &&
                                                                      sel?.colId === item.colId
                                                                        ? null
                                                                        : sel,
                                                                    );
                                                                    setChartComposerDock?.((dock) =>
                                                                      dock?.rowId === item.rowId &&
                                                                      dock?.colId === item.colId
                                                                        ? null
                                                                        : dock,
                                                                    );
                                                                    setChartPickerEmphasis?.((em) =>
                                                                      em?.rowId === item.rowId &&
                                                                      em?.colId === item.colId
                                                                        ? null
                                                                        : em,
                                                                    );
                                                                  }}
                                                                />
                                                              </span>
                                                            </TooltipTrigger>
                                                            <TooltipContent
                                                              side="bottom"
                                                              sideOffset={6}
                                                              className="z-[100] text-xs"
                                                            >
                                                              delete
                                                            </TooltipContent>
                                                          </Tooltip>
                                                        </TooltipProvider>
                                                      </div>
                                                      <div className="w-full min-w-0 max-w-full overflow-hidden">
                                                        <Select
                                                          value={
                                                            col.chart_id ? String(col.chart_id) : "__none__"
                                                          }
                                                          onValueChange={(v) => {
                                                            patchChartDashboardColumn(
                                                              setChartDashboardDraft,
                                                              item.rowId,
                                                              col.id,
                                                              {
                                                                chart_id: v === "__none__" ? null : v,
                                                              },
                                                            );
                                                            if (v !== "__none__")
                                                              setChartPickerEmphasis?.(null);
                                                          }}
                                                        >
                                                          <SelectTrigger
                                                            className={cn(
                                                              DASH_PANEL_SELECT,
                                                              emphasizePicker &&
                                                                "border-green-500 ring-2 ring-green-500 ring-offset-1 ring-offset-background dark:border-green-400 dark:ring-green-400",
                                                            )}
                                                          >
                                                            <SelectValue placeholder="Select chart">
                                                              {shortPickedName || undefined}
                                                            </SelectValue>
                                                          </SelectTrigger>
                                                          <SelectContent className="z-[200]">
                                                            <SelectItem value="__none__">No chart</SelectItem>
                                                            {dashboardChartPickerOptions.map((c) => (
                                                              <SelectItem key={c.id} value={c.id}>
                                                                {c.name}
                                                              </SelectItem>
                                                            ))}
                                                          </SelectContent>
                                                        </Select>
                                                      </div>
                                                    </li>
                                                  )}
                                                </Draggable>
                                              );
                                            })}
                                            {dropProvided.placeholder}
                                          </ul>
                                        )}
                                      </Droppable>
                                    </DragDropContext>
                                  );
                                })()}
                                </CollapsibleContent>
                              </Collapsible>
                            </div>
                          ) : (
                            <p>Load or create a dashboard to edit settings in this tab.</p>
                          )}
                        </div>
                      </TabsContent>

                      <TabsContent value="export" className="m-0 h-full min-w-0 w-full max-w-full">
                        <div className="h-full min-w-0 w-full max-w-full overflow-auto">
                          {effectiveDashboardMode ? <DashboardExportPanel /> : <ExportPanel />}
                        </div>
                      </TabsContent>
                    </div>
                  </Tabs>
                </div>
              </div>
            </aside>
          </>
        )}
      </div>
      ) : null}
      {isDemo && showPanelReopenTab ? (
        <OpenApiPanelTab
          contained
          instantOpen={connectHomeMode}
          onOpen={handleOpenApiPanelFromTab}
        />
      ) : null}
    </div>
  );
  return (
    <ChartBuilderProvider
      key={activeChartSheetId || "chart-1"}
      demo={isDemo}
      initialBuilderSnapshot={chartSnapshotSeed}
      onSnapshotGetterReady={(fn) => {
        snapshotGetterRef.current = fn;
      }}
    >
      {layout}
    </ChartBuilderProvider>
  );
}
