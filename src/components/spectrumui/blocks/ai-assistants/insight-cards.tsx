"use client";

import { Sparkles, TrendingDown, TrendingUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const KEYFRAMES = `
@keyframes su-grow { from { opacity: 0.4; transform: scaleY(0.2) } to { opacity: 1; transform: none } }
`;

export interface Insight {
  id: string;
  label: string;
  value: string;
  change?: number;
  spark?: number[];
  note?: string;
  /** Market avatar shown in the value slot when the stat is the market image. */
  avatarUrl?: string | null;
  avatarFallback?: string;
  /** Venue badge shown alone, with no stat label. */
  badge?: string;
}

export type InsightCardsVariant = "Grid" | "Row";

export interface InsightCardsProps {
  insights: Insight[];
  variant?: InsightCardsVariant;
  className?: string;
  compact?: boolean;
}

export function InsightCards({ insights, variant = "Grid", className, compact = false }: InsightCardsProps) {
  return (
    <div
      className={cn(
        "w-full",
        compact ? "gap-1.5" : "gap-2.5",
        variant === "Grid" ? "grid sm:grid-cols-2" : "flex flex-col",
        className,
      )}
    >
      <style>{KEYFRAMES}</style>
      {insights.map((insight) => {
        const positive = (insight.change ?? 0) >= 0;
        return (
          <div
            key={insight.id}
            className={cn(
              "rounded-xl border border-black/[0.07] bg-white transition-[border-color] duration-150 hover:border-black/[0.14] dark:border-white/[0.08] dark:bg-[#0B0B0D] dark:hover:border-white/[0.16]",
              compact ? "rounded-lg p-1.5" : "p-3.5",
            )}
          >
            {insight.badge ? (
              <div className="flex min-h-8 items-center">
                <Badge
                  variant="secondary"
                  className={cn(
                    "font-semibold",
                    insight.badge === "Kalshi"
                      ? "bg-[#28CC95]/15 text-[#0f7a58] dark:bg-[#28CC95]/20 dark:text-[#7dEEC4]"
                      : "bg-[#2E5CFF]/12 text-[#2E5CFF] dark:bg-[#2E5CFF]/20 dark:text-[#9db4ff]",
                    compact ? "px-2 py-0 text-[10px]" : undefined,
                  )}
                  data-venue-badge={insight.badge}
                >
                  {insight.badge}
                </Badge>
              </div>
            ) : (
            <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className={cn("truncate font-medium text-neutral-500 dark:text-neutral-400", compact ? "text-[10px]" : "text-[11.5px]")}>
                  {insight.label}
                </p>
                {insight.avatarUrl || insight.avatarFallback ? (
                  <span className={cn("flex items-center", compact ? "mt-0.5 gap-1.5" : "mt-1 gap-2")}>
                    {insight.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={insight.avatarUrl}
                        alt=""
                        className={cn("shrink-0 rounded-full object-cover", compact ? "size-5" : "size-8")}
                      />
                    ) : (
                      <span className={cn(
                        "flex shrink-0 items-center justify-center rounded-full bg-neutral-900 font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900",
                        compact ? "size-5 text-[9px]" : "size-8 text-[11px]",
                      )}>
                        {insight.avatarFallback}
                      </span>
                    )}
                    <span className={cn(
                      "truncate font-mono font-medium tabular-nums tracking-[-0.5px] text-neutral-900 dark:text-neutral-50",
                      compact ? "text-[11px]" : "text-[14px]",
                    )}>
                      {insight.value}
                    </span>
                  </span>
                ) : (
                  <p className={cn(
                    "whitespace-nowrap font-mono font-medium tabular-nums tracking-[-0.5px] text-neutral-900 dark:text-neutral-50",
                    compact ? "mt-0.5 text-[12px]" : "mt-1 text-[15px]",
                  )}>
                    {insight.value}
                  </p>
                )}
              </div>
              {insight.spark && insight.spark.length > 0 ? (
                <span aria-hidden className="flex h-8 items-end gap-[2px]">
                  {insight.spark.map((point, index) => (
                    <span
                      key={index}
                      className={cn(
                        "w-[3px] origin-bottom rounded-sm transition-[height] duration-500 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] motion-safe:animate-[su-grow_400ms_cubic-bezier(0.23,1,0.32,1)_both]",
                        index === insight.spark!.length - 1
                          ? "bg-neutral-900 dark:bg-neutral-100"
                          : "bg-black/[0.12] dark:bg-white/[0.16]",
                      )}
                      style={{
                        height: `${Math.max(12, Math.min(100, point))}%`,
                        animationDelay: `${index * 30}ms`,
                      }}
                    />
                  ))}
                </span>
              ) : null}
            </div>

            {insight.change !== undefined ? (
              <p
                className={cn(
                  "mt-1.5 flex items-center gap-1 font-mono text-[10.5px] tabular-nums",
                  positive
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-red-600/90 dark:text-red-400/90",
                )}
              >
                {positive ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
                {positive ? "+" : ""}
                {insight.change}%
              </p>
            ) : null}

            {insight.note && !compact ? (
              <p className="mt-2 flex items-start gap-1.5 border-t border-black/[0.05] pt-2 text-[11.5px] leading-[1.5] text-neutral-500 dark:border-white/[0.06] dark:text-neutral-400">
                <Sparkles className="mt-0.5 size-3 shrink-0 text-neutral-400 dark:text-neutral-500" />
                <span className="line-clamp-2">{insight.note}</span>
              </p>
            ) : null}
            </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default InsightCards;
