"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";

import { HubPolymarketKalshiCompareDemoSkeleton } from "@/components/hubs/polymarketLiveDemo/HubPolymarketKalshiCompareDemoSkeleton";
import { HubPolymarketLiveDemoProvider } from "@/components/hubs/polymarketLiveDemo/HubPolymarketLiveDemoSelection";
import { CompareLiveDashboardSession } from "@/components/hubs/polymarketLiveDemo/compareLiveDashboard/CompareLiveDashboardSession";
import {
  CompareLiveDashboardProvider,
  useCompareLiveDashboard,
} from "@/components/hubs/polymarketLiveDemo/compareLiveDashboard/CompareLiveDashboardContext";
import { normalizeChartEmbedSlug } from "@/lib/chartEmbedSlug";
import { useUser } from "@/lib/hooks";

export type KalshiCompareSeed = {
  ticker: string;
  title: string;
  eventTitle?: string;
  seriesTicker?: string;
  lastPriceDollars?: number | null;
  volume24h?: number | null;
  closeTime?: string | null;
  imageUrl?: string;
};

const HubPolymarketKalshiCompareDemo = dynamic(
  () =>
    import("@/components/hubs/polymarketLiveDemo/HubPolymarketKalshiCompareDemo").then(
      (mod) => mod.HubPolymarketKalshiCompareDemo,
    ),
  {
    ssr: false,
    loading: () => <HubPolymarketKalshiCompareDemoSkeleton />,
  },
);

function CompareDemoSurface({ seed }: { seed?: KalshiCompareSeed | null }) {
  const { open, closeDashboard, landing } = useCompareLiveDashboard();
  const user = useUser();
  const username =
    String((user as { user_name?: string } | null)?.user_name || "")
      .trim()
      .replace(/^@/, "") || "you";
  const pair = landing.pair;
  const handleUrl = useMemo(() => {
    const slug =
      normalizeChartEmbedSlug(pair?.kalshiTitle || pair?.polyTitle || "") ||
      "kalshi-vs-polymarket";
    return `lycheedata.com/${username}/${slug}`;
  }, [pair?.kalshiTitle, pair?.polyTitle, username]);

  return (
    <>
      <div className={open ? "hidden" : undefined} hidden={open}>
        <HubPolymarketKalshiCompareDemo key={seed?.ticker || "browse"} initialKalshi={seed || null} />
      </div>
      {open ? (
        <div
          className="flex min-h-[max(32rem,min(88svh,58rem))] flex-col gap-3"
          data-compare-live-dashboard=""
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Live Kalshi vs Polymarket dashboard</p>
              <p className="truncate text-xs text-muted-foreground">
                {pair
                  ? `${pair.kalshiTitle} vs ${pair.polyTitle}`
                  : "Your selected markets, loaded in this demo."}
              </p>
            </div>
            <button
              type="button"
              onClick={closeDashboard}
              className="inline-flex h-8 items-center rounded-md border border-border/70 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted/40"
            >
              Back to comparison
            </button>
          </div>
          <CompareLiveDashboardSession
            initialPair={pair}
            handleUrl={handleUrl}
            onUpgrade={() => undefined}
            className="min-h-[32rem] flex-1"
          />
        </div>
      ) : null}
    </>
  );
}

/**
 * Existing Kalshi vs Polymarket comparison, kept inside the homepage demo.
 * Market selection, scored matches, charts, and the live dashboard stay on this tab.
 */
export function KalshiPolymarketCompareDemo({ seed }: { seed?: KalshiCompareSeed | null }) {
  return (
    <div
      className="min-h-[max(32rem,min(88svh,58rem))] w-full overflow-auto bg-background px-3 py-4 sm:px-5"
      data-kalshi-polymarket-compare=""
    >
      <HubPolymarketLiveDemoProvider>
        <CompareLiveDashboardProvider>
          <CompareDemoSurface seed={seed} />
        </CompareLiveDashboardProvider>
      </HubPolymarketLiveDemoProvider>
    </div>
  );
}
