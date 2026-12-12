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
import {
  relatedStatsSeedFromPick,
  relatedStatsSeedKey,
} from "@/components/dashboardComposer/relatedMarketStatsSeed";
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
  const seedKey = useMemo(() => relatedStatsSeedKey(venue, pick), [pick, venue]);
  const seed = useMemo(() => relatedStatsSeedFromPick(venue, pick), [pick, venue]);

  const [summaryMarket, setSummaryMarket] = useState(() =>
    seed ? crossVenueSummaryMarketFromParts({ venue, ...(venue === "kalshi" ? { kalshiMeta: seed } : { polyPick: seed }) }) : null,
  );
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(Boolean(seed));

  useEffect(() => {
    if (!seedKey) {
      setSummaryMarket(null);
      setLive(false);
      setLoading(false);
      return undefined;
    }

    // Rebuild from current pick inside the effect so status/rows can hydrate the
    // card without changing seedKey / aborting a successful resolve.
    const current = relatedStatsSeedFromPick(venue, pick);
    if (!current) {
      setSummaryMarket(null);
      setLive(false);
      setLoading(false);
      return undefined;
    }

    const base = crossVenueSummaryMarketFromParts({
      venue,
      ...(venue === "kalshi" ? { kalshiMeta: current } : { polyPick: current }),
    });
    setSummaryMarket(base);
    setLive(false);
    setLoading(true);

    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      try {
        const next = await resolveSummaryForVenue(venue, current, ac.signal);
        if (cancelled) return;
        if (next.market) setSummaryMarket(next.market);
        setLive(next.live);
      } catch (err) {
        if (err?.name === "AbortError" || cancelled) return;
      } finally {
        // Always clear for this run when it is still the active one. Aborted
        // runs must not leave the pane stuck on skeleton after a 200 that
        // lost the race to addLivePick's pick update.
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      ac.abort();
    };
    // seedKey is the stable identity; pick is read for latest rows hydration.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: ignore status/rows identity churn
  }, [seedKey, venue]);

  // When Connect finishes loading the market row, merge stats without restarting
  // the resolve (seedKey unchanged) so the card fills even if resolve was aborted.
  const readyRowSig =
    pick?.status === "ready" && Array.isArray(pick.rows) && pick.rows[0] && typeof pick.rows[0] === "object"
      ? String(pick.rows[0].ticker || pick.rows[0].conditionId || pick.rows[0].last_price_dollars || "ready")
      : "";

  useEffect(() => {
    if (!seedKey || !readyRowSig) return;
    const hydrated = relatedStatsSeedFromPick(venue, pick);
    if (!hydrated) return;
    setSummaryMarket(
      crossVenueSummaryMarketFromParts({
        venue,
        ...(venue === "kalshi" ? { kalshiMeta: hydrated } : { polyPick: hydrated }),
      }),
    );
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readyRowSig captures row identity
  }, [seedKey, venue, readyRowSig]);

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
