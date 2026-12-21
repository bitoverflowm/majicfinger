"use client";

import { MarketStatsCard } from "@/components/dashboardComposer/recipes/polymarketMarketSearch";
import { LiveDot } from "@/components/terminals/holder/liveDot";
import { cn } from "@/lib/utils";
import {
  marketFromSummarySheet,
  marketStatsMetaFromSummary,
} from "@/components/dashboardComposer/crossVenueMarketSummaryData";

export {
  CROSS_VENUE_SUMMARY_COLUMNS,
  crossVenueSummaryMarketFromParts,
  marketFromSummarySheet,
  marketStatsMetaFromSummary,
  summaryRowFromMarket,
} from "@/components/dashboardComposer/crossVenueMarketSummaryData";

function lastTradeClock(ms) {
  return ms
    ? new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })
    : "";
}

/**
 * Markets Terminal market-summary card (Live/last trade + MarketStatsCard).
 * Same visual language as holder `MarketStatsPanel` — do not invent a parallel layout.
 * `headerOnly` keeps title / venue / slug and hides price-volume stats (e.g. until an outcome is picked).
 */
export function CrossVenueMarketSummaryCard({ market, live = false, className, bare = true, headerOnly = false }) {
  const meta = marketStatsMetaFromSummary(market);
  if (!meta) return null;
  const lastTradeMs = meta.lastTradeSec ? meta.lastTradeSec * 1000 : null;

  return (
    <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", className)}>
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pr-4">
        <LiveDot
          on={live && !meta.closed}
          label={meta.closed ? "Market closed" : live ? "Live" : "Snapshot"}
        />
        {!headerOnly && lastTradeMs ? (
          <span className="text-[11px] text-muted-foreground">Last trade {lastTradeClock(lastTradeMs)}</span>
        ) : null}
      </div>
      <MarketStatsCard meta={meta} bare={bare} headerOnly={headerOnly} />
    </div>
  );
}

/** Sheet body: Markets Terminal card instead of Glide. */
export function CrossVenueMarketSummarySheetBody({ sheet }) {
  const market = marketFromSummarySheet(sheet);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <CrossVenueMarketSummaryCard market={market} live={false} bare />
    </div>
  );
}
