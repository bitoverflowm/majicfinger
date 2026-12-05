"use client";

import { Copy, RefreshCw } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Tab ⋮ Duplicate — choose Exact copy or Rerun for other markets.
 */
export function DuplicateTabDialog({
  open,
  onOpenChange,
  tabName = "Tab",
  summaryLines = [],
  canRerun = false,
  rerunDisabledReason = "",
  choice = "exact",
  onChoiceChange,
  onConfirm,
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 overflow-hidden p-0 sm:rounded-2xl">
        <DialogHeader className="space-y-1 border-b border-border/70 px-5 py-4 pr-12 text-left">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">
            Duplicate tab
          </DialogTitle>
          <DialogDescription className="text-[12px] leading-snug text-muted-foreground">
            {tabName ? `Choose how to copy “${tabName}”.` : "Choose how to copy this tab."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              On this tab
            </p>
            <ul className="mt-2 space-y-1 text-[13px] text-foreground">
              {(summaryLines.length ? summaryLines : ["Empty tab"]).map((line) => (
                <li key={line} className="flex gap-2">
                  <span className="mt-[7px] size-1 shrink-0 rounded-full bg-muted-foreground/70" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2" role="radiogroup" aria-label="Duplicate mode">
            <button
              type="button"
              role="radio"
              aria-checked={choice === "exact"}
              onClick={() => onChoiceChange?.("exact")}
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors",
                choice === "exact"
                  ? "border-foreground/25 bg-muted/40"
                  : "border-border/70 hover:bg-muted/30",
              )}
            >
              <Copy className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">Exact copy</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">
                  Clone this tab’s contents into a new tab (deep copy).
                </span>
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={choice === "rerun"}
              aria-disabled={!canRerun}
              disabled={!canRerun}
              onClick={() => {
                if (!canRerun) return;
                onChoiceChange?.("rerun");
              }}
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors",
                !canRerun && "cursor-not-allowed opacity-55",
                canRerun && choice === "rerun"
                  ? "border-foreground/25 bg-muted/40"
                  : canRerun
                    ? "border-border/70 hover:bg-muted/30"
                    : "border-border/50",
              )}
            >
              <RefreshCw className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">
                  Rerun for other markets
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">
                  {canRerun
                    ? "Open Kalshi vs Polymarket search for a new tab; after approve, rebuild the same structure and bring Function sheets with remapped formulas."
                    : rerunDisabledReason ||
                      "No matched-market recipe on this tab to rerun."}
                </span>
              </span>
            </button>
          </div>
        </div>

        <DialogFooter className="border-t border-border/70 px-5 py-3 sm:justify-between">
          <button
            type="button"
            onClick={() => onOpenChange?.(false)}
            className="inline-flex h-9 items-center rounded-lg border border-border/70 px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm?.(choice)}
            className="inline-flex h-9 items-center rounded-lg bg-foreground px-3.5 text-[13px] font-semibold text-background transition-colors hover:bg-foreground/90"
          >
            {choice === "rerun" ? "Continue" : "Duplicate"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
