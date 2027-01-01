"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { ArrowLeft, BarChart3, Check, ChevronDown, ChevronRight, Database, GitBranch, Loader2, Play, Radio, RotateCcw, RotateCw, Save, SlidersHorizontal, Square, Table2, Type } from "lucide-react";
import { ProvenanceMapButton } from "@/components/dashboardComposer/provenanceMap";
import { RelatedMarketsPanel } from "@/components/dashboardComposer/relatedMarketsPanel";
import { PROJECTS_PATH, useWorkspaceProject } from "@/components/projects/workspaceProjectContext";
import { captureProjectThumbnail } from "@/lib/projectThumbnail";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AnimatedThemeToggler } from "@/components/ui/animated-theme-toggler";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useUser } from "@/lib/hooks";
import { useMyStateV2 } from "@/context/stateContextV2";
import { exitLandingDemoToSection } from "@/lib/landingDemoSession";
import { LandingDemoMembersOnlyPortal } from "@/components/dashboardComposer/landingDemoMembersOnly";
import { DemoSaveTip } from "@/components/dashboardComposer/demoSaveTip";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { WorkspaceStartTabs, hideLandingExploreTabChrome } from "@/components/dashboardComposer/workspaceStartTabBar";
import { useIntegrationConnect } from "@/components/dashboardComposer/integrationConnectDialog";
import { isLandingExploreSurface } from "@/lib/landingDemoExplore";
import { canvasGridMetrics } from "@/components/dashboardComposer/clipLayout";
import { pageIdForTab } from "@/lib/workspaceDashboardDocument";
import { TAB_MARGIN_SIDES, resolveTabMargins } from "@/lib/workspaceTabMargins";
import {
  pageRealtimeChromeTone,
  pageRealtimeFeeds,
  showRealtimeMenu,
  tabHasLiveMarket,
} from "@/components/dashboardComposer/realtimeMode";
import { DASHBOARD_FREE_TEXT_PLACEHOLDER } from "@/lib/dashboardFreeTextTheme";
import { cn } from "@/lib/utils";

const PILL_SHADOW =
  "shadow-[0_0_0.5px_rgba(0,0,0,0.18),0_1px_3px_rgba(0,0,0,0.1),0_5px_12px_rgba(0,0,0,0.13)]";

const CHROME_SURFACE = cn(
  "bg-white text-neutral-800 dark:bg-[#2c2c2c] dark:text-neutral-100",
  PILL_SHADOW,
  "dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_5px_12px_rgba(0,0,0,0.45)]",
);

function SidebarToggleIcon({ className }) {
  return (
    <svg viewBox="0 0 28 20" className={cn("h-3.5 w-5", className)} fill="none" aria-hidden>
      <rect x="1" y="1" width="26" height="18" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M9 1v18" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function textBlockLabel(row) {
  const body = String(row?.body || "").trim().replace(/\s+/g, " ");
  if (!body || body === DASHBOARD_FREE_TEXT_PLACEHOLDER) {
    return row?.textVariant === "heading" ? "Heading" : "Text";
  }
  return body.length > 48 ? `${body.slice(0, 48)}…` : body;
}

function blockLabel(block) {
  if (block?.type === "text") return textBlockLabel(block);
  const title = String(block?.title || "").trim();
  if (title) return title;
  if (block?.type === "chart") return "Chart";
  if (block?.type === "source") return "Data source";
  return "Data sheet";
}

function layersFromBlocks(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  const item = (block) => ({ id: block.id, name: blockLabel(block), type: block.type });
  return {
    sheets: list.filter((block) => block?.type === "sheet").map(item),
    sources: list.filter((block) => block?.type === "source").map(item),
    charts: list.filter((block) => block?.type === "chart").map(item),
    texts: list.filter((block) => block?.type === "text").map(item),
  };
}

/**
 * Sidebar lists each dashboard tab, then the sheets, charts, and text on that tab.
 */
function useDashboardTabTree() {
  const ctx = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const dataSheets = ctx?.dataSheets;
  const chartSheets = ctx?.chartSheets;
  const rows = ctx?.chartDashboardDraft?.layout?.rows;
  const startTabs = ctx?.workspaceStartTabs;
  const blocksByPage = canvas?.blocksByPage;

  return useMemo(() => {
    if (Array.isArray(startTabs) && startTabs.length && blocksByPage) {
      return startTabs.map((tab) => ({
        id: tab.id,
        name: String(tab.name || "").trim() || "Tab",
        pageId: pageIdForTab(tab.id),
        ...layersFromBlocks(blocksByPage[pageIdForTab(tab.id)]),
      }));
    }

    const sheets = Object.entries(dataSheets && typeof dataSheets === "object" ? dataSheets : {}).map(
      ([id, sheet]) => ({
        id,
        name: String(sheet?.name || "").trim() || "Sheet",
        type: "sheet",
      }),
    );
    const charts = Object.entries(chartSheets && typeof chartSheets === "object" ? chartSheets : {}).map(
      ([id, sheet]) => ({
        id,
        name: String(sheet?.name || "").trim() || "Chart",
        type: "chart",
      }),
    );
    const texts = (Array.isArray(rows) ? rows : [])
      .filter((row) => row?.type === "text" && row?.id)
      .map((row) => ({
        id: String(row.id),
        name: textBlockLabel(row),
        type: "text",
      }));

    return [
      {
        id: "tab-1",
        name: "Tab 1",
        pageId: "",
        sheets,
        sources: [],
        charts,
        texts,
      },
    ];
  }, [blocksByPage, chartSheets, dataSheets, rows, startTabs]);
}

function LayerRow({ active, icon: Icon, label, title, nested, onClick }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        "flex h-7 w-full items-center gap-1.5 rounded-md pr-2 text-left text-[12px] leading-none hover:bg-black/[0.04] dark:hover:bg-white/[0.06]",
        nested ? "pl-7" : "pl-2",
        active
          ? "bg-[#e5f4ff] text-[#0d99ff] hover:bg-[#e5f4ff] dark:bg-[#0d99ff]/20 dark:text-[#8ecaff] dark:hover:bg-[#0d99ff]/20"
          : "text-neutral-800 dark:text-neutral-100",
      )}
    >
      <Icon className="size-3.5 shrink-0 opacity-80" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

function DashboardLayerTree() {
  const ctx = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const tabs = useDashboardTabTree();
  const [openTabs, setOpenTabs] = useState({});

  const viewing = ctx?.viewing;
  const activeTabId = ctx?.activeWorkspaceStartTabId;
  const selectedId = canvas?.selectedId;

  const openTab = (tab) => {
    setOpenTabs((prev) => ({ ...prev, [tab.id]: true }));
    if (!tab.pageId) return;
    if (canvas?.requestTab) {
      canvas.requestTab(tab.id);
      return;
    }
    ctx?.setViewing?.("welcome");
    ctx?.setActiveWorkspaceStartTabId?.(tab.id);
  };

  const openBlock = (tab, blockId) => {
    openTab(tab);
    canvas?.focusBlock?.(blockId, tab.pageId);
  };

  const blockActive = (tab, id) =>
    viewing === "welcome" && tab.id === activeTabId && id === selectedId;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 py-2">
      {tabs.map((tab) => {
        const open = openTabs[tab.id] !== false;
        const count = tab.sheets.length + tab.sources.length + tab.charts.length + tab.texts.length;
        const tabActive = viewing === "welcome" && tab.id === activeTabId;
        return (
          <div key={tab.id}>
            <div
              className={cn(
                "flex h-7 w-full items-center gap-0.5 rounded-md pr-1.5",
                tabActive && "bg-[#e5f4ff] dark:bg-[#0d99ff]/20",
              )}
            >
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? `Collapse ${tab.name}` : `Expand ${tab.name}`}
                onClick={() => setOpenTabs((prev) => ({ ...prev, [tab.id]: !open }))}
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
              >
                <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
              </button>
              <button
                type="button"
                onClick={() => openTab(tab)}
                className={cn(
                  "min-w-0 flex-1 truncate text-left text-[12px] font-medium",
                  tabActive ? "text-[#0d99ff] dark:text-[#8ecaff]" : "text-neutral-800 dark:text-neutral-100",
                )}
              >
                {tab.name}
              </button>
            </div>
            {open ? (
              <div className="pb-1">
                {tab.sheets.map((sheet) => (
                  <LayerRow
                    key={`sheet-${sheet.id}`}
                    nested
                    icon={Table2}
                    label={sheet.name}
                    title="Data sheet"
                    active={blockActive(tab, sheet.id)}
                    onClick={() => openBlock(tab, sheet.id)}
                  />
                ))}
                {tab.sources.map((source) => (
                  <LayerRow
                    key={`source-${source.id}`}
                    nested
                    icon={Database}
                    label={source.name}
                    title="Data source"
                    active={blockActive(tab, source.id)}
                    onClick={() => openBlock(tab, source.id)}
                  />
                ))}
                {tab.charts.map((chart) => (
                  <LayerRow
                    key={`chart-${chart.id}`}
                    nested
                    icon={BarChart3}
                    label={chart.name}
                    title="Chart"
                    active={blockActive(tab, chart.id)}
                    onClick={() => openBlock(tab, chart.id)}
                  />
                ))}
                {tab.texts.map((text) => (
                  <LayerRow
                    key={`text-${text.id}`}
                    nested
                    icon={Type}
                    label={text.name}
                    title="Text"
                    active={blockActive(tab, text.id)}
                    onClick={() => openBlock(tab, text.id)}
                  />
                ))}
                {count === 0 ? (
                  <p className="px-7 py-1 text-[11px] text-neutral-500">Nothing in this tab yet</p>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function LiveTransportControls() {
  const ctx = useMyStateV2();
  const [selectedKey, setSelectedKey] = useState(null);

  const streamsBySheetId = ctx?.liveStreamState?.streamsBySheetId || {};
  const feedsById = ctx?.liveFeedState?.feedsById || {};
  const dataSheets = ctx?.dataSheets || {};

  const targets = useMemo(() => {
    const streamTargets = Object.keys(streamsBySheetId)
      .filter((id) => streamsBySheetId[id]?.isRunning || streamsBySheetId[id]?.config)
      .map((id) => ({
        key: `stream:${id}`,
        kind: "stream",
        id,
        label: dataSheets?.[id]?.name || id,
      }));
    const feedTargets = Object.keys(feedsById)
      .filter((id) => feedsById[id]?.isRunning || feedsById[id]?.config)
      .map((id) => ({
        key: `feed:${id}`,
        kind: "feed",
        id,
        label: feedsById[id]?.label || feedsById[id]?.name || "Live feed",
      }));
    return [...streamTargets, ...feedTargets];
  }, [dataSheets, feedsById, streamsBySheetId]);

  if (!targets.length) return null;

  const active = targets.find((target) => target.key === selectedKey) || targets[0];
  const state =
    active.kind === "stream" ? streamsBySheetId[active.id] : feedsById[active.id];
  const actions = active.kind === "stream" ? ctx?.liveStreamActions : ctx?.liveFeedActions;
  const iconButton =
    "inline-flex size-7 items-center justify-center rounded-md text-neutral-700 hover:bg-black/[0.05] disabled:opacity-40 dark:text-neutral-200 dark:hover:bg-white/10";

  return (
    <div className="flex items-center">
      {targets.length > 1 ? (
        <ChromeTip label="Choose which live feed to control">
        <select
          className="mr-0.5 max-w-[88px] truncate bg-transparent text-[11px] text-neutral-600 outline-none dark:text-neutral-300"
          value={active.key}
          aria-label="Select live feed"
          onChange={(event) => setSelectedKey(event.target.value)}
        >
          {targets.map((target) => (
            <option key={target.key} value={target.key}>
              {target.label}
            </option>
          ))}
        </select>
        </ChromeTip>
      ) : null}
      <ChromeTip label="Resume this live feed">
      <button
        type="button"
        className={iconButton}
        aria-label="Resume this live feed"
        onClick={() => actions?.resume?.(active.id)}
      >
        <Play className="size-4" />
      </button>
      </ChromeTip>
      <ChromeTip label="Stop this live feed">
      <button
        type="button"
        className={iconButton}
        aria-label="Stop this live feed"
        onClick={() => actions?.stop?.(active.id)}
      >
        <Square className="size-3.5" />
      </button>
      </ChromeTip>
      <ChromeTip label="Restart this live feed">
      <button
        type="button"
        className={iconButton}
        aria-label="Restart this live feed"
        onClick={() => actions?.restart?.(active.id)}
      >
        <RotateCw className="size-3.5" />
      </button>
      </ChromeTip>
    </div>
  );
}

const MARGIN_LABELS = { left: "Left", right: "Right", top: "Top", bottom: "Bottom" };

function MarginSlider({ side, value, max, onChange }) {
  return (
    <div className="px-2 py-1.5">
      <div className="mb-1.5 flex items-center justify-between text-[12px]">
        <span className="text-neutral-700 dark:text-neutral-200">{MARGIN_LABELS[side]}</span>
        <span className="tabular-nums text-neutral-500">{value}px</span>
      </div>
      <SliderPrimitive.Root
        min={0}
        max={max}
        step={1}
        value={[Math.min(value, max)]}
        onValueChange={([next]) => onChange(next)}
        className="relative flex h-4 w-full touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-1 w-full grow overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/15">
          <SliderPrimitive.Range className="absolute h-full bg-[#0d99ff]" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={`${MARGIN_LABELS[side]} margin`}
          className="block size-3.5 rounded-full border border-black/10 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0d99ff]/40"
        />
      </SliderPrimitive.Root>
    </div>
  );
}

/** Properties of the tab on screen. Its margins move the tab's blocks as the sliders change. */
function TabPropertiesPanel() {
  const ctx = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const viewing = ctx?.viewing;
  const onTab = viewing === "welcome" || (ctx?.landingDemo && viewing === "connectDataHome");
  const tab = onTab ? (ctx?.workspaceStartTabs || []).find((item) => item.id === ctx?.activeWorkspaceStartTabId) : null;

  if (!tab || !canvas?.setTabMargins || canvas?.readOnly) {
    return <p className="px-3.5 py-3 text-[12px] leading-relaxed text-neutral-500">Open a dashboard tab to set its properties.</p>;
  }

  const { width } = canvasGridMetrics();
  const margins = resolveTabMargins(tab, width);
  const sideMax = Math.max(240, Math.floor((width - 320) / 2));
  const max = { left: sideMax, right: sideMax, top: 240, bottom: 480 };
  const set = (side, value) => canvas.setTabMargins(tab.id, { ...margins, [side]: value });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto py-2">
      <p className="truncate px-3.5 pb-2 text-[11px] text-neutral-500">{tab.name}</p>
      <div className="flex items-center justify-between px-3.5 pb-1">
        <h3 className="text-[12px] font-medium text-neutral-800 dark:text-neutral-100">Tab margins</h3>
        <button
          type="button"
          disabled={!tab.margins}
          onClick={() => canvas.setTabMargins(tab.id, null)}
          className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-neutral-500 hover:bg-black/[0.05] hover:text-neutral-800 disabled:pointer-events-none disabled:opacity-40 dark:hover:bg-white/10 dark:hover:text-neutral-100"
        >
          <RotateCcw className="size-3" aria-hidden />
          Reset
        </button>
      </div>
      <div className="px-1.5">
        {TAB_MARGIN_SIDES.map((side) => (
          <MarginSlider key={side} side={side} value={margins[side]} max={max[side]} onChange={(value) => set(side, value)} />
        ))}
      </div>
    </div>
  );
}

/** short = always-visible chrome strip label; label = tooltip / aria (full name). */
const SIDE_PANELS = [
  { id: "realtime", short: "Realtime", label: "Realtime", icon: Radio },
  { id: "relatedMarkets", short: "Related", label: "Related markets", icon: GitBranch },
  { id: "tab", short: "Tab", label: "Tab properties", icon: SlidersHorizontal },
];

function feedToneDotClass(tone) {
  if (tone === "live") return "bg-emerald-500 motion-safe:animate-pulse";
  if (tone === "paused") return "bg-amber-500";
  if (tone === "error") return "bg-rose-500";
  return "bg-neutral-300 dark:bg-neutral-600";
}

function RightSidePanel({ panel, onPanelChange }) {
  const canvas = useWorkspaceCanvas();
  const pageId = canvas?.pageId || "";
  const feeds = useMemo(
    () => pageRealtimeFeeds(pageId, canvas?.blocksByPage?.[pageId] || [], canvas?.realtimeById || {}),
    [canvas?.blocksByPage, canvas?.realtimeById, pageId],
  );
  const liveCount = feeds.filter((feed) => feed.running).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        role="tablist"
        aria-label="Side panel"
        className="grid h-9 shrink-0 grid-cols-3 gap-0.5 border-b border-black/[0.06] px-1.5 dark:border-white/10"
      >
        {SIDE_PANELS.map(({ id, short, label, icon: Icon }) => {
          const active = panel === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={label}
              title={label}
              onClick={() => onPanelChange?.(id)}
              className={cn(
                "inline-flex h-7 min-w-0 items-center justify-center gap-1 self-center rounded-md px-1 text-[11px] font-medium transition-colors",
                active
                  ? "bg-[#e5f4ff] text-[#0d99ff] dark:bg-[#0d99ff]/20 dark:text-[#8ecaff]"
                  : "text-neutral-600 hover:bg-black/[0.04] hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-neutral-100",
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{short}</span>
              {id === "realtime" && liveCount ? (
                <span className="shrink-0 tabular-nums">{liveCount}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {panel === "tab" ? (
        <TabPropertiesPanel />
      ) : panel === "relatedMarkets" ? (
        <RelatedMarketsPanel embedded className="min-h-0 flex-1" />
      ) : (
        <RealtimeSidePanel feeds={feeds} />
      )}
    </div>
  );
}

function RealtimeSidePanel({ feeds }) {
  const canvas = useWorkspaceCanvas();
  const pageId = canvas?.pageId;
  const modeOn = !!(pageId && canvas?.realtimeModeByPage?.[pageId]);
  const list = Array.isArray(feeds) ? feeds : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-black/[0.06] px-2 py-1.5 dark:border-white/10">
        <button
          type="button"
          disabled={canvas?.readOnly || (!modeOn && !list.some((feed) => !feed.closed))}
          onClick={() => {
            if (modeOn) canvas?.stopRealtimeMode?.(pageId);
            else canvas?.startRealtimeMode?.(pageId);
          }}
          className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md bg-black/[0.04] px-2 text-[12px] font-medium text-neutral-800 hover:bg-black/[0.07] disabled:opacity-50 dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-white/[0.1]"
        >
          {modeOn ? <Square className="size-3" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
          {modeOn ? "Stop all on this tab" : "Start all on this tab"}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
        {list.length ? (
          list.map((feed) => (
            <div
              key={`${feed.pageId}-${feed.id}`}
              className="flex w-full items-center gap-1 rounded-md px-1 py-1 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
            >
              <button
                type="button"
                onClick={() => canvas?.revealBlock?.(feed.id, feed.pageId)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1 text-left"
              >
                <Table2 className="size-3.5 shrink-0 text-neutral-500" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-neutral-800 dark:text-neutral-100">{feed.title}</span>
                  <span className="block truncate text-[11px] text-neutral-500">
                    {feed.status || feed.detail}
                  </span>
                </span>
                <span className={cn("size-1.5 shrink-0 rounded-full", feedToneDotClass(feed.tone))} aria-hidden />
              </button>
              <button
                type="button"
                disabled={canvas?.readOnly || feed.closed}
                aria-label={feed.running ? `Stop ${feed.title}` : `Start ${feed.title}`}
                onClick={() => {
                  if (feed.running) canvas?.stopSheetRealtime?.(feed.id);
                  else canvas?.startSheetRealtime?.(feed.id, feed.pageId);
                }}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-neutral-600 hover:bg-black/[0.06] disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-white/[0.08]"
              >
                {feed.running ? <Square className="size-3" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
              </button>
            </div>
          ))
        ) : (
          <p className="px-2 py-1 text-[12px] leading-relaxed text-neutral-500">
            No live feeds on this tab yet. Place a market sheet, then start realtime from here.
          </p>
        )}
      </div>
    </div>
  );
}

function AccountMenu({ onLogout }) {
  const user = useUser();
  const ctx = useMyStateV2();
  const userHandle = ctx?.userHandle;
  const profilePic = ctx?.profilePic;

  return (
    <ChromeTip label="Account, billing, and logout">
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-0.5 rounded-md py-0.5 pl-0.5 pr-1 hover:bg-black/[0.05] dark:hover:bg-white/10"
          aria-label="Account menu"
        >
          <UserAvatar
            src={profilePic}
            handle={userHandle}
            name={user?.name}
            email={user?.email}
            size={24}
            className="size-6 border-0"
            fallbackClassName="border-0 bg-transparent dark:bg-transparent"
          />
          <ChevronDown className="size-3 text-neutral-500" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>My Profile</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => ctx?.setViewing?.("profilePage")}>Manage</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => ctx?.setViewing?.("manageAccount")}>Billing</DropdownMenuItem>
        <DropdownMenuItem>Support</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onLogout?.()}>Logout</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </ChromeTip>
  );
}

function SaveDashboardButton({ onLocked }) {
  const canvas = useWorkspaceCanvas();
  const [state, setState] = useState("idle");

  const onClick = async () => {
    if (onLocked) return onLocked();
    if (state === "saving") return;
    setState("saving");
    const result = await canvas?.saveNow?.();
    setState(result?.ok ? "saved" : "idle");
    if (result?.ok) window.setTimeout(() => setState((current) => (current === "saved" ? "idle" : current)), 1400);
  };

  const saved = state === "saved";
  const label = state === "saving" ? "Saving this dashboard" : saved ? "Dashboard saved" : "Save this dashboard";
  return (
    <ChromeTip label={label}>
    <button
      type="button"
      aria-label={saved ? "Saved" : "Save dashboard"}
      disabled={state === "saving"}
      onClick={() => {
        void onClick();
      }}
      className="inline-flex size-7 items-center justify-center rounded-md text-neutral-700 hover:bg-black/[0.05] disabled:opacity-60 dark:text-neutral-200 dark:hover:bg-white/10"
    >
      {saved ? <Check className="size-4" aria-hidden /> : <Save className="size-4" aria-hidden />}
    </button>
    </ChromeTip>
  );
}

const CHROME_ICON =
  "inline-flex size-7 items-center justify-center rounded-md text-neutral-700 hover:bg-black/[0.05] disabled:opacity-60 dark:text-neutral-200 dark:hover:bg-white/10";

function ChromeTip({ label, children }) {
  if (!label) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{children}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8} className="!z-[520] text-xs">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function ReplayTabButton({ onLocked }) {
  const canvas = useWorkspaceCanvas();
  const replaying = canvas?.runFeed?.status === "running" && canvas?.runFeed?.title === "Replay queries";
  const busy = canvas?.runFeed?.status === "running";
  return (
    <ChromeTip label="Rerun every query on this tab">
    <button
      type="button"
      aria-label="Replay all queries in tab"
      disabled={!onLocked && (busy || !canvas?.replayTab)}
      onClick={() => (onLocked ? onLocked() : canvas?.replayTab?.())}
      className={CHROME_ICON}
    >
      <RotateCcw className={cn("size-4", replaying && "animate-spin")} aria-hidden />
    </button>
    </ChromeTip>
  );
}

function RealtimeModeButton({ onLocked, onOpenFeeds }) {
  const canvas = useWorkspaceCanvas();
  const ctx = useMyStateV2();
  const pageId = canvas?.pageId || "";
  const tabs = (Array.isArray(ctx?.workspaceStartTabs) ? ctx.workspaceStartTabs : []).map((tab) => {
    const tabPageId = pageIdForTab(tab.id);
    return {
      id: tab.id,
      name: String(tab.name || "").trim() || "Tab",
      pageId: tabPageId,
      current: tabPageId === pageId,
      on: !!canvas?.realtimeModeByPage?.[tabPageId],
      canStart: tabHasLiveMarket(canvas?.blocksByPage?.[tabPageId]),
    };
  });
  const current = tabs.find((tab) => tab.current);
  const on = !!current?.on;
  const menu = !onLocked && showRealtimeMenu(tabs);
  const runningElsewhere = tabs.filter((tab) => tab.on);
  const idle = tabs.filter((tab) => !tab.on && tab.canStart);
  const feeds = useMemo(
    () => pageRealtimeFeeds(pageId, canvas?.blocksByPage?.[pageId] || [], canvas?.realtimeById || {}),
    [canvas?.blocksByPage, canvas?.realtimeById, pageId],
  );
  const tone = pageRealtimeChromeTone({
    modeOn: on,
    canStart: !!current?.canStart,
    sessions: feeds.map((feed) => feed.session),
  });

  const toneLabel =
    tone === "live"
      ? "Realtime healthy · open feeds"
      : tone === "error"
        ? "Realtime error · open feeds"
        : tone === "paused"
          ? "Realtime paused · open feeds"
          : current?.canStart
            ? "Open realtime feeds"
            : "no live markets in your current tab";

  return (
    <div className="flex items-center">
      <ChromeTip label={onLocked ? "Realtime data" : toneLabel}>
      <button
        type="button"
        aria-label={toneLabel}
        aria-pressed={on}
        onClick={() => {
          if (onLocked) onLocked();
          else onOpenFeeds?.();
        }}
        className={cn(
          CHROME_ICON,
          "relative",
          tone === "live" && "text-emerald-600 dark:text-emerald-400",
          tone === "paused" && "text-amber-600 dark:text-amber-400",
          tone === "error" && "text-rose-600 dark:text-rose-400",
        )}
      >
        <Radio className="size-4" aria-hidden />
        {tone !== "idle" ? (
          <span
            className={cn(
              "absolute right-1 top-1 size-1.5 rounded-full",
              feedToneDotClass(tone),
              tone === "live" && "ring-2 ring-emerald-400/50",
            )}
            aria-hidden
          />
        ) : null}
      </button>
      </ChromeTip>
      {menu ? (
        <ChromeTip label="Start or stop realtime on other tabs">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Realtime mode on other tabs" className={cn(CHROME_ICON, "w-5")}>
              <ChevronDown className="size-3.5" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {runningElsewhere.map((tab) => (
              <DropdownMenuItem key={`stop-${tab.id}`} onSelect={() => canvas?.stopRealtimeMode?.(tab.pageId)}>
                Stop realtime · {tab.name}
              </DropdownMenuItem>
            ))}
            {runningElsewhere.length && idle.length ? <DropdownMenuSeparator /> : null}
            {idle.map((tab) => (
              <DropdownMenuItem key={`start-${tab.id}`} onSelect={() => canvas?.startRealtimeMode?.(tab.pageId)}>
                Start realtime · {tab.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        </ChromeTip>
      ) : null}
    </div>
  );
}

function RightChromeControls({ onLogout, expanded, onOpenRealtimeFeeds }) {
  const user = useUser();
  const router = useRouter();
  const landingDemo = !!useMyStateV2()?.landingDemo;
  const [membersOnly, setMembersOnly] = useState("");
  const [saveTipForced, setSaveTipForced] = useState(false);
  const lockedAs = (feature) => (landingDemo ? () => setMembersOnly(feature) : undefined);

  return (
    <TooltipProvider delayDuration={300}>
    <div className={cn("flex items-center gap-0.5", expanded && "min-w-0 flex-wrap gap-y-1")}>
      {user ? (
        <AccountMenu onLogout={onLogout} />
      ) : landingDemo ? (
        <ChromeTip label="See plans">
        <Button
          variant="default"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={() => exitLandingDemoToSection("pricing")}
        >
          Sign Up
        </Button>
        </ChromeTip>
      ) : (
        <ChromeTip label="Sign in">
        <Button
          variant="default"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={() => router.push("/login")}
        >
          Log In
        </Button>
        </ChromeTip>
      )}
      {landingDemo ? (
        <DemoSaveTip forced={saveTipForced} onClose={() => setSaveTipForced(false)}>
          <span className="inline-flex">
            <SaveDashboardButton onLocked={() => setSaveTipForced(true)} />
          </span>
        </DemoSaveTip>
      ) : (
        <SaveDashboardButton />
      )}
      <ChromeTip label="See where this dashboard's data came from">
        <ProvenanceMapButton />
      </ChromeTip>
      <ReplayTabButton onLocked={lockedAs("Replaying queries")} />
      <RealtimeModeButton onLocked={lockedAs("Realtime data")} onOpenFeeds={onOpenRealtimeFeeds} />
      <ChromeTip label="Switch between light and dark">
        <AnimatedThemeToggler className="inline-flex size-7 items-center justify-center rounded-md text-neutral-700 hover:bg-black/[0.05] dark:text-neutral-200 dark:hover:bg-white/10 [&_svg]:size-4" />
      </ChromeTip>
      <LiveTransportControls />
      <LandingDemoMembersOnlyPortal open={!!membersOnly} feature={membersOnly} onClose={() => setMembersOnly("")} />
    </div>
    </TooltipProvider>
  );
}

function DashboardNameField({ name, onCommit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  useEffect(() => {
    if (!editing) setDraft(name);
  }, [editing, name]);

  if (editing) {
    return (
      <input
        autoFocus
        aria-label="Dashboard name"
        value={draft}
        maxLength={120}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          onCommit(draft);
          setEditing(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(name);
            setEditing(false);
          }
        }}
        className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-[13px] font-medium tracking-[-0.01em] outline-none ring-1 ring-[#0d99ff]"
      />
    );
  }

  return (
    <button
      type="button"
      title={name}
      onClick={() => setEditing(true)}
      className="min-w-0 flex-1 truncate rounded-md px-1 py-0.5 text-left text-[13px] font-medium tracking-[-0.01em] hover:bg-black/[0.05] dark:hover:bg-white/10"
    >
      {name}
    </button>
  );
}

function ChromeLogo() {
  return (
    <span className="flex size-[22px] shrink-0 overflow-hidden rounded-full">
      <Image src="/logo.png" width={22} height={22} alt="Lychee" className="size-full object-cover" />
    </span>
  );
}

/** Like Figma's file menu: the logo opens a menu whose first item goes back to the projects view. */
function ChromeLogoMenu() {
  const router = useRouter();
  const canvas = useWorkspaceCanvas();
  const project = useWorkspaceProject();
  const ctx = useMyStateV2();
  const [leaving, setLeaving] = useState(false);

  const backToFiles = async () => {
    if (leaving) return;
    setLeaving(true);
    // Dismiss Billing/profile first; those overlays sit outside the capture root but
    // closing them keeps settle/back captures aligned with the live canvas.
    if (ctx?.viewing === "manageAccount" || ctx?.viewing === "pricing" || ctx?.viewing === "profilePage") {
      ctx?.setViewing?.("welcome");
    }
    const settle = (async () => {
      await canvas?.saveNow?.();
      if (project?.id) await captureProjectThumbnail(project.id);
    })();
    await Promise.race([settle.catch(() => null), new Promise((resolve) => window.setTimeout(resolve, 4000))]);
    router.push(PROJECTS_PATH);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Main menu"
          className="mr-0.5 inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md px-1 hover:bg-black/[0.05] data-[state=open]:bg-black/[0.06] dark:hover:bg-white/10 dark:data-[state=open]:bg-white/10"
        >
          <ChromeLogo />
          <ChevronDown className="size-3 text-neutral-500 dark:text-neutral-400" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={8} className="w-56">
        <DropdownMenuItem
          disabled={leaving}
          onSelect={(event) => {
            event.preventDefault();
            void backToFiles();
          }}
          className="gap-2 text-[13px]"
        >
          {leaving ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <ArrowLeft className="size-3.5" aria-hidden />}
          {leaving ? "Saving…" : "Back to files"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LeftChromeHeader({ dashboardName, expanded, onToggle, onRename, logoMenu }) {
  return (
    <div className={cn("flex h-10 shrink-0 items-center gap-2 pl-1.5 pr-1", expanded && "border-b border-black/[0.06] dark:border-white/10")}>
      {logoMenu ? (
        <ChromeLogoMenu />
      ) : (
        <span className="mr-1 flex">
          <ChromeLogo />
        </span>
      )}
      {onRename ? (
        <span className="hidden min-w-0 flex-1 sm:contents">
          <DashboardNameField name={dashboardName} onCommit={onRename} />
        </span>
      ) : (
        <span className="hidden min-w-0 flex-1 truncate px-1 py-0.5 text-[13px] font-medium tracking-[-0.01em] sm:block">{dashboardName}</span>
      )}
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={expanded}
        aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-neutral-700 hover:bg-black/[0.05] dark:text-neutral-200 dark:hover:bg-white/10"
      >
        <SidebarToggleIcon />
      </button>
    </div>
  );
}

/** Workspace tabs sit on the header row, matching the previous canvas overlay rules. */
function HeaderWorkspaceTabs() {
  const ctx = useMyStateV2();
  const connect = useIntegrationConnect();
  const viewing = ctx?.viewing;
  const landingDemo = !!ctx?.landingDemo;
  const surface = ctx?.landingDemoSurface;
  const exploreDemo = landingDemo && isLandingExploreSurface(surface);
  const tabs = Array.isArray(ctx?.workspaceStartTabs) ? ctx.workspaceStartTabs : [];
  const landingCanvas = landingDemo && viewing === "connectDataHome";
  const landingConnect = landingCanvas && !!connect?.inlineOpen;

  if (viewing !== "welcome" && viewing !== "connectDataHome") return null;
  if (landingConnect) return null;
  if (exploreDemo && (surface === "markets" || surface === "holders")) return null;
  if (exploreDemo && (surface === "historical" || surface === "present") && tabs.length <= 1) return null;
  if (hideLandingExploreTabChrome(ctx, tabs)) return null;

  return (
    <WorkspaceStartTabs
      placement="header"
      tabsActive={viewing === "welcome"}
      onOpenTabs={() => ctx?.setViewing?.("welcome")}
    />
  );
}

/** `dashboardName` pins a read-only name (landing demo); otherwise the canvas name is editable. */
export default function FigmaNavChrome({ onLogout, dashboardName: fixedName }) {
  const ctx = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const project = useWorkspaceProject();
  const expanded = !!ctx?.navChromeExpanded;
  const setExpanded = ctx?.setNavChromeExpanded;
  const [rightPanel, setRightPanel] = useState("realtime");
  const dashboardName = fixedName || canvas?.dashboardName || "Untitled";

  const toggle = () => setExpanded?.(!expanded);
  const openRealtimeFeeds = () => {
    setRightPanel("realtime");
    setExpanded?.(true);
  };

  const leftHeader = (
    <LeftChromeHeader
      dashboardName={dashboardName}
      expanded={expanded}
      onToggle={toggle}
      onRename={fixedName ? undefined : (next) => canvas?.renameDashboard?.(next)}
      logoMenu={!fixedName && !!project}
    />
  );
  const rightHeader = (
    <div
      className={cn(
        "flex shrink-0 items-center px-1.5",
        expanded ? "min-h-10 py-1 border-b border-black/[0.06] dark:border-white/10" : "h-10",
      )}
    >
      <RightChromeControls
        onLogout={onLogout}
        expanded={expanded}
        onOpenRealtimeFeeds={openRealtimeFeeds}
      />
    </div>
  );

  return (
    <>
      {expanded ? (
        <button
          type="button"
          aria-label="Collapse navigation"
          className="fixed inset-0 z-30 bg-black/20 lg:hidden"
          onClick={() => setExpanded?.(false)}
        />
      ) : null}

      {expanded ? (
        <>
          <aside
            className={cn(
              "fixed left-2 top-2 bottom-2 z-40 flex w-[260px] flex-col rounded-[13px]",
              CHROME_SURFACE,
            )}
          >
            {leftHeader}
            <DashboardLayerTree />
          </aside>
          <div className="pointer-events-none fixed left-[276px] right-[276px] top-2 z-40 flex h-10 min-w-0 items-center overflow-hidden">
            <div className="pointer-events-auto min-w-0 w-full overflow-hidden">
              <HeaderWorkspaceTabs />
            </div>
          </div>
          <aside
            className={cn(
              "fixed right-2 top-2 bottom-2 z-40 flex w-[260px] flex-col rounded-[13px]",
              CHROME_SURFACE,
            )}
          >
            {rightHeader}
            <RightSidePanel panel={rightPanel} onPanelChange={setRightPanel} />
          </aside>
        </>
      ) : (
        <div className="fixed left-2 right-2 top-2 z-40 flex h-10 items-center gap-2 overflow-hidden">
          <aside
            className={cn(
              "flex h-10 w-auto min-w-0 max-w-[min(220px,32vw)] shrink-0 flex-col rounded-[13px] max-sm:max-w-none",
              CHROME_SURFACE,
            )}
          >
            {leftHeader}
          </aside>
          <div className="min-w-[5.5rem] flex-1 overflow-hidden">
            <HeaderWorkspaceTabs />
          </div>
          <aside
            className={cn(
              "relative z-10 ml-auto flex h-10 w-auto max-w-[min(100%,52vw)] shrink-0 flex-col overflow-x-auto rounded-[13px] sm:max-w-none sm:overflow-visible",
              CHROME_SURFACE,
            )}
          >
            {rightHeader}
          </aside>
        </div>
      )}
    </>
  );
}
