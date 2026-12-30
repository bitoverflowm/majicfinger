"use client";

import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useJarvis } from "./JarvisContext";

/**
 * @param {{ className?: string, compact?: boolean }} [props]
 */
export function JarvisEntryButton({ className = "", compact = false } = {}) {
  const jarvis = useJarvis();
  if (!jarvis?.enabled) return null;

  return (
    <button
      type="button"
      data-jarvis-entry="true"
      onClick={() => jarvis.toggle()}
      aria-pressed={jarvis.open}
      aria-label={jarvis.open ? "Close Jarvis" : "Open Jarvis"}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-md text-[13px] font-medium text-foreground",
        "hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/10",
        compact ? "size-8" : "h-8 px-2.5",
        className,
      )}
    >
      <Sparkles className="size-3.5 text-[#E63946]" aria-hidden />
      {compact ? null : <span>Jarvis</span>}
      {jarvis.wakeState && jarvis.wakeState !== "disabled" ? (
        <span
          data-jarvis-wake-state={jarvis.wakeState}
          className="sr-only"
        >
          {jarvis.wakeLabel}
        </span>
      ) : null}
    </button>
  );
}
