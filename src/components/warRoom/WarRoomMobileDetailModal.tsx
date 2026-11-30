"use client";

import { useEffect, useState } from "react";
import { Drawer } from "vaul";

import { cn } from "@/lib/utils";

import "./war-room-mobile-sheet.css";

import {
  WarRoomDetailCard,
  type WarRoomDetailTarget,
  type WarRoomNavigateRequest,
} from "./WarRoomDetailCard";
import type { ActivityRow } from "./ActivityPane";
import type { MarketRow } from "./MarketsPane";
import { useWarRoomTheme } from "./useWarRoomTheme";

/** Peek: chart + trades visible above the fold. Full: edge-to-edge viewport. */
const SNAP_PEEK = 0.58;
const SNAP_FULL = 1;
const SNAP_POINTS = [SNAP_PEEK, SNAP_FULL] as const;

function targetKey(target: WarRoomDetailTarget | null) {
  if (!target) return "";
  if (target.kind === "market") return `market:${target.market.id}`;
  if (target.kind === "trade") return `trade:${target.activity.id}`;
  return `news:${target.activity.id}`;
}

/**
 * Compact homepage War Room: market/news/trade detail as a viewport-fixed sheet
 * instead of swapping away from the globe.
 *
 * Two snap heights — swipe up from peek to full pane; slow swipe down shrinks;
 * a hard / fast swipe down dismisses.
 */
export function WarRoomMobileDetailModal({
  open,
  target,
  activityFeed,
  onOpenChange,
  onNavigate,
  onSelectRelatedMarket,
  onSelectActivity,
}: {
  open: boolean;
  target: WarRoomDetailTarget | null;
  activityFeed?: ActivityRow[];
  onOpenChange: (open: boolean) => void;
  onNavigate?: (request: WarRoomNavigateRequest) => void;
  onSelectRelatedMarket?: (market: MarketRow) => void;
  onSelectActivity?: (row: ActivityRow) => void;
}) {
  const { dark } = useWarRoomTheme();
  const [snap, setSnap] = useState<number | string | null>(SNAP_PEEK);
  const key = targetKey(target);
  const atFull = snap === SNAP_FULL;

  useEffect(() => {
    if (open) setSnap(SNAP_PEEK);
  }, [open, key]);

  if (!open || !target) return null;

  return (
    <Drawer.Root
      open
      onOpenChange={(next) => {
        if (!next) onOpenChange(false);
      }}
      snapPoints={[...SNAP_POINTS]}
      activeSnapPoint={snap}
      setActiveSnapPoint={setSnap}
      fadeFromIndex={0}
      shouldScaleBackground={false}
      dismissible
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[70] bg-black/55" />
        <Drawer.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed inset-x-0 bottom-0 z-[70] flex h-full max-h-[100dvh] flex-col overflow-hidden border border-b-0 outline-none",
            atFull ? "rounded-none" : "rounded-t-2xl",
            "shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.55)]",
            dark ? "border-white/10 bg-[#07090f] text-slate-100" : "border-border bg-background text-foreground",
          )}
        >
          <Drawer.Title className="sr-only">Market details</Drawer.Title>
          <Drawer.Description className="sr-only">
            Market price, recent news, and trades for the selected ping. Drag up for the full pane, or down to
            shrink or close.
          </Drawer.Description>

          <div
            className={cn(
              "flex shrink-0 flex-col items-center",
              atFull ? "gap-0.5 pb-0.5 pt-1" : "gap-1.5 pb-1 pt-1.5",
            )}
          >
            <Drawer.Handle
              /* At full height, skip tap-to-cycle so a tap doesn’t dismiss — swipe down instead. */
              preventCycle={atFull}
              className="mx-auto !h-1 !w-10 !bg-white/20"
            />
            {!atFull ? (
              <p
                className={cn(
                  "text-[10px] uppercase tracking-wide",
                  dark ? "text-slate-500" : "text-muted-foreground",
                )}
                aria-hidden
              >
                Swipe up for full view
              </p>
            ) : null}
          </div>

          <div
            className={cn(
              "min-h-0 flex-1 overflow-hidden",
              /* Peek: lock body scroll so an upward drag expands the sheet instead of scrolling. */
              !atFull && "[&_[data-war-room-detail-scroll]]:overflow-hidden",
            )}
            data-war-room-theme={dark ? "dark" : "light"}
          >
            <WarRoomDetailCard
              open={open}
              target={target}
              activityFeed={activityFeed}
              onOpenChange={onOpenChange}
              onNavigate={onNavigate}
              onSelectRelatedMarket={onSelectRelatedMarket}
              onSelectActivity={onSelectActivity}
              sheet
            />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
