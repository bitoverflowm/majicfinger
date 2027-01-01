"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BarChart3, Database, Eraser, FunctionSquare, MousePointer2, Plus, Table2, Type, Upload } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { cn } from "@/lib/utils";
import { useMyStateV2 } from "@/context/stateContextV2";
import { useUser } from "@/lib/hooks";
import { launchShellProduct } from "@/lib/projectsShellLaunch";
import { SHELL_PRODUCT_TABS } from "@/components/projects/projectsShellProducts";
import { useDashboardShareDialog } from "@/components/dashboardComposer/dashboardShareDialogHost";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useIntegrationConnect } from "@/components/dashboardComposer/integrationConnectDialog";
import { openKalshiVsPolymarketFastTrackOnBlankCanvas } from "@/components/dashboardComposer/kalshiVsPolymarketFastTrack";
import { EXPORT_TIP_ID, HAND_TIP_ID, HandToolFeatureTip } from "@/components/dashboardComposer/buildFeatureTips";
import { HandToolIcon } from "@/components/dashboardComposer/handToolIcon";
import { useFeatureTipDismissal } from "@/components/ui/feature-tip";

/** Same product shortcuts as blank-dashboard empty state (no Integrations). */
const PROJECT_SHORTCUTS = SHELL_PRODUCT_TABS.filter((tab) => tab.id !== "integrations");

async function openShellProduct({ id, userId, onMembershipRequired, setBusyId }) {
  if (!id) return;
  setBusyId?.(id);
  try {
    const result = await launchShellProduct({ id, userId });
    if (!result.ok) {
      if (result.status === 402) onMembershipRequired?.(result.message);
      else {
        const { toast } = await import("sonner");
        toast.error(result.message || "Could not open that product.");
      }
      return;
    }
    window.location.assign(result.href);
  } finally {
    setBusyId?.("");
  }
}

function membershipToast(message) {
  return import("sonner").then(({ toast }) => {
    toast.error(message || "Saving more projects needs a membership.", {
      action: { label: "See plans", onClick: () => window.location.assign("/dashboard?view=billing") },
    });
  });
}

const TOOLS = [
  { id: "select", label: "Selection tool", icon: MousePointer2, action: "tool", tool: "select" },
  { id: "hand", label: "Hand tool", action: "tool", tool: "hand" },
  { id: "clear", label: "Clear tab", icon: Eraser, action: "clear" },
  { id: "sheet", label: "Add data sheet", icon: Table2, action: "add" },
  { id: "source", label: "Add data source", icon: Database, action: "add" },
  { id: "chart", label: "Add chart", icon: BarChart3, action: "add" },
  { id: "text", label: "Add text", icon: Type, action: "add", comingSoon: true },
  { id: "function", label: "Function", icon: FunctionSquare, action: "add" },
  { id: "export", label: "Export and share", icon: Upload, action: "export" },
];

export function WorkspaceDock() {
  const ctx = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const dashboardShare = useDashboardShareDialog();
  const connect = useIntegrationConnect();
  const user = useUser();
  const userId = user?.userId || "";
  const tool = canvas?.tool || "select";
  const handButtonRef = useRef(null);
  const exportTip = useFeatureTipDismissal(EXPORT_TIP_ID);
  const handTip = useFeatureTipDismissal(HAND_TIP_ID);
  const dismissHandTip = handTip.dismiss;
  const handTipDue =
    !!canvas?.ready &&
    !canvas?.readOnly &&
    !canvas?.runFeed &&
    (canvas?.blocks || []).some((block) => block.type === "sheet" || block.type === "chart") &&
    exportTip.dismissed === true &&
    handTip.dismissed === false;
  const [handTipOpen, setHandTipOpen] = useState(false);
  const [clearPromptOpen, setClearPromptOpen] = useState(false);
  const [projectBusyId, setProjectBusyId] = useState("");
  const [toolbarSlot, setToolbarSlot] = useState(null);
  const [jarvisOpen, setJarvisOpen] = useState(false);
  useEffect(() => {
    if (!handTipDue) {
      setHandTipOpen(false);
      return undefined;
    }
    if (tool === "hand") {
      dismissHandTip();
      return undefined;
    }
    const timer = window.setTimeout(() => setHandTipOpen(true), 600);
    return () => window.clearTimeout(timer);
  }, [handTipDue, tool, dismissHandTip]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    let frame = 0;
    const sync = () => {
      const open = document.documentElement.dataset.jarvisDock === "open";
      const slot = open ? document.querySelector("[data-jarvis-toolbar-slot]") : null;
      setJarvisOpen(open);
      setToolbarSlot(slot);
      if (open && !slot) frame = window.requestAnimationFrame(sync);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-jarvis-dock"] });
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, []);

  if (ctx?.landingDemo && (!ctx?.landingDemoActive || connect?.inlineOpen)) return null;
  const pageRealtime = !!(canvas?.pageId && canvas?.realtimeModeByPage?.[canvas.pageId]);
  const clearBusy = !!(canvas?.blocks || []).length || !!canvas?.runFeed || pageRealtime;
  const clearDisabled = !!canvas?.readOnly || !clearBusy;

  const confirmClearTab = () => {
    setClearPromptOpen(false);
    void canvas?.clearTab?.();
  };

  const openProjectShortcut = (id) => {
    if (projectBusyId) return;
    if (id === "kalshi-vs-polymarket") {
      // Blank canvas + opinionated modal — never Connect home / legacy right panel.
      openKalshiVsPolymarketFastTrackOnBlankCanvas(ctx);
      return;
    }
    void openShellProduct({
      id,
      userId,
      onMembershipRequired: (message) => void membershipToast(message),
      setBusyId: setProjectBusyId,
    });
  };

  const attached = Boolean(toolbarSlot);
  if (jarvisOpen && !attached && !ctx?.landingDemo) return null;

  const dock = (
    <div
      className={cn(
        attached
          ? "pointer-events-auto relative"
          : cn(
              "pointer-events-auto left-1/2 z-[500] -translate-x-1/2",
              "bottom-[calc(var(--jarvis-dock-height,0px)+1.5rem)]",
              // The landing demo is a frame inside a scrolling page, so the dock sits in that frame.
              ctx?.landingDemo ? "absolute" : "fixed",
            ),
      )}
      data-workspace-toolbar={attached ? "jarvis" : "canvas"}
      onMouseDown={(e) => {
        if (e.target instanceof Element && e.target.closest("[aria-haspopup='menu']")) return;
        e.preventDefault();
      }}
    >
      <TooltipProvider delayDuration={300}>
        <div
          role="toolbar"
          aria-label="Dashboard tools"
          className={cn(
            "flex items-center gap-0.5 text-neutral-800 dark:text-neutral-100",
            attached
              ? "w-full justify-center bg-transparent p-0"
              : "rounded-[14px] bg-white p-1 shadow-[0_0_0.5px_rgba(0,0,0,0.18),0_1px_3px_rgba(0,0,0,0.08),0_12px_32px_rgba(0,0,0,0.12)] dark:bg-[#2c2c2c]",
          )}
        >
          {TOOLS.map((item) => {
            const Icon = item.icon;
            const selected = item.action === "tool" && tool === item.tool;
            const disabled =
              item.comingSoon ||
              (item.action === "clear" && clearDisabled) ||
              (item.id === "chart" && (!canvas?.ready || !!canvas?.readOnly));
            return (
              <div key={item.id} className="flex items-center">
                {item.id === "sheet" || item.id === "export" ? (
                  <span className="mx-1 h-5 w-px bg-black/10 dark:bg-white/15" aria-hidden />
                ) : null}
                {item.id === "sheet" ? (
                  <ProjectShortcutsMenu
                    busyId={projectBusyId}
                    onOpenShortcut={openProjectShortcut}
                  />
                ) : null}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      ref={item.id === "hand" ? handButtonRef : undefined}
                      type="button"
                      aria-label={item.label}
                      aria-disabled={disabled || undefined}
                      aria-pressed={item.action === "tool" ? selected : undefined}
                      onClick={() => {
                        if (disabled) return;
                        if (item.action === "tool") canvas?.setTool?.(item.tool);
                        else if (item.action === "clear") setClearPromptOpen(true);
                        else if (item.id === "source") connect?.open?.();
                        else if (item.id === "chart") canvas?.createChart?.();
                        else if (item.action === "add") {
                          canvas?.addBlock?.(item.id);
                          // Function: blank calc sheet + slide out programmatic equations catalog.
                          if (item.id === "function") {
                            canvas?.openEquationsCatalog?.();
                            ctx?.setRightPanelTab?.("equations");
                            ctx?.setRightPanelOpen?.(true);
                          }
                        } else if (item.action === "export") {
                          dashboardShare?.openDashboardShare?.();
                        } else canvas?.setTool?.("select");
                      }}
                      className={cn(
                        "inline-flex size-8 items-center justify-center rounded-[8px] text-neutral-700 transition-colors dark:text-neutral-200",
                        selected
                          ? "bg-[#0d99ff] text-white hover:bg-[#0b87e0] dark:text-white"
                          : disabled
                            ? "cursor-not-allowed opacity-40"
                            : "hover:bg-black/[0.05] dark:hover:bg-white/10",
                      )}
                    >
                      {item.id === "hand" ? (
                        <HandToolIcon closed={selected && !!canvas?.handDown} />
                      ) : (
                        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={8} className="!z-[520] text-xs">
                    {item.comingSoon
                      ? "Coming soon"
                      : item.action === "clear" && clearDisabled
                        ? "Nothing to clear"
                        : item.label}
                  </TooltipContent>
                </Tooltip>
              </div>
            );
          })}
        </div>
      </TooltipProvider>
      {handTipDue ? <HandToolFeatureTip anchorRef={handButtonRef} open={handTipOpen} /> : null}
      <AlertDialog open={clearPromptOpen} onOpenChange={setClearPromptOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear this tab?</AlertDialogTitle>
            <AlertDialogDescription>
              Removes sheets, charts, and live feeds on this tab so the next pull starts clean.
              Other tabs and saved projects stay as they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmClearTab}
            >
              Clear tab
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );

  return attached ? createPortal(dock, toolbarSlot) : dock;
}

function ProjectShortcutsMenu({ busyId, onOpenShortcut }) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Add terminal"
              aria-disabled={!!busyId || undefined}
              disabled={!!busyId}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-[8px] text-neutral-700 transition-colors dark:text-neutral-200",
                busyId
                  ? "cursor-not-allowed opacity-40"
                  : "hover:bg-black/[0.05] dark:hover:bg-white/10",
              )}
            >
              <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={8} className="!z-[520] text-xs">
          Add terminal
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="top" align="center" sideOffset={12} className="z-[520] min-w-56">
        {PROJECT_SHORTCUTS.map((tab) => {
          const Icon = tab.icon;
          const opening = busyId === tab.id;
          return (
            <DropdownMenuItem
              key={tab.id}
              disabled={!!busyId}
              className="gap-2 text-[13px]"
              onSelect={(event) => {
                event.preventDefault();
                onOpenShortcut?.(tab.id);
              }}
            >
              <span className={cn("inline-flex size-5 items-center justify-center rounded-md", tab.chip, tab.tint)}>
                <Icon className="size-3" aria-hidden />
              </span>
              {opening ? "Opening…" : tab.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
