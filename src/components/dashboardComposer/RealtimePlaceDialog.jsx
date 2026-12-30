"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { VIEWPORT_OVERLAY_Z_CLASS } from "@/components/dashboardComposer/viewportOverlayLayers";
import { cn } from "@/lib/utils";

/**
 * After Place: pick Realtime vs Static per feed that supports a live pull.
 *
 * @param {{
 *   open: boolean,
 *   onOpenChange?: (open: boolean) => void,
 *   feeds?: Array<{ id: string, label: string, wantLive?: boolean }>,
 *   onApply?: (choices: Record<string, boolean>) => void,
 *   chart?: boolean,
 * }} props
 */
export function RealtimePlaceDialog({ open, onOpenChange, feeds = [], onApply, chart = false }) {
  const list = useMemo(
    () => (Array.isArray(feeds) ? feeds.filter((feed) => feed?.id) : []),
    [feeds],
  );
  const [liveById, setLiveById] = useState(() => Object.fromEntries(list.map((f) => [f.id, f.wantLive !== false])));

  useEffect(() => {
    if (!open) return;
    setLiveById(Object.fromEntries(list.map((f) => [f.id, f.wantLive !== false])));
  }, [open, list]);

  const count = list.length;
  const title = chart
    ? count === 1
      ? "This feed can stream live"
      : `These ${count} feeds can stream live`
    : count === 1
      ? "This 1 data source has real time feeds"
      : `These ${count} data sources have real time feeds`;

  const allLive = count > 0 && list.every((f) => liveById[f.id] !== false);
  const allStatic = count > 0 && list.every((f) => liveById[f.id] === false);

  const setAll = (wantLive) => {
    setLiveById(Object.fromEntries(list.map((f) => [f.id, wantLive])));
  };

  const bulkButtonClass = (pressed) =>
    cn(
      "inline-flex h-8 items-center rounded-md border px-2.5 text-[12px] font-medium transition-colors",
      pressed
        ? "border-[#0d99ff]/40 bg-[#0d99ff]/10 text-[#0d99ff]"
        : "border-border/70 bg-background text-foreground hover:bg-muted/50",
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // Above IntegrationConnectDialog (z-[560]) / FeatureTip (z-[580]) so Place
        // can still show this after connect.close() races or residual overlays.
        overlayClassName={cn(chart ? "z-[920]" : VIEWPORT_OVERLAY_Z_CLASS, "bg-black/40")}
        className={cn(
          chart ? "z-[920]" : VIEWPORT_OVERLAY_Z_CLASS,
          "max-w-md gap-0 overflow-hidden p-0 sm:rounded-2xl",
        )}
        data-chart-live-prompt={chart ? "" : undefined}
      >
        <DialogHeader className="space-y-1 border-b border-border/70 px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">{title}</DialogTitle>
          <DialogDescription className="text-[12px] leading-snug text-muted-foreground">
            {chart
              ? "Choose the live feed to keep the chart updating, or a snapshot of this pull."
              : "Choose Realtime to keep each feed updating, or Static for a snapshot of what was just placed."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[min(50vh,22rem)] space-y-1 overflow-y-auto px-5 py-3">
          {list.map((feed) => {
            const on = liveById[feed.id] !== false;
            return (
              <div
                key={feed.id}
                className="flex items-center gap-3 rounded-lg border border-border/60 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-foreground">{feed.label}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{on ? (chart ? "Live feed" : "Realtime") : "Snapshot"}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={cn(
                      "text-[11px] font-medium",
                      on ? "text-muted-foreground" : "text-foreground",
                    )}
                  >
                    {chart ? "Snapshot" : "Static"}
                  </span>
                  <Switch
                    size="sm"
                    checked={on}
                    aria-label={`${feed.label}: ${on ? (chart ? "Live feed" : "Realtime") : "Snapshot"}`}
                    onCheckedChange={(checked) => {
                      setLiveById((prev) => ({ ...prev, [feed.id]: Boolean(checked) }));
                    }}
                  />
                  <span
                    className={cn(
                      "text-[11px] font-medium",
                      on ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {chart ? "Live feed" : "Realtime"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/50 px-5 py-2.5">
          <button
            type="button"
            aria-pressed={allLive}
            onClick={() => setAll(true)}
            className={bulkButtonClass(allLive)}
          >
            {chart ? "Live feed for all" : "Turn on real time for all"}
          </button>
          <button
            type="button"
            aria-pressed={allStatic}
            onClick={() => setAll(false)}
            className={bulkButtonClass(allStatic)}
          >
            Snapshot for all
          </button>
        </div>

        <DialogFooter className="border-t border-border/70 px-5 py-3 sm:justify-end">
          <button
            type="button"
            onClick={() => onOpenChange?.(false)}
            className="inline-flex h-9 items-center rounded-lg border border-border/70 px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const choices = Object.fromEntries(list.map((f) => [f.id, liveById[f.id] !== false]));
              onApply?.(choices);
            }}
            className="inline-flex h-9 items-center rounded-lg bg-foreground px-3.5 text-[13px] font-semibold text-background transition-colors hover:bg-foreground/90"
          >
            Apply
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
