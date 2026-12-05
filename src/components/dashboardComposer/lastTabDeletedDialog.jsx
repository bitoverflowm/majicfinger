"use client";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * After the last workspace tab is deleted: delete the whole project, or start a fresh blank tab.
 * Does not route into the legacy Connect home start screen.
 */
export function LastTabDeletedDialog({
  open,
  busy = false,
  onDeleteProject,
  onNewTab,
}) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent
        className="max-w-md gap-0 overflow-hidden p-0 sm:rounded-2xl"
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          if (!busy) onNewTab?.();
        }}
      >
        <AlertDialogHeader className="space-y-1 border-b border-border/70 px-5 py-4 text-left">
          <AlertDialogTitle className="text-[15px] font-semibold tracking-tight">
            No tabs left
          </AlertDialogTitle>
          <AlertDialogDescription className="text-[13px] leading-snug text-muted-foreground">
            You deleted all tabs in this project. Delete this project too, or start a fresh tab?
          </AlertDialogDescription>
        </AlertDialogHeader>

        <AlertDialogFooter className="flex-col gap-2 border-t border-border/70 px-5 py-3 sm:flex-col sm:space-x-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => onNewTab?.()}
            className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-foreground px-3.5 text-[13px] font-semibold text-background transition-colors hover:bg-foreground/90 disabled:opacity-60"
          >
            New tab
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDeleteProject?.()}
            className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-red-600/30 bg-red-600 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          >
            {busy ? "Deleting…" : "Delete project"}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
