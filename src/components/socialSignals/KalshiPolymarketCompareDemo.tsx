"use client";

import { useMemo, useState, type ComponentType } from "react";
import dynamic from "next/dynamic";

import type { ComparePlacePayload } from "@/components/socialSignals/CompareDemoTradeBoard";
import { CompareDemoTradeBoard } from "@/components/socialSignals/CompareDemoTradeBoard";

export type KalshiCompareSeed = {
  venue?: "kalshi" | "polymarket";
  ticker?: string;
  conditionId?: string;
  slug?: string;
  title: string;
  eventTitle?: string;
  seriesTicker?: string;
  tags?: string[];
  lastPriceDollars?: number | null;
  volume24h?: number | null;
  closeTime?: string | null;
  imageUrl?: string;
};

type FastTrackDialogProps = {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  embedded?: boolean;
  initialMarket?: Record<string, unknown> | null;
  onPlace?: ((payload: ComparePlacePayload) => void) | null;
};

const KalshiVsPolymarketFastTrackDialog = dynamic(
  () =>
    import("@/components/dashboardComposer/kalshiVsPolymarketFastTrack").then(
      (mod) => mod.KalshiVsPolymarketFastTrackDialog as ComponentType<FastTrackDialogProps>,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[32rem] items-center justify-center text-sm text-muted-foreground">
        Loading market explore
      </div>
    ),
  },
);

function seedMarket(seed: KalshiCompareSeed) {
  if (seed.venue === "polymarket") {
    return {
      venue: "polymarket" as const,
      conditionId: seed.conditionId,
      venueMarketId: seed.conditionId,
      slug: seed.slug,
      question: seed.title,
      title: seed.title,
      eventTitle: seed.eventTitle,
      tags: seed.tags,
      volume24h: seed.volume24h ?? null,
      volume: seed.volume24h ?? null,
      closeTime: seed.closeTime || null,
      imageUrl: seed.imageUrl,
      icon: seed.imageUrl,
      prices: seed.lastPriceDollars != null ? [seed.lastPriceDollars] : undefined,
    };
  }
  return {
    venue: "kalshi" as const,
    ticker: seed.ticker,
    venueMarketId: seed.ticker,
    question: seed.title,
    title: seed.title,
    eventTitle: seed.eventTitle,
    seriesTicker: seed.seriesTicker,
    tags: seed.tags,
    volume24h: seed.volume24h ?? null,
    volume: seed.volume24h ?? null,
    closeTime: seed.closeTime || null,
    imageUrl: seed.imageUrl,
    icon: seed.imageUrl,
    prices: seed.lastPriceDollars != null ? [seed.lastPriceDollars] : undefined,
  };
}

/**
 * Dashboard Kalshi vs Polymarket flow, kept inside the homepage demo.
 * Explore, match, resolution rules, and trades stay on this tab.
 */
export function KalshiPolymarketCompareDemo({ seed }: { seed?: KalshiCompareSeed | null }) {
  const [place, setPlace] = useState<ComparePlacePayload | null>(null);
  const initialMarket = useMemo(() => {
    if (!seed) return null;
    if (seed.venue === "polymarket" && seed.conditionId) return seedMarket(seed);
    if (seed.ticker) return seedMarket(seed);
    return null;
  }, [seed]);

  return (
    <div
      className="min-h-[max(32rem,min(88svh,58rem))] w-full overflow-auto bg-background px-3 py-4 sm:px-5"
      data-kalshi-polymarket-compare=""
      data-compare-entry={seed?.ticker ? "social-signals" : "explore"}
    >
      {place ? (
        <div className="flex flex-col gap-3" data-compare-live-dashboard="">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Kalshi vs Polymarket dashboard</p>
              <p className="truncate text-xs text-muted-foreground">
                Side-by-side market summaries, trade charts, and trades.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPlace(null)}
              className="inline-flex h-8 items-center rounded-md border border-border/70 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted/40"
            >
              Back to comparison
            </button>
          </div>
          <CompareDemoTradeBoard place={place} />
        </div>
      ) : (
        <KalshiVsPolymarketFastTrackDialog
          key={seed?.ticker || seed?.conditionId || "explore"}
          open
          embedded
          initialMarket={initialMarket}
          onPlace={(payload: ComparePlacePayload) => setPlace(payload)}
        />
      )}
    </div>
  );
}
