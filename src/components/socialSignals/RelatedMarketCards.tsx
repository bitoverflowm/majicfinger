"use client";

import { useEffect, useState } from "react";

import { InsightCards, type Insight } from "@/components/spectrumui/blocks/ai-assistants/insight-cards";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type SocialRelatedMarket = {
  venue: "polymarket" | "kalshi";
  question: string;
  eventTitle?: string;
  closeAt?: string | null;
  conditionId?: string | null;
  slug?: string | null;
  ticker?: string | null;
  yesPrice?: number | null;
  noPrice?: number | null;
  volume?: number | null;
  imageUrl?: string | null;
  tokenId?: string | null;
};

type HistoryPoint = { t: number; p: number };

const historyCache = new Map<string, HistoryPoint[]>();

function formatPrice(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}¢`;
}

function formatVolume(value?: number | null) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n === 0) return "$0";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

function formatClose(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function StaticPriceChart({ points }: { points: HistoryPoint[] }) {
  if (points.length < 2) return null;
  const width = 320;
  const height = 140;
  const path = points
    .map((point, index) => {
      const price = Math.max(0, Math.min(1, point.p));
      const x = (index / (points.length - 1)) * width;
      const y = height - price * (height - 16) - 8;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full"
      role="img"
      aria-label="Polymarket price history"
      data-price-history-chart=""
    >
      <path d={path} fill="none" stroke="#2E5CFF" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

async function loadPriceHistory(tokenId: string, signal: AbortSignal) {
  const cached = historyCache.get(tokenId);
  if (cached) return cached;
  const response = await fetch("/api/integrations/polymarket?query=getBatchPricesHistory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markets: [tokenId], interval: "1w" }),
    signal,
  });
  const body = await response.json().catch(() => null);
  const rows = Array.isArray(body?.history?.[tokenId]) ? body.history[tokenId] : [];
  const points = rows
    .map((row: { t?: number; p?: number }) => ({ t: Number(row?.t), p: Number(row?.p) }))
    .filter((row: HistoryPoint) => Number.isFinite(row.t) && Number.isFinite(row.p));
  if (response.ok) historyCache.set(tokenId, points);
  return points;
}

function MarketImageArea({ market }: { market: SocialRelatedMarket }) {
  const tokenId = market.venue === "polymarket" ? String(market.tokenId || "").trim() : "";
  const [points, setPoints] = useState<HistoryPoint[]>(() => (tokenId ? historyCache.get(tokenId) || [] : []));

  useEffect(() => {
    if (!tokenId) {
      setPoints([]);
      return undefined;
    }
    const cached = historyCache.get(tokenId);
    if (cached) {
      setPoints(cached);
      return undefined;
    }
    const controller = new AbortController();
    void loadPriceHistory(tokenId, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setPoints(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPoints([]);
      });
    return () => controller.abort();
  }, [tokenId]);

  const chart = market.venue === "polymarket" && points.length >= 2;

  return (
    <div
      className="relative aspect-[16/9] overflow-hidden bg-muted"
      data-market-image=""
      data-history={chart ? "chart" : "fallback"}
    >
      {chart ? (
        <div className="flex h-full w-full items-center bg-[#f4f7ff] px-2 py-3 dark:bg-slate-900">
          <StaticPriceChart points={points} />
        </div>
      ) : market.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={market.imageUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {market.venue === "polymarket" ? "Polymarket" : "Kalshi"}
        </div>
      )}
    </div>
  );
}

function insightsFor(market: SocialRelatedMarket): Insight[] {
  const venue = market.venue === "polymarket" ? "Polymarket" : "Kalshi";
  return [
    {
      id: "prices",
      label: "Yes / No",
      value: `${formatPrice(market.yesPrice)} / ${formatPrice(market.noPrice)}`,
    },
    {
      id: "close",
      label: "Closes",
      value: formatClose(market.closeAt),
    },
    {
      id: "volume",
      label: "Volume",
      value: formatVolume(market.volume),
    },
    {
      id: "avatar",
      label: "Avatar",
      value: market.venue === "polymarket" ? "Poly" : "Kalshi",
      avatarUrl: market.imageUrl || null,
      avatarFallback: venue.slice(0, 1),
      note: market.eventTitle || market.question,
    },
  ];
}

export function RelatedMarketCard({
  market,
  onExploreMarket,
  onResearchHolder,
  onCompareKalshi,
}: {
  market: SocialRelatedMarket;
  onExploreMarket?: (market: SocialRelatedMarket) => void;
  onResearchHolder?: (market: SocialRelatedMarket) => void;
  onCompareKalshi?: (market: SocialRelatedMarket) => void;
}) {
  const venueLabel = market.venue === "polymarket" ? "Polymarket" : "Kalshi";
  return (
    <Card
      className="w-[18.5rem] shrink-0 overflow-hidden pt-0"
      data-related-market-card=""
      data-venue={market.venue}
    >
      <MarketImageArea market={market} />
      <CardHeader className="gap-1 p-4 pb-2">
        <CardDescription className="text-[11px] font-semibold uppercase tracking-[0.12em]">
          {venueLabel}
        </CardDescription>
        <CardTitle className="text-[15px] leading-snug">{market.question}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-3">
        <InsightCards insights={insightsFor(market)} className="grid-cols-2 sm:grid-cols-2" />
      </CardContent>
      <CardFooter className={cn("flex flex-wrap gap-2 px-4 pb-4")}>
        {market.venue === "polymarket" ? (
          <>
            <Button
              type="button"
              size="sm"
              data-related-action="explore-market"
              onClick={() => onExploreMarket?.(market)}
            >
              Explore Market
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-related-action="research-holder"
              disabled={!market.conditionId}
              onClick={() => onResearchHolder?.(market)}
            >
              Research Holder
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              data-related-action="explore-market"
              disabled={!market.ticker}
              onClick={() => onExploreMarket?.(market)}
            >
              Explore Market
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-related-action="compare-polymarket"
              disabled={!market.ticker}
              onClick={() => onCompareKalshi?.(market)}
            >
              Compare to Polymarket
            </Button>
          </>
        )}
      </CardFooter>
    </Card>
  );
}

export function RelatedMarketStrip({
  markets,
  onExploreMarket,
  onResearchHolder,
  onCompareKalshi,
  className,
}: {
  markets: SocialRelatedMarket[];
  onExploreMarket?: (market: SocialRelatedMarket) => void;
  onResearchHolder?: (market: SocialRelatedMarket) => void;
  onCompareKalshi?: (market: SocialRelatedMarket) => void;
  className?: string;
}) {
  return (
    <div
      className={cn("flex w-max gap-3 pb-1", className)}
      data-related-market-strip=""
    >
      {markets.map((market) => {
        const idLabel = market.venue === "polymarket" ? market.conditionId : market.ticker;
        return (
          <RelatedMarketCard
            key={`${market.venue}-${idLabel}-${market.question}`}
            market={market}
            onExploreMarket={onExploreMarket}
            onResearchHolder={onResearchHolder}
            onCompareKalshi={onCompareKalshi}
          />
        );
      })}
    </div>
  );
}
