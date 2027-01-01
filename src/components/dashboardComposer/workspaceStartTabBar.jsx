"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, MoreVertical, Pencil } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DestructiveConfirmMenuItem } from "@/components/ui/destructive-confirm-menu-item";
import { DuplicateTabDialog } from "@/components/dashboardComposer/duplicateTabDialog";
import { LastTabDeletedDialog } from "@/components/dashboardComposer/lastTabDeletedDialog";
import { forgetOwnerSheetRecords } from "@/components/dashboardComposer/sheetRecordCache";
import { PROJECTS_PATH, useWorkspaceProject } from "@/components/projects/workspaceProjectContext";
import { cn } from "@/lib/utils";
import { isLandingExploreSurface } from "@/lib/landingDemoExplore";
import { deleteWorkspaceProject } from "@/lib/workspaceDashboardClient";
import {
  clearGuestDemoDashboardStorage,
  forgetWorkspaceProject,
  scopedLocalOwner,
} from "@/lib/workspaceProjectScope";
import {
  WELCOME_START_TAB_ID,
  duplicateTabName,
  newBlankTabName,
  newStartTabId,
  saveWorkspaceStartTabs,
} from "@/lib/workspaceStartTabs";
import { tabMarginsField } from "@/lib/workspaceTabMargins";
import { terminalTabField } from "@/lib/workspaceTerminals";
import {
  joinIdsFromKalshiVsPolymarketBlocks,
  summarizeTabBlocks,
} from "@/lib/workspaceTabDuplicate";
import { armKalshiVsPolymarketDuplicateRerun } from "@/lib/kalshiVsPolymarketDuplicateRerun";
import { openKalshiVsPolymarketFastTrack } from "@/components/dashboardComposer/kalshiVsPolymarketFastTrack";
import { useMyStateV2 } from "@/context/stateContextV2";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useUser } from "@/lib/hooks";
import { toast } from "sonner";

/** Matches the `lychee-tab-burn` animation in globals.css. */
const TAB_BURN_MS = 460;

function formatBytes(bytes) {
  const units = ["bytes", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (!unit) return `${Math.round(value)} bytes`;
  if (value >= 100) return `${Math.round(value)} ${units[unit]}`;
  return `${value.toFixed(1)} ${units[unit]}`;
}

function StartTabChip({ tab, selected, userId, onSelect, onLastTabDeleted }) {
  const context = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(tab.name);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateChoice, setDuplicateChoice] = useState("exact");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!renaming) setDraftName(tab.name);
  }, [renaming, tab.name]);

  useEffect(() => {
    if (!renaming) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [renaming]);

  const persist = (next) => {
    context?.setWorkspaceStartTabs?.(next.tabs);
    context?.setWelcomeTabRemoved?.(next.welcomeRemoved);
    context?.setActiveWorkspaceStartTabId?.(next.activeId);
    if (!context?.landingDemo) saveWorkspaceStartTabs(userId, next);
  };

  const current = () => ({
    welcomeRemoved: !!context?.welcomeTabRemoved,
    tabs: Array.isArray(context?.workspaceStartTabs) ? context.workspaceStartTabs : [],
    activeId: context?.activeWorkspaceStartTabId || null,
  });

  const sourceBlocks = (() => {
    if (typeof canvas?.blocksForTab === "function") return canvas.blocksForTab(tab.id);
    return [];
  })();
  const summary = summarizeTabBlocks(sourceBlocks);

  const insertTabCopy = ({ blank, copyTerminal = true } = {}) => {
    const state = current();
    const copy = {
      id: newStartTabId(),
      name: duplicateTabName(tab.name, state.tabs.map((item) => item.name)),
      blank: blank != null ? !!blank : !!tab.blank,
      ...(copyTerminal ? terminalTabField(tab) : {}),
      ...tabMarginsField(tab),
    };
    const index = state.tabs.findIndex((item) => item.id === tab.id);
    const at = index < 0 ? state.tabs.length : index + 1;
    const tabs = [...state.tabs.slice(0, at), copy, ...state.tabs.slice(at)];
    persist({ ...state, tabs, activeId: copy.id });
    return copy;
  };

  const runExactCopy = () => {
    const hadBlocks = (typeof canvas?.blocksForTab === "function" ? canvas.blocksForTab(tab.id) : sourceBlocks).length > 0;
    const copy = insertTabCopy({ blank: !hadBlocks });
    canvas?.duplicateTabExact?.(tab.id, copy.id);
    // Keep source realtime running; never park Exact copy behind the leave dialog.
    onSelect?.(copy.id, { realtimeLeave: "keep" });
    setDuplicateOpen(false);
    setMenuOpen(false);
    toast.success(`Duplicated “${tab.name}”`);
  };

  const runRerun = () => {
    const blocks = typeof canvas?.blocksForTab === "function" ? canvas.blocksForTab(tab.id) : sourceBlocks;
    const preferredJoinIds = joinIdsFromKalshiVsPolymarketBlocks(blocks);
    // Blank target tab — Place fills structure; Function sheets append after approve.
    const copy = insertTabCopy({ blank: true, copyTerminal: false });
    // Pin Place/reveal to this tab id so a mid-pull active-tab drift cannot leave
    // Kalshi/Poly sheets (and remapped Function formulas) on a different page.
    armKalshiVsPolymarketDuplicateRerun({
      sourceBlocks: blocks,
      preferredJoinIds,
      targetTabId: copy.id,
    });
    // Must land on the blank tab before Place. The realtime leave dialog (z-700)
    // stacks over Kalshi vs Polymarket (z-560); "Keep running" was dismissing Place
    // and leaving an empty tab with the armed handoff cleared.
    onSelect?.(copy.id, { realtimeLeave: "keep" });
    setDuplicateOpen(false);
    setMenuOpen(false);
    if (typeof window === "undefined") {
      openKalshiVsPolymarketFastTrack();
      return;
    }
    window.setTimeout(() => openKalshiVsPolymarketFastTrack(), 0);
  };

  const openDuplicateDialog = () => {
    setDuplicateChoice(summary.canRerun ? "exact" : "exact");
    setDuplicateOpen(true);
    setMenuOpen(false);
  };

  const commitRename = () => {
    const name = String(inputRef.current?.value ?? draftName).trim();
    setRenaming(false);
    if (!name || name === tab.name) {
      setDraftName(tab.name);
      return;
    }
    const state = current();
    persist({
      ...state,
      tabs: state.tabs.map((item) => (item.id === tab.id ? { ...item, name } : item)),
    });
  };

  const removeNow = () => {
    const state = current();
    const index = state.tabs.findIndex((item) => item.id === tab.id);
    const tabs = state.tabs.filter((item) => item.id !== tab.id);
    const welcomeRemoved = state.welcomeRemoved || tab.id === WELCOME_START_TAB_ID;
    const neighbor = tabs[index] || tabs[index - 1] || null;
    const activeId =
      state.activeId === tab.id ? neighbor?.id || null : state.activeId;
    persist({ welcomeRemoved, tabs, activeId });
    const name = tab.name || "tab";
    void Promise.resolve(canvas?.deleteTab?.(tab.id))
      .catch(() => 0)
      .then((bytes) => {
        toast.success(bytes > 0 ? `Successfully deleted ${name}, cleared up ${formatBytes(bytes)}` : `Successfully deleted ${name}`);
      });
    if (!neighbor) {
      // Last tab: stay on the blank canvas surface and ask Delete project vs New tab.
      // Never fall through to legacy connectDataHome Import / Integrations / guides.
      context?.setViewing?.("welcome");
      onLastTabDeleted?.({ autoFreshTab: !!context?.landingDemo });
      return;
    }
    if (state.activeId === tab.id) onSelect?.(neighbor.id);
  };

  const rootRef = useRef(null);
  const [burn, setBurn] = useState(null);
  const remove = () => {
    setMenuOpen(false);
    if (burn) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    setBurn({ width: rootRef.current?.offsetWidth || 0, collapsed: false });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => setBurn((prev) => prev && { ...prev, collapsed: true })));
    window.setTimeout(removeNow, reduced ? 180 : TAB_BURN_MS);
  };

  return (
    <div
      ref={rootRef}
      className={cn(
        "group/tab pointer-events-auto relative inline-flex shrink-0",
        burn && "pointer-events-none overflow-hidden transition-[max-width,margin-right] duration-200 ease-in [transition-delay:260ms]",
      )}
      style={burn ? { maxWidth: burn.collapsed ? 0 : burn.width, marginRight: burn.collapsed ? -6 : 0 } : undefined}
      aria-hidden={burn ? true : undefined}
    >
      {burn ? <span aria-hidden className="lychee-tab-ember pointer-events-none absolute inset-0 z-10 rounded-md" /> : null}
      {renaming ? (
        <input
          ref={inputRef}
          value={draftName}
          aria-label="Rename tab"
          onChange={(event) => setDraftName(event.target.value)}
          onBlur={commitRename}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              setDraftName(tab.name);
              setRenaming(false);
            }
          }}
          style={{ width: Math.max(88, draftName.length * 7 + 28) }}
          className="h-7 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
        />
      ) : (
        <button
          type="button"
          role="tab"
          aria-selected={selected}
          data-start-tab-id={tab.id}
          onClick={() => onSelect?.(tab.id)}
          className={cn(
            "inline-flex h-7 items-center rounded-md border border-border px-2.5 text-xs font-medium shadow-sm transition-[padding-right] duration-200 ease-out",
            selected
              ? "bg-card text-foreground"
              : "bg-background text-muted-foreground transition-[padding-right,color,background-color] duration-200 hover:bg-muted hover:text-foreground",
            menuOpen && "pr-6",
            "group-hover/tab:pr-6 group-focus-within/tab:pr-6",
            burn && "lychee-tab-burn",
          )}
        >
          {tab.name}
        </button>
      )}
      {renaming ? null : (
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Actions for ${tab.name}`}
              className={cn(
                "absolute right-0.5 top-1/2 inline-flex size-5 -translate-y-1/2 translate-x-1 items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 ease-out hover:bg-muted hover:text-foreground",
                "pointer-events-none group-hover/tab:pointer-events-auto group-hover/tab:translate-x-0 group-hover/tab:opacity-100 group-focus-within/tab:pointer-events-auto group-focus-within/tab:translate-x-0 group-focus-within/tab:opacity-100 data-[state=open]:pointer-events-auto data-[state=open]:translate-x-0 data-[state=open]:opacity-100",
              )}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                // Opening a tab mounts its blocks; the menu shows first and the switch follows.
                startTransition(() => onSelect?.(tab.id));
              }}
            >
              <MoreVertical className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={6} className="w-48 rounded-xl p-1 shadow-lg">
            <DropdownMenuItem
              className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
              onSelect={(event) => {
                event.preventDefault();
                openDuplicateDialog();
              }}
            >
              <Copy className="size-4 text-muted-foreground" />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem
              className="gap-2.5 rounded-md px-2 py-2 text-[13px]"
              onSelect={() => {
                setDraftName(tab.name);
                setRenaming(true);
              }}
            >
              <Pencil className="size-4 text-muted-foreground" />
              Rename
            </DropdownMenuItem>
            <DestructiveConfirmMenuItem onConfirm={remove} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <DuplicateTabDialog
        open={duplicateOpen}
        onOpenChange={setDuplicateOpen}
        tabName={tab.name}
        summaryLines={summary.lines}
        canRerun={summary.canRerun}
        rerunDisabledReason={summary.rerunDisabledReason}
        choice={duplicateChoice}
        onChoiceChange={setDuplicateChoice}
        onConfirm={(mode) => {
          if (mode === "rerun" && summary.canRerun) runRerun();
          else runExactCopy();
        }}
      />
    </div>
  );
}

/**
 * Homepage explore demos: hide the workspace tab strip unless a recipe naturally
 * spawned multiple content tabs (Historical / Present). Markets / Holders stay
 * terminal-only — never show dashboard tab chrome.
 */
export function hideLandingExploreTabChrome(context, tabs = context?.workspaceStartTabs) {
  if (!context?.landingDemo) return false;
  const surface = context?.landingDemoSurface;
  if (surface === "markets" || surface === "holders") return true;
  if (surface === "historical" || surface === "present") {
    return !Array.isArray(tabs) || tabs.length <= 1;
  }
  return false;
}

export function WorkspaceStartTabs({ tabsActive, onOpenTabs, placement = "canvas" }) {
  const context = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const sessionUser = useUser();
  const project = useWorkspaceProject();
  const router = useRouter();
  const tabs = Array.isArray(context?.workspaceStartTabs) ? context.workspaceStartTabs : [];
  const activeId = context?.activeWorkspaceStartTabId;
  // Rigid explore loop: never a freeform "+" tab on Historical / Present / Markets / Holders.
  const exploreDemo = !!context?.landingDemo && isLandingExploreSurface(context?.landingDemoSurface);
  const [lastTabPromptOpen, setLastTabPromptOpen] = useState(false);
  const [deleteProjectBusy, setDeleteProjectBusy] = useState(false);

  const selectTab = (id, options) => {
    if (canvas?.requestTab) {
      canvas.requestTab(id, undefined, options);
      return;
    }
    context?.setActiveWorkspaceStartTabId?.(id);
    onOpenTabs?.();
  };

  /** Empty blank-canvas tab — same UX as "+", never legacy Connect home. */
  const createFreshBlankTab = () => {
    const welcomeRemoved = !!context?.welcomeTabRemoved;
    const tab = {
      id: newStartTabId(),
      name: newBlankTabName([]),
      blank: true,
    };
    const next = { welcomeRemoved, tabs: [tab], activeId: tab.id };
    context?.setWorkspaceStartTabs?.(next.tabs);
    context?.setWelcomeTabRemoved?.(next.welcomeRemoved);
    context?.setActiveWorkspaceStartTabId?.(tab.id);
    context?.setViewing?.("welcome");
    if (!context?.landingDemo) saveWorkspaceStartTabs(sessionUser?.userId, next);
    if (canvas?.requestTab) canvas.requestTab(tab.id);
    else onOpenTabs?.();
    return tab;
  };

  const handleNewTabAfterLastDelete = () => {
    setLastTabPromptOpen(false);
    createFreshBlankTab();
  };

  const handleLastTabDeleted = ({ autoFreshTab } = {}) => {
    if (autoFreshTab) {
      createFreshBlankTab();
      setLastTabPromptOpen(false);
      return;
    }
    setLastTabPromptOpen(true);
  };

  const addBlankTab = () => {
    if (lastTabPromptOpen || tabs.length === 0) {
      handleNewTabAfterLastDelete();
      return;
    }
    const state = {
      welcomeRemoved: !!context?.welcomeTabRemoved,
      tabs,
      activeId: activeId || null,
    };
    const tab = {
      id: newStartTabId(),
      name: newBlankTabName(tabs.map((item) => item.name)),
      blank: true,
    };
    const next = { ...state, tabs: [...tabs, tab] };
    context?.setWorkspaceStartTabs?.(next.tabs);
    context?.setWelcomeTabRemoved?.(next.welcomeRemoved);
    if (!context?.landingDemo) saveWorkspaceStartTabs(sessionUser?.userId, { ...next, activeId: activeId || null });
    if (canvas?.requestTab) {
      canvas.requestTab(tab.id);
      return;
    }
    context?.setActiveWorkspaceStartTabId?.(tab.id);
    onOpenTabs?.();
  };

  const handleDeleteProjectAfterLastDelete = async () => {
    if (deleteProjectBusy) return;
    setDeleteProjectBusy(true);
    const userId = sessionUser?.userId || "local";
    const projectId = project?.id || "";
    const scope = project?.scope || "";
    const owner = scopedLocalOwner(userId, scope) || "local";
    try {
      if (projectId) {
        const removed = await deleteWorkspaceProject(projectId);
        if (!removed.ok) {
          toast.error(removed.message || "Could not delete the project.");
          setDeleteProjectBusy(false);
          return;
        }
        forgetWorkspaceProject(userId, { id: projectId, scope });
      } else {
        clearGuestDemoDashboardStorage(owner);
      }
      await forgetOwnerSheetRecords(owner);
      setLastTabPromptOpen(false);
      toast.success(project?.name ? `Deleted “${project.name}”` : "Deleted project");
      router.push(PROJECTS_PATH);
    } catch {
      toast.error("Could not delete the project.");
      setDeleteProjectBusy(false);
    }
  };

  // Empty tabs must never sit on legacy connectDataHome (Import / Integrations / guides).
  const viewing = context?.viewing;
  const landingDemo = !!context?.landingDemo;
  const setViewing = context?.setViewing;
  useEffect(() => {
    if (landingDemo) return;
    if (tabs.length > 0) return;
    if (viewing !== "connectDataHome") return;
    setViewing?.("welcome");
    setLastTabPromptOpen(true);
  }, [landingDemo, setViewing, tabs.length, viewing]);

  if (hideLandingExploreTabChrome(context, tabs)) return null;

  return (
    <>
      <div
        role="tablist"
        aria-label="Workspace"
        className={cn(
          "pointer-events-none relative flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto",
          placement === "header"
            ? "z-40 h-10 min-w-0 w-full px-0.5"
            : "z-30 h-11 px-4",
        )}
      >
        {tabs.map((tab) => (
          <StartTabChip
            key={tab.id}
            tab={tab}
            selected={!!tabsActive && tab.id === activeId}
            userId={sessionUser?.userId}
            onSelect={selectTab}
            onLastTabDeleted={handleLastTabDeleted}
          />
        ))}
        {exploreDemo ? null : (
          <TooltipProvider delayDuration={300}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="New tab"
                  onClick={addBlankTab}
                  className="pointer-events-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-sm leading-none text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground"
                >
                  +
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6} className="text-xs">
                New tab
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
      <LastTabDeletedDialog
        open={lastTabPromptOpen}
        busy={deleteProjectBusy}
        onNewTab={handleNewTabAfterLastDelete}
        onDeleteProject={() => void handleDeleteProjectAfterLastDelete()}
      />
    </>
  );
}
