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

function summaryFromSeed(venue, seed) {
  if (!seed) return null;
  return crossVenueSummaryMarketFromParts({
    venue,
    ...(venue === "kalshi" ? { kalshiMeta: seed } : { polyPick: seed }),
  });
}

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
  // Derive a card immediately from the pick so a late-arriving pick never paints the
  // empty-skeleton branch while resolve is in flight (useState init alone misses that).
  const seedMarket = useMemo(() => summaryFromSeed(venue, seed), [seed, venue]);

  const [summaryMarket, setSummaryMarket] = useState(() => seedMarket);
  const [live, setLive] = useState(false);
  const [loading, setLoading] = useState(Boolean(seed));

  useEffect(() => {
    if (!seedKey) {
      setSummaryMarket(null);
      setLive(false);
      setLoading(false);
      return undefined;
    }

    const current = relatedStatsSeedFromPick(venue, pick);
    if (!current) {
      setSummaryMarket(null);
      setLive(false);
      setLoading(false);
      return undefined;
    }

    const base = summaryFromSeed(venue, current);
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
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seedKey is the stable identity
  }, [seedKey, venue]);

  const readyRowSig =
    pick?.status === "ready" && Array.isArray(pick.rows) && pick.rows[0] && typeof pick.rows[0] === "object"
      ? String(pick.rows[0].ticker || pick.rows[0].conditionId || pick.rows[0].last_price_dollars || "ready")
      : "";

  useEffect(() => {
    if (!seedKey || !readyRowSig) return;
    const hydrated = relatedStatsSeedFromPick(venue, pick);
    if (!hydrated) return;
    setSummaryMarket(summaryFromSeed(venue, hydrated));
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readyRowSig captures row identity
  }, [seedKey, venue, readyRowSig]);

  const accent = venue === "kalshi" ? KALSHI_GREEN : POLYMARKET_BLUE;
  const label = venue === "kalshi" ? "Kalshi selection" : "Polymarket selection";
  // Prefer resolved/hydrated market; fall back to seed-derived card so we never show
  // the empty skeleton while a Related pick is present.
  const displayMarket = summaryMarket || seedMarket;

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
      {displayMarket ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CrossVenueMarketSummaryCard market={displayMarket} live={live} bare />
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
