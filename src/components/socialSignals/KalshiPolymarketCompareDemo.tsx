"use client";

import dynamic from "next/dynamic";

import { HubPolymarketKalshiCompareDemoSkeleton } from "@/components/hubs/polymarketLiveDemo/HubPolymarketKalshiCompareDemoSkeleton";
import { HubPolymarketLiveDemoProvider } from "@/components/hubs/polymarketLiveDemo/HubPolymarketLiveDemoSelection";
import { CompareLiveDashboardPopout } from "@/components/hubs/polymarketLiveDemo/compareLiveDashboard/CompareLiveDashboardPopout";
import { CompareLiveDashboardProvider } from "@/components/hubs/polymarketLiveDemo/compareLiveDashboard/CompareLiveDashboardContext";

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
          <HubPolymarketKalshiCompareDemo key={seed?.ticker || "browse"} initialKalshi={seed || null} />
          <CompareLiveDashboardPopout />
        </CompareLiveDashboardProvider>
      </HubPolymarketLiveDemoProvider>
    </div>
  );
}
