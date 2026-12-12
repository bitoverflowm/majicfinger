"use client";

/**
 * Related → Connect query step: MatchStep-style stats card for a preselected market.
 * No search — market is already chosen from the Related panel.
 */

import { useEffect, useMemo, useState } from "react";
import {
  CrossVenueMarketSummaryCard,
  crossVenueSummaryMarketFromParts,
} from "@/components/dashboardComposer/crossVenueMarketSummaryCard";
import { resolveSummaryForVenue } from "@/components/dashboardComposer/resolveCrossVenueSummary";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const KALSHI_GREEN = "#28CC95";
const POLYMARKET_BLUE = "#2E5CFF";

/**
 * @param {{
 *   venue: "kalshi" | "polymarket",
 *   pick: Record<string, unknown> | null | undefined,
 *   className?: string,
 *   compact?: boolean,
 * }} props
 */
export function RelatedMarketStatsPane({ venue, pick, className, compact = false }) {
  const seed = useMemo(() => {
    if (!pick || typeof pick !== "object") return null;
    if (venue === "kalshi") {
      return {
        ticker: pick.ticker || String(pick.id || "").replace(/^market:/i, ""),
        title: pick.title || pick.label,
        yesSubtitle: pick.yesSubtitle || pick.yes_sub_title,
        eventTitle: pick.eventTitle || pick.event_title,
        eventTicker: pick.eventTicker || pick.event_ticker,
        ...pick,
      };
    }
    return {
      ...pick,
      conditionId: pick.conditionId || pick.condition_id,
      title: pick.title || pick.question || pick.label,
      slug: pick.slug,
      tokenIds: pick.tokenIds || pick.clobTokenIds,
      outcomes: pick.outcomes,
    };
  }, [pick, venue]);

  const [summaryMarket, setSummaryMarket] = useState(() =>
    seed ? crossVenueSummaryMarketFromParts({ venue, ...(venue === "kalshi" ? { kalshiMeta: seed } : { polyPick: seed }) }) : null,
  );
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(Boolean(seed));

  useEffect(() => {
    if (!seed) {
      setSummaryMarket(null);
      setLive(false);
      setLoading(false);
      return undefined;
    }
    const base = crossVenueSummaryMarketFromParts({
      venue,
      ...(venue === "kalshi" ? { kalshiMeta: seed } : { polyPick: seed }),
    });
    setSummaryMarket(base);
    setLive(false);
    setLoading(true);
    const ac = new AbortController();
    (async () => {
      try {
        const next = await resolveSummaryForVenue(venue, seed, ac.signal);
        if (ac.signal.aborted) return;
        if (next.market) setSummaryMarket(next.market);
        setLive(next.live);
      } catch (err) {
        if (err?.name === "AbortError") return;
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [seed, venue]);

  const accent = venue === "kalshi" ? KALSHI_GREEN : POLYMARKET_BLUE;
  const label = venue === "kalshi" ? "Kalshi selection" : "Polymarket selection";

  return (
    <section
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-background",
        compact ? "" : "shadow-sm",
        className,
      )}
    >
      <p className="px-4 pt-3 text-[10px] font-semibold uppercase tracking-wide" style={{ color: accent }}>
        {label}
      </p>
      {summaryMarket ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CrossVenueMarketSummaryCard market={summaryMarket} live={live} bare />
          {loading ? (
            <div className="grid grid-cols-2 gap-2 px-3 pb-3" aria-hidden>
              <Skeleton className="h-14 rounded-lg" />
              <Skeleton className="h-14 rounded-lg" />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2 px-4 py-6">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
          </div>
        </div>
      )}
    </section>
  );
}
