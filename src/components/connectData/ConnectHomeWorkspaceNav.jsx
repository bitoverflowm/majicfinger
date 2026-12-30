"use client";
import { useProjectSavedContent } from "@/components/projects/workspaceProjectContext";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Cable, LayoutDashboard, Share2, Table2 } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AmberCancelButton } from "@/components/primitives/destructive-icon-button";
import { useMyStateV2 } from "@/context/stateContextV2";
import {
  connectHomeAnySheetHasData,
  isConnectUserDataPullActive,
} from "@/lib/connectHomePullDestination";
import { KALSHI_GUIDED_TARGETS } from "@/lib/guidedWorkflows/targets";
import { GUIDED_TARGET_ATTR } from "@/lib/guidedWorkflows/types";
import { resolvePaletteSeedForNewChart } from "@/lib/chartPaletteSnapshot";
import { CONNECT_HOME_CENTER_VIEW, normalizeConnectHomeCenterView } from "@/lib/connectHomeFlow";
import { connectHomeAddBlankSheet } from "@/lib/connectHomeAddBlankSheet";
import { isConnectIntegrationWorkspace } from "@/lib/connectHomeWorkspace";
import { chartSheetIsShareable } from "@/lib/inferDefaultBuilderSnapshot";
import { projectHasLiveFeedSource } from "@/lib/liveFeeds/projectLiveFeedSource";
import { cn } from "@/lib/utils";

const WORKSPACE_ACTION_TOOLTIPS = {
  sheet: "Add new Sheet",
  integration: "Add new Integration",
  chart: "Add new Chart",
  dashboard: "Add new Dashboard",
  export: "Export your work",
};

const chipBase =
  "relative max-w-[11rem] shrink-0 cursor-pointer truncate rounded px-[0.3rem] py-[0.2rem] font-mono font-semibold transition-colors";
const chipIdleSheet =
  "bg-amber-100/70 text-amber-950 hover:bg-amber-200/90 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-900/60";
const chipActiveSheet = "bg-amber-300/80 text-amber-950 dark:bg-amber-800/70 dark:text-amber-50";
const chipIdleChart =
  "bg-violet-100/70 text-violet-950 hover:bg-violet-200/90 dark:bg-violet-950/40 dark:text-violet-100 dark:hover:bg-violet-900/60";
const chipActiveChart = "bg-violet-300/80 text-violet-950 dark:bg-violet-800/70 dark:text-violet-50";
const chipIdleDashboard =
  "bg-emerald-100/70 text-emerald-950 hover:bg-emerald-200/90 dark:bg-emerald-950/40 dark:text-emerald-100 dark:hover:bg-emerald-900/60";
const chipActiveDashboard =
  "bg-emerald-300/80 text-emerald-950 dark:bg-emerald-800/70 dark:text-emerald-50";

function LiveFeedPulseDot({ className, paused = false }) {
  return (
    <span
      className={cn("relative inline-flex h-2 w-2 shrink-0", className)}
      title={paused ? "Live feed paused" : "Live feed"}
      aria-label={paused ? "Live feed paused" : "Live feed"}
    >
      <span
        className={cn(
          "absolute inline-flex h-full w-full rounded-full opacity-75",
          paused ? "bg-amber-400 animate-pulse" : "animate-ping bg-emerald-400",
        )}
      />
      <span
        className={cn(
          "relative inline-flex h-2 w-2 rounded-full",
          paused ? "bg-amber-500" : "bg-emerald-500",
        )}
      />
    </span>
  );
}

const actionIconIdle =
  "text-slate-500 hover:bg-white hover:text-slate-950 hover:shadow-sm dark:text-slate-400 dark:hover:bg-slate-950 dark:hover:text-slate-50";
const actionIconActive =
  "bg-white text-slate-950 shadow-sm dark:bg-slate-950 dark:text-slate-50";

/** Matches tab chip row height: text-xs/sm + py-[0.2rem]. */
function workspaceNavControlRowClass(compact) {
  return cn("flex min-w-0 items-center", compact ? "h-[22px]" : "h-[26px]");
}

function workspaceNavLabelClass(compact) {
  return cn(
    "font-mono font-medium leading-none text-muted-foreground",
    compact ? "text-[9px] tracking-wide" : "text-[10px] tracking-wide",
  );
}

function actionIconButtonClass(compact) {
  return cn(
    "inline-flex shrink-0 cursor-pointer items-center justify-center rounded transition-colors",
    compact ? "h-5 w-5" : "h-6 w-6",
  );
}

function actionIconGlyphClass(compact) {
  return cn("shrink-0", compact ? "h-3 w-3" : "h-3 w-3");
}

function WorkspaceActionIconButton({
  icon: Icon,
  label,
  tooltip,
  active,
  onClick,
  guidedTargetAttr,
  compact = false,
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={cn(
            actionIconButtonClass(compact),
            active ? actionIconActive : actionIconIdle,
          )}
          onClick={onClick}
          {...(guidedTargetAttr ? { [GUIDED_TARGET_ATTR]: guidedTargetAttr } : {})}
        >
          <Icon className={actionIconGlyphClass(compact)} aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-[14rem] text-xs">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

const CHIP_GAP_PX = 4;
const OVERFLOW_BTN_WIDTH_PX = 56;
/** Soft max chips in the strip — remaining go in "+N". Width may show fewer. */
const MAX_VISIBLE_WORKSPACE_TABS = 2;

function estimateChipWidth(label, compact, hasLiveDot = false) {
  const charW = compact ? 6.1 : 6.8;
  const liveExtra = hasLiveDot ? 14 : 0;
  return Math.min(176, Math.ceil(String(label || "").length * charW) + 12 + liveExtra);
}

/**
 * Fit as many tabs as the strip width allows (cap {@link MAX_VISIBLE_WORKSPACE_TABS}).
 * Always keeps the active tab when possible; rest go in the overflow menu.
 * @param {Array<{ label: string; isActive: boolean }>} items
 * @param {number} availableWidth  Width for chips only (overflow btn already reserved)
 * @param {boolean} compact
 */
function splitVisibleWorkspaceTabs(items, availableWidth, compact) {
  if (!items.length) return { visible: [], overflow: [] };

  const widths = items.map((it) => estimateChipWidth(it.label, compact, !!it.hasLiveFeed));
  const activeIdx = items.findIndex((t) => t.isActive);

  // Try showing everything without an overflow chip.
  if (items.length <= MAX_VISIBLE_WORKSPACE_TABS) {
    let used = 0;
    let fits = true;
    for (let i = 0; i < items.length; i++) {
      used += widths[i] + (i > 0 ? CHIP_GAP_PX : 0);
      if (used > availableWidth) {
        fits = false;
        break;
      }
    }
    if (fits) return { visible: items, overflow: [] };
  }

  // Need overflow: pack up to MAX chips into availableWidth.
  const maxSlots = Math.min(MAX_VISIBLE_WORKSPACE_TABS, items.length);
  /** @type {number[]} */
  const chosen = [];

  const tryAdd = (idx) => {
    if (idx < 0 || idx >= items.length || chosen.includes(idx)) return false;
    const nextUsed =
      chosen.reduce((sum, i, n) => sum + widths[i] + (n > 0 ? CHIP_GAP_PX : 0), 0) +
      (chosen.length > 0 ? CHIP_GAP_PX : 0) +
      widths[idx];
    if (nextUsed > availableWidth && chosen.length > 0) return false;
    chosen.push(idx);
    return true;
  };

  // Prefer active first so it never disappears into the menu alone.
  if (activeIdx >= 0) tryAdd(activeIdx);

  for (let i = 0; i < items.length && chosen.length < maxSlots; i++) {
    tryAdd(i);
  }

  // If even the active tab is wider than the strip, still show it (truncated via CSS).
  if (!chosen.length && items.length) {
    chosen.push(activeIdx >= 0 ? activeIdx : 0);
  }

  chosen.sort((a, b) => a - b);
  const visibleIndices = new Set(chosen);
  const visible = chosen.map((i) => items[i]);
  const overflow = items.filter((_, i) => !visibleIndices.has(i));
  return { visible, overflow };
}

function chipStylesForKind(kind) {
  if (kind === "chart") return { idle: chipIdleChart, active: chipActiveChart };
  if (kind === "dashboard") return { idle: chipIdleDashboard, active: chipActiveDashboard };
  return { idle: chipIdleSheet, active: chipActiveSheet };
}

function WorkspaceTabChip({ item, textSize, onSelect, livePaused = false }) {
  const { idle, active } = chipStylesForKind(item.kind);
  const liveTitle = item.hasLiveFeed
    ? livePaused
      ? `${item.label} · live feed paused`
      : `${item.label} · live feed`
    : item.label;
  return (
    <button
      type="button"
      title={liveTitle}
      className={cn(
        chipBase,
        textSize,
        "inline-flex max-w-[11rem] items-center gap-1 truncate",
        item.isActive ? active : idle,
      )}
      onClick={onSelect}
    >
      <span className="min-w-0 truncate">{item.label}</span>
      {item.hasLiveFeed ? <LiveFeedPulseDot paused={livePaused} /> : null}
    </button>
  );
}

/** Overflow menu row — truncated label with full-text hover tooltip. */
function OverflowWorkspaceMenuItem({ item, livePaused = false }) {
  const label = String(item?.label || "");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <DropdownMenuItem
          className={cn(
            "flex w-full items-center justify-between gap-2",
            item.isActive && "bg-accent",
          )}
          onClick={item.onSelect}
        >
          <span className="min-w-0 flex-1 truncate font-mono text-sm">{label}</span>
          {item.hasLiveFeed ? (
            <LiveFeedPulseDot className="ml-2" paused={livePaused} />
          ) : null}
        </DropdownMenuItem>
      </TooltipTrigger>
      <TooltipContent
        side="right"
        sideOffset={8}
        className="z-[60] max-w-[min(24rem,80vw)] text-pretty text-xs"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function WorkspaceTabStrip({ items, compact, textSize, gapClass, livePaused = false }) {
  const stripRef = useRef(null);
  const [{ visible, overflow }, setSplit] = useState(() =>
    splitVisibleWorkspaceTabs(items, Number.POSITIVE_INFINITY, compact),
  );

  useLayoutEffect(() => {
    const el = stripRef.current;
    if (!el) return;

    const measure = () => {
      const width = el.clientWidth;
      // Always reserve room for "+N" when there could be overflow, so it never
      // gets clipped by the right-side Integration / Chart / Dashboard actions.
      const needsOverflowSlot = items.length > 1;
      const reserve = needsOverflowSlot ? OVERFLOW_BTN_WIDTH_PX + CHIP_GAP_PX : 0;
      const available = Math.max(0, width - reserve);
      setSplit(splitVisibleWorkspaceTabs(items, available, compact));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items, compact]);

  const overflowCount = overflow.length;
  const totalCount = items.length;
  // If measurement said all fit but we still have many items, force menu when > max.
  const showOverflow = overflowCount > 0;

  const sheetItems = items.filter((t) => t.kind === "sheet");
  const chartItems = items.filter((t) => t.kind === "chart");
  const dashboardItems = items.filter((t) => t.kind === "dashboard");

  return (
    <div
      ref={stripRef}
      className={cn("flex min-w-0 flex-1 items-center justify-start", gapClass)}
      aria-label="Open sheets, charts and dashboards"
    >
      {/* Pack chips + overflow flush-left; stripRef still spans full width for measure. */}
      <div className={cn("flex min-w-0 max-w-full items-center", gapClass)}>
        <div className={cn("flex min-w-0 items-center overflow-hidden", gapClass)}>
          {visible.map((item) => (
            <WorkspaceTabChip
              key={item.key}
              item={item}
              textSize={textSize}
              onSelect={item.onSelect}
              livePaused={livePaused}
            />
          ))}
        </div>
        {showOverflow ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(chipBase, textSize, chipIdleSheet, "max-w-none shrink-0")}
                title={`${overflowCount} more · ${totalCount} sheets, charts and dashboards total`}
              >
                + {overflowCount}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="max-h-[min(20rem,70dvh)] w-[min(20rem,90vw)] overflow-y-auto font-mono text-xs"
            >
              <TooltipProvider delayDuration={200}>
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Sheets, charts & dashboards ({totalCount})
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {sheetItems.length > 0 ? (
                  <>
                    <DropdownMenuLabel className="py-1 text-[10px] text-muted-foreground">
                      Sheets
                    </DropdownMenuLabel>
                    {sheetItems.map((item) => (
                      <OverflowWorkspaceMenuItem
                        key={item.key}
                        item={item}
                        livePaused={livePaused}
                      />
                    ))}
                  </>
                ) : null}
                {chartItems.length > 0 ? (
                  <>
                    {sheetItems.length > 0 ? <DropdownMenuSeparator /> : null}
                    <DropdownMenuLabel className="py-1 text-[10px] text-muted-foreground">
                      Charts
                    </DropdownMenuLabel>
                    {chartItems.map((item) => (
                      <OverflowWorkspaceMenuItem
                        key={item.key}
                        item={item}
                        livePaused={livePaused}
                      />
                    ))}
                  </>
                ) : null}
                {dashboardItems.length > 0 ? (
                  <>
                    {sheetItems.length > 0 || chartItems.length > 0 ? (
                      <DropdownMenuSeparator />
                    ) : null}
                    <DropdownMenuLabel className="py-1 text-[10px] text-muted-foreground">
                      Dashboards
                    </DropdownMenuLabel>
                    {dashboardItems.map((item) => (
                      <OverflowWorkspaceMenuItem
                        key={item.key}
                        item={item}
                        livePaused={livePaused}
                      />
                    ))}
                  </>
                ) : null}
              </TooltipProvider>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Connect home — sheet/chart tabs on the left; sheet/integration/chart/dashboard + export on the right.
 *
 * @param {object} props
 * @param {() => void} [props.onAddSheet] Optional override for “Add sheet”. Default: {@link connectHomeAddBlankSheet}.
 */
export function ConnectHomeWorkspaceNav({
  className,
  compact = false,
  onPanelManualOpen,
  onAddSheet,
}) {
  const ctx = useMyStateV2();
  const dataSheets = ctx?.dataSheets || {};
  const chartSheets = ctx?.chartSheets || {};
  const activeSheetId = ctx?.activeSheetId;
  const activeChartSheetId = ctx?.activeChartSheetId;
  const activeChartDashboardId = ctx?.activeChartDashboardId;
  const chartDashboardDraft = ctx?.chartDashboardDraft;
  const savedChartDashboards = ctx?.savedChartDashboards;
  useProjectSavedContent(["chartDashboards"]);
  const loadedDataId = ctx?.loadedDataId;
  const setActiveChartDashboardId = ctx?.setActiveChartDashboardId;
  const setChartDashboardDraft = ctx?.setChartDashboardDraft;
  const rightPanelTab = ctx?.rightPanelTab ?? "";
  const rightPanelOpen = !!ctx?.rightPanelOpen;
  const connectHomeCenterView = normalizeConnectHomeCenterView(ctx?.connectHomeCenterView);
  const setConnectHomeCenterView = ctx?.setConnectHomeCenterView;
  const setActiveSheetId = ctx?.setActiveSheetId;
  const setActiveChartSheetId = ctx?.setActiveChartSheetId;
  const setChartSheets = ctx?.setChartSheets;
  const setLoadedChartBuilderSnapshot = ctx?.setLoadedChartBuilderSnapshot;
  const setLoadedChartMeta = ctx?.setLoadedChartMeta;
  const setRightPanelTab = ctx?.setRightPanelTab;
  const setRightPanelOpen = ctx?.setRightPanelOpen;
  const addNewChartAndActivate = ctx?.addNewChartAndActivate;
  const addNewSheetAndActivate = ctx?.addNewSheetAndActivate;
  const setConnectHomeAnalyzeActive = ctx?.setConnectHomeAnalyzeActive;
  const setDataConnected = ctx?.setDataConnected;
  const dataConnected = !!ctx?.dataConnected;
  const chartSnapshotFlusher = ctx?.chartSnapshotFlusher;
  const connectWorkspace = ctx?.connectWorkspace;
  const connectDataLakePullState = ctx?.connectDataLakePullState ?? {};
  const cancelConnectDataFeedPull = ctx?.cancelConnectDataFeedPull;
  const polymarketLiveRealtimeSession =
    ctx?.providerValue?.polymarketLiveRealtimeSession || null;
  const polymarketLiveDashboardActive =
    !!ctx?.providerValue?.polymarketLiveDashboardActive;
  const setPolymarketLiveDashboardActive =
    ctx?.providerValue?.setPolymarketLiveDashboardActive;
  const guidedWorkflowPull = !!ctx?.guidedWorkflowPull;
  const connectedData = ctx?.connectedData ?? [];
  const pullProgress = Number(connectDataLakePullState.progress) || 0;
  const hasAnySheetRows = connectHomeAnySheetHasData(dataSheets, connectedData);
  const guidedExportTargetReady =
    guidedWorkflowPull &&
    hasAnySheetRows &&
    !connectDataLakePullState.error &&
    (!connectDataLakePullState.loading || pullProgress >= 100);

  const connectHomeAnalyzeActive = !!ctx?.connectHomeAnalyzeActive;
  const sheetPullViewActive =
    connectHomeCenterView !== CONNECT_HOME_CENTER_VIEW.CHARTS &&
    connectHomeCenterView !== CONNECT_HOME_CENTER_VIEW.DASHBOARD;
  const showCancelDataPull =
    sheetPullViewActive &&
    isConnectIntegrationWorkspace(connectWorkspace) &&
    isConnectUserDataPullActive(connectDataLakePullState, {
      analyzeActive: connectHomeAnalyzeActive,
    });

  const dataSheetIds = useMemo(() => Object.keys(dataSheets || {}), [dataSheets]);
  const chartSheetIds = useMemo(
    () =>
      Object.keys(chartSheets || {}).filter((id) => chartSheetIsShareable(chartSheets[id])),
    [chartSheets],
  );

  const tableViewActive = connectHomeCenterView === CONNECT_HOME_CENTER_VIEW.SHEET;
  const chartViewActive = connectHomeCenterView === CONNECT_HOME_CENTER_VIEW.CHARTS;
  const dashboardViewActive = connectHomeCenterView === CONNECT_HOME_CENTER_VIEW.DASHBOARD;
  const exportActive = rightPanelTab === "export";
  const integrationsPanelActive = rightPanelTab === "integrations" && rightPanelOpen;

  const persistActiveChartSnapshot = useCallback(() => {
    if (typeof chartSnapshotFlusher === "function") {
      chartSnapshotFlusher();
    }
  }, [chartSnapshotFlusher]);

  const activateChartSheet = useCallback(
    (nextId) => {
      if (!nextId || nextId === activeChartSheetId) return;
      persistActiveChartSnapshot();
      const next = chartSheets?.[nextId];
      setActiveChartSheetId?.(nextId);
      setLoadedChartBuilderSnapshot?.(next?.snapshot ?? null);
      setLoadedChartMeta?.(next?.chartMeta ?? null);
    },
    [
      activeChartSheetId,
      chartSheets,
      persistActiveChartSnapshot,
      setActiveChartSheetId,
      setLoadedChartBuilderSnapshot,
      setLoadedChartMeta,
    ],
  );

  const selectSheet = useCallback(
    (id) => {
      setActiveSheetId?.(id);
      setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.SHEET);
      setRightPanelTab?.((prev) =>
        prev === "charts" || prev === "dashboard" ? "integrations" : prev,
      );
    },
    [setActiveSheetId, setConnectHomeCenterView, setRightPanelTab],
  );

  const openChartPanel = useCallback(() => {
    onPanelManualOpen?.("charts");
    setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.CHARTS);
    setRightPanelTab?.("charts");
    setRightPanelOpen?.(true);
  }, [onPanelManualOpen, setConnectHomeCenterView, setRightPanelOpen, setRightPanelTab]);

  const selectChart = useCallback(
    (id) => {
      activateChartSheet(id);
      openChartPanel();
    },
    [activateChartSheet, openChartPanel],
  );

  const openIntegrationsPanel = useCallback(() => {
    onPanelManualOpen?.("integrations");
    setRightPanelTab?.("integrations");
    setRightPanelOpen?.(true);
  }, [onPanelManualOpen, setRightPanelOpen, setRightPanelTab]);

  const addChart = useCallback(async () => {
    const flushedSnapshot =
      typeof chartSnapshotFlusher === "function" ? await chartSnapshotFlusher() : null;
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
    openChartPanel();
  }, [
    activeChartSheetId,
    addNewChartAndActivate,
    chartSheets,
    chartSnapshotFlusher,
    setLoadedChartBuilderSnapshot,
    setLoadedChartMeta,
    openChartPanel,
  ]);

  const openDashboard = useCallback(() => {
    onPanelManualOpen?.("dashboard");
    setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
    setRightPanelTab?.("dashboard");
    setRightPanelOpen?.(true);
  }, [onPanelManualOpen, setConnectHomeCenterView, setRightPanelOpen, setRightPanelTab]);

  const selectDashboard = useCallback(
    (dashboardId) => {
      setPolymarketLiveDashboardActive?.(false);
      if (dashboardId) {
        if (
          !(
            activeChartDashboardId &&
            String(dashboardId) === String(activeChartDashboardId)
          )
        ) {
          setActiveChartDashboardId?.(String(dashboardId));
          setChartDashboardDraft?.(null);
        }
      }
      openDashboard();
    },
    [
      activeChartDashboardId,
      openDashboard,
      setActiveChartDashboardId,
      setChartDashboardDraft,
      setPolymarketLiveDashboardActive,
    ],
  );

  const openExport = useCallback(() => {
    onPanelManualOpen?.("export");
    setRightPanelTab?.("export");
    setRightPanelOpen?.(true);
  }, [onPanelManualOpen, setRightPanelOpen, setRightPanelTab]);

  const handleAddSheet = useCallback(() => {
    if (typeof onAddSheet === "function") {
      onAddSheet();
      return;
    }
    connectHomeAddBlankSheet({
      dataSheets,
      dataConnected,
      addNewSheetAndActivate,
      setConnectHomeCenterView,
      setConnectHomeAnalyzeActive,
      setDataConnected,
      setRightPanelTab,
      setRightPanelOpen,
    });
    onPanelManualOpen?.("sheet");
  }, [
    onAddSheet,
    dataSheets,
    dataConnected,
    addNewSheetAndActivate,
    setConnectHomeCenterView,
    setConnectHomeAnalyzeActive,
    setDataConnected,
    setRightPanelTab,
    setRightPanelOpen,
    onPanelManualOpen,
  ]);

  const handleCancelDataPull = useCallback(() => {
    cancelConnectDataFeedPull?.();
    openIntegrationsPanel();
  }, [cancelConnectDataFeedPull, openIntegrationsPanel]);

  const loadedDataMeta = ctx?.loadedDataMeta;
  const liveFeedState = ctx?.liveFeedState;
  const projectIsLiveCapable = useMemo(
    () => projectHasLiveFeedSource(loadedDataMeta, dataSheets),
    [loadedDataMeta, dataSheets],
  );
  /** Yellow dots while an editor live feed for this workspace is paused. */
  const projectLiveFeedPaused = useMemo(() => {
    const feeds = Object.values(liveFeedState?.feedsById || {});
    return feeds.some((f) => f?.isRunning && f?.isPaused);
  }, [liveFeedState?.feedsById]);

  const projectDashboardEntries = useMemo(() => {
    const projectId =
      loadedDataId != null && String(loadedDataId).trim() !== ""
        ? String(loadedDataId)
        : "";
    const list = Array.isArray(savedChartDashboards) ? savedChartDashboards : [];
    /** @type {Map<string, { id: string; label: string; hasLiveFeed: boolean }>} */
    const byId = new Map();

    if (projectId) {
      for (const dash of list) {
        if (!dash?._id) continue;
        if (String(dash.data_set_id || "") !== projectId) continue;
        byId.set(String(dash._id), {
          id: String(dash._id),
          label:
            String(dash.dashboard_name || "").trim() ||
            String(dash.page_heading || "").trim() ||
            "Untitled dashboard",
          // Published on-demand live, or this project’s workbook is live-capable.
          hasLiveFeed: !!dash.live_backed || projectIsLiveCapable,
        });
      }
    }

    const draft = chartDashboardDraft;
    if (draft) {
      const draftProjectId = String(draft.data_set_id || "").trim();
      const belongsToProject =
        !projectId || !draftProjectId || draftProjectId === projectId;
      if (belongsToProject) {
        const draftId = draft._id ? String(draft._id) : "__draft__";
        const existing = byId.get(draftId);
        byId.set(draftId, {
          id: draftId === "__draft__" ? "" : draftId,
          label:
            String(draft.dashboard_name || "").trim() ||
            String(draft.page_heading || "").trim() ||
            existing?.label ||
            "Untitled dashboard",
          hasLiveFeed: !!(
            draft.live_backed ||
            existing?.hasLiveFeed ||
            projectIsLiveCapable
          ),
        });
      }
    }

    if (polymarketLiveRealtimeSession) {
      byId.set("__polymarket_live_active__", {
        id: "__polymarket_live_active__",
        label: "Active dashboard",
        hasLiveFeed: true,
        isEphemeral: true,
      });
    }

    return Array.from(byId.values());
  }, [
    chartDashboardDraft,
    loadedDataId,
    polymarketLiveRealtimeSession,
    projectIsLiveCapable,
    savedChartDashboards,
  ]);

  const workspaceTabItems = useMemo(() => {
    const items = [];
    for (const id of dataSheetIds) {
      items.push({
        key: `sheet-${id}`,
        kind: "sheet",
        label: dataSheets[id]?.name || id,
        hasLiveFeed: projectIsLiveCapable,
        isActive: tableViewActive && id === activeSheetId,
        onSelect: () => selectSheet(id),
      });
    }
    for (const id of chartSheetIds) {
      items.push({
        key: `chart-${id}`,
        kind: "chart",
        label: chartSheets[id]?.name || id,
        hasLiveFeed: projectIsLiveCapable,
        isActive: chartViewActive && id === activeChartSheetId,
        onSelect: () => selectChart(id),
      });
    }
    for (const dash of projectDashboardEntries) {
      const keyId = dash.id || "draft";
      const isActive =
        dashboardViewActive &&
        (dash.isEphemeral
          ? polymarketLiveDashboardActive
          : dash.id
          ? String(activeChartDashboardId || "") === String(dash.id)
          : !activeChartDashboardId && !!chartDashboardDraft);
      items.push({
        key: `dashboard-${keyId}`,
        kind: "dashboard",
        label: dash.label,
        hasLiveFeed: !!dash.hasLiveFeed,
        isActive,
        onSelect: () => {
          if (dash.isEphemeral) {
            setPolymarketLiveDashboardActive?.(true);
            setConnectHomeCenterView?.(CONNECT_HOME_CENTER_VIEW.DASHBOARD);
            ctx?.setConnectHomeAnalyzeActive?.(true);
          } else if (dash.id) selectDashboard(dash.id);
          else openDashboard();
        },
      });
    }
    return items;
  }, [
    activeChartDashboardId,
    activeChartSheetId,
    activeSheetId,
    chartDashboardDraft,
    chartSheetIds,
    chartSheets,
    chartViewActive,
    dashboardViewActive,
    dataSheetIds,
    dataSheets,
    openDashboard,
    polymarketLiveDashboardActive,
    projectDashboardEntries,
    projectIsLiveCapable,
    selectChart,
    selectDashboard,
    setPolymarketLiveDashboardActive,
    selectSheet,
    tableViewActive,
  ]);

  const textSize = compact ? "text-xs" : "text-sm";
  const gapClass = compact ? "gap-0.5" : "gap-1";
  const controlRowClass = workspaceNavControlRowClass(compact);
  const labelClass = workspaceNavLabelClass(compact);

  return (
    <TooltipProvider delayDuration={200}>
      <nav
        className={cn(
          "mb-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] gap-x-2 gap-y-0.5",
          compact && "mb-1 gap-x-1.5",
          className,
        )}
        aria-label="Workspace navigation"
      >
        <span
          id="connect-workspace-tabs-label"
          className={cn(labelClass, "col-start-1 row-start-1 self-end")}
        >
          Your sheets, charts and dashboards
        </span>
        <span
          id="connect-workspace-actions-label"
          className={cn(labelClass, "col-start-2 row-start-1 justify-self-end self-end text-right")}
        >
          Add & export
        </span>

        <div
          className={cn(controlRowClass, "col-start-1 row-start-2", gapClass)}
          aria-labelledby="connect-workspace-tabs-label"
        >
          {showCancelDataPull ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex shrink-0 self-center">
                  <AmberCancelButton
                    ariaLabel="Cancel data pull"
                    title="Cancel data pull"
                    onClick={handleCancelDataPull}
                  />
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-[14rem] text-xs">
                Cancel data pull and return to integrations with your selections
              </TooltipContent>
            </Tooltip>
          ) : null}
          <WorkspaceTabStrip
            items={workspaceTabItems}
            compact={compact}
            textSize={textSize}
            gapClass={gapClass}
            livePaused={projectLiveFeedPaused}
          />
        </div>

        <div
          className={cn(
            controlRowClass,
            "col-start-2 row-start-2 justify-end justify-self-end",
          )}
          aria-labelledby="connect-workspace-actions-label"
        >
          <div
            className={cn(
              "flex h-full items-center gap-0.5 rounded bg-slate-100 p-px text-slate-500 dark:bg-slate-800 dark:text-slate-400",
              gapClass,
            )}
          >
            <WorkspaceActionIconButton
              icon={Table2}
              label="Sheet"
              tooltip={WORKSPACE_ACTION_TOOLTIPS.sheet}
              onClick={handleAddSheet}
              compact={compact}
            />
            <WorkspaceActionIconButton
              icon={Cable}
              label="Integrations"
              tooltip={WORKSPACE_ACTION_TOOLTIPS.integration}
              active={
                integrationsPanelActive && !chartViewActive && !dashboardViewActive
              }
              onClick={openIntegrationsPanel}
              compact={compact}
            />
            <WorkspaceActionIconButton
              icon={BarChart3}
              label="Charts"
              tooltip={WORKSPACE_ACTION_TOOLTIPS.chart}
              active={chartViewActive}
              onClick={addChart}
              compact={compact}
            />
            <WorkspaceActionIconButton
              icon={LayoutDashboard}
              label="Dashboard"
              tooltip={WORKSPACE_ACTION_TOOLTIPS.dashboard}
              active={dashboardViewActive}
              onClick={openDashboard}
              compact={compact}
            />
            <WorkspaceActionIconButton
              icon={Share2}
              label="Export"
              tooltip={WORKSPACE_ACTION_TOOLTIPS.export}
              active={exportActive}
              onClick={openExport}
              guidedTargetAttr={
                guidedExportTargetReady ? KALSHI_GUIDED_TARGETS.exportButton : undefined
              }
              compact={compact}
            />
          </div>
        </div>
      </nav>
    </TooltipProvider>
  );
}
