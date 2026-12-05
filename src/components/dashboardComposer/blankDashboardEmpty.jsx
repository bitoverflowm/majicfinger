"use client";

import { useState } from "react";
import { BarChart3, Database, Table2, Type } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMyStateV2 } from "@/context/stateContextV2";
import { useUser } from "@/lib/hooks";
import { connectHomeAnySheetHasData } from "@/lib/connectHomePullDestination";
import { isLandingExploreSurface } from "@/lib/landingDemoExplore";
import { launchShellProduct } from "@/lib/projectsShellLaunch";
import { SHELL_PRODUCT_TABS } from "@/components/projects/projectsShellProducts";
import { cn } from "@/lib/utils";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useIntegrationConnect } from "@/components/dashboardComposer/integrationConnectDialog";
import { openKalshiVsPolymarketFastTrackOnBlankCanvas } from "@/components/dashboardComposer/kalshiVsPolymarketFastTrack";
import { WorkspaceStartTabs } from "@/components/dashboardComposer/workspaceStartTabBar";

const CHART_LOCKED_TIP = "Upload or connect data before adding a chart.";
const TEXT_COMING_SOON_TIP = "Coming soon";

/** Same size/pill chrome as terminal shortcuts; black-and-white (filled = dark primary). */
function ActionButton({ icon: Icon, label, onClick, filled, disabled, tip }) {
  const button = (
    <button
      type="button"
      aria-disabled={disabled || undefined}
      disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium shadow-sm transition disabled:opacity-60",
        filled
          ? "border-foreground bg-foreground text-background hover:bg-foreground/90"
          : "border-black/[0.06] bg-muted/60 text-foreground hover:bg-muted dark:border-white/10 dark:bg-white/[0.06]",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <span
        className={cn(
          "inline-flex size-5 items-center justify-center rounded-md",
          filled ? "bg-background/15 text-background" : "bg-foreground/10 text-foreground",
        )}
      >
        <Icon className="size-3" aria-hidden />
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );

  if (!tip) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex cursor-not-allowed">{button}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={8} className="max-w-56 text-xs">
        {tip}
      </TooltipContent>
    </Tooltip>
  );
}

/** Same pill + colored icon chip as Projects product tabs (`ProjectsProductTabs`). */
function ProjectShortcutButton({ tab, label, disabled, onClick }) {
  const Icon = tab.icon;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.06] bg-muted/60 px-2.5 text-[12px] font-medium text-foreground shadow-sm transition hover:bg-muted disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.06]"
    >
      <span className={cn("inline-flex size-5 items-center justify-center rounded-md", tab.chip, tab.tint)}>
        <Icon className="size-3" aria-hidden />
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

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

/** Empty state for a blank dashboard tab. Hidden while a saved dashboard is loading or already has blocks. */
export function BlankDashboardEmpty() {
  const canvas = useWorkspaceCanvas();
  const connect = useIntegrationConnect();
  const ctx = useMyStateV2();
  const user = useUser();
  const userId = user?.userId || "";
  const [busyId, setBusyId] = useState("");
  const canChart = connectHomeAnySheetHasData(ctx?.dataSheets, ctx?.connectedData);

  // Homepage `#demo` explore is a closed loop — never offer freeform Add sheet / Chart / Integration.
  if (ctx?.landingDemo && isLandingExploreSurface(ctx?.landingDemoSurface)) return null;
  if (!canvas?.ready || canvas?.runFeed || (canvas?.blocks || []).length > 0) return null;

  const openProjectShortcut = (id) => {
    if (busyId) return;
    if (id === "kalshi-vs-polymarket") {
      // Blank canvas + opinionated modal — never Connect home / legacy right panel.
      openKalshiVsPolymarketFastTrackOnBlankCanvas(ctx);
      return;
    }
    void openShellProduct({
      id,
      userId,
      onMembershipRequired: (message) => void membershipToast(message),
      setBusyId,
    });
  };

  // Integrations stays on Projects product tabs; blank dashboard only mirrors the product shortcuts.
  const projectShortcuts = SHELL_PRODUCT_TABS.filter((tab) => tab.id !== "integrations");

  return (
    <div className="pointer-events-auto flex min-h-0 flex-1 items-center justify-center px-6 pb-24">
      <div className="w-full max-w-xl rounded-2xl border border-border/70 bg-background text-center shadow-sm dark:bg-background">
        <TooltipProvider delayDuration={200}>
          <div className="flex flex-col">
            {/* Terminals — product shortcuts */}
            <section className="flex flex-col items-center gap-3.5 px-7 pb-7 pt-8 sm:px-9">
              <p className="max-w-md text-balance text-[15px] font-semibold leading-snug tracking-tight text-foreground sm:text-base">
                Move fast by customizing our out-the-box terminals
              </p>
              <div
                role="toolbar"
                aria-label="Project shortcuts"
                className="flex w-full max-w-sm flex-wrap items-center justify-center gap-2"
              >
                {projectShortcuts.map((tab) => {
                  const opening = busyId === tab.id;
                  return (
                    <ProjectShortcutButton
                      key={tab.id}
                      tab={tab}
                      label={opening ? "Opening…" : tab.label}
                      disabled={!!busyId}
                      onClick={() => openProjectShortcut(tab.id)}
                    />
                  );
                })}
              </div>
            </section>

            <div className="mx-7 h-px bg-border/70 sm:mx-9" role="separator" />

            {/* Builder — freeform canvas blocks */}
            <section className="flex flex-col items-center gap-4 px-7 pb-8 pt-7 sm:px-9">
              <p className="max-w-md text-balance text-[15px] font-semibold leading-snug tracking-tight text-foreground sm:text-base">
                Or start building with our powerful primitives
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <ActionButton
                  icon={Table2}
                  label="Add data sheet"
                  filled
                  onClick={() => canvas?.addBlock?.("sheet")}
                />
                <ActionButton
                  icon={Database}
                  label="Integration"
                  onClick={() => connect?.open?.()}
                />
                <ActionButton
                  icon={Type}
                  label="Text"
                  disabled
                  tip={TEXT_COMING_SOON_TIP}
                  onClick={() => canvas?.addBlock?.("text")}
                />
                <ActionButton
                  icon={BarChart3}
                  label="Chart"
                  disabled={!canChart}
                  tip={canChart ? undefined : CHART_LOCKED_TIP}
                  onClick={() => canvas?.addBlock?.("chart")}
                />
              </div>
            </section>
          </div>
        </TooltipProvider>
      </div>
    </div>
  );
}

/**
 * Tab bar over the canvas. A saved dashboard stays visible while it loads.
 * The empty card appears only after we know this tab has no blocks.
 */
export function WorkspaceTabsLayer({ viewing, navChromeExpanded, connectHome }) {
  const canvas = useWorkspaceCanvas();
  const connect = useIntegrationConnect();
  const ctx = useMyStateV2();
  const landingDemo = !!ctx?.landingDemo;
  const surface = ctx?.landingDemoSurface;
  const exploreDemo = landingDemo && isLandingExploreSurface(surface);
  const tabs = Array.isArray(ctx?.workspaceStartTabs) ? ctx.workspaceStartTabs : [];
  const active = tabs.find((tab) => tab.id === ctx?.activeWorkspaceStartTabId);
  // Landing demo: the canvas is always the home view; the picker floats over it from dashBody.
  const landingCanvas = landingDemo && viewing === "connectDataHome";
  const landingConnect = landingCanvas && !!connect?.inlineOpen;
  // Empty tab bar must stay on the blank-canvas surface — never legacy Connect home guides.
  const emptyTabsForceCanvas = !landingDemo && tabs.length === 0;
  const canvasTab = viewing === "welcome" || landingCanvas || emptyTabsForceCanvas;
  // A terminal tab is empty only until its panels are laid out, unless the user cleared it.
  const terminalLayingOut = !!active?.terminal && !active.terminalLayout?.edited;
  // Explore guests never see the blank-dashboard create card (Add sheet / Chart / Integration).
  const showEmpty =
    !exploreDemo &&
    canvasTab &&
    !landingConnect &&
    !terminalLayingOut &&
    !!canvas?.ready &&
    !(canvas?.blocks || []).length &&
    !canvas?.runFeed;
  const cover = !canvasTab;
  const openTabs = () => ctx?.setViewing?.("welcome");

  // Markets / Holders: self-contained terminal on the canvas — no WorkspaceTabsLayer chrome.
  if (exploreDemo && (surface === "markets" || surface === "holders")) return null;
  // Historical / Present: layer only when a recipe spawned multiple content tabs; never empty chrome.
  if (exploreDemo && (surface === "historical" || surface === "present") && tabs.length <= 1) return null;

  return (
    <div
      className={cn(
        "flex min-h-0 -my-1 flex-col",
        cover
          ? cn(
              "bg-background",
              landingDemo ? "flex-1" : navChromeExpanded ? "h-svh" : "h-[calc(100svh-3.5rem)]",
            )
          : "pointer-events-none absolute inset-0 z-30",
      )}
    >
      {landingConnect ? null : (
        <div className={cover ? undefined : "pointer-events-auto"}>
          <WorkspaceStartTabs tabsActive={viewing === "welcome"} onOpenTabs={openTabs} />
        </div>
      )}
      {canvasTab ? showEmpty ? <BlankDashboardEmpty /> : null : connectHome}
    </div>
  );
}
