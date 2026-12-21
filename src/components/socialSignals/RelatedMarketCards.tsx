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
  contractLabel?: string | null;
  groupItemTitle?: string | null;
  yesSubTitle?: string | null;
  eventId?: string | null;
  closeAt?: string | null;
  conditionId?: string | null;
  slug?: string | null;
  ticker?: string | null;
  seriesTicker?: string | null;
  seriesId?: string | null;
  seriesSlug?: string | null;
  seriesTitle?: string | null;
  seriesFrequency?: string | null;
  openAt?: string | null;
  tradingStatus?: string | null;
  acceptingOrders?: boolean;
  resolutionStatus?: string | null;
  resolutionConfirmed?: boolean;
  result?: string | null;
  yesPrice?: number | null;
  noPrice?: number | null;
  volume?: number | null;
  volume24h?: number | null;
  liquidity?: number | null;
  openInterest?: number | null;
  bestBid?: number | null;
  bestAsk?: number | null;
  change24h?: number | null;
  imageUrl?: string | null;
  tokenId?: string | null;
  noTokenId?: string | null;
  tags?: unknown;
  outcomes?: string[] | null;
  closed?: boolean;
  eventTicker?: string | null;
};

type HistoryPoint = { t: number; p: number };
type HistorySeries = { yes: HistoryPoint[]; no: HistoryPoint[] };

const historyCache = new Map<string, HistorySeries>();

const YES_STROKE = "#2E5CFF";
const NO_STROKE = "#E11D48";
const KALSHI_STROKE = "#28CC95";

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

function normalizePrice(value: number) {
  if (!Number.isFinite(value)) return null;
  const price = value > 1 && value <= 100 ? value / 100 : value;
  if (price < 0 || price > 1) return null;
  return price;
}

function priceBounds(points: HistoryPoint[]) {
  const prices = points
    .map((point) => normalizePrice(point.p))
    .filter((price): price is number => price != null);
  if (!prices.length) return { lo: 0, hi: 1 };
  let lo = Math.min(...prices);
  let hi = Math.max(...prices);
  const span = Math.max(hi - lo, 0.04);
  const pad = span * 0.12;
  lo = Math.max(0, lo - pad);
  hi = Math.min(1, hi + pad);
  if (hi - lo < 0.04) {
    const mid = (hi + lo) / 2;
    lo = Math.max(0, mid - 0.02);
    hi = Math.min(1, lo + 0.04);
  }
  return { lo, hi };
}

function seriesPath(
  points: HistoryPoint[],
  width: number,
  height: number,
  minT: number,
  maxT: number,
  lo: number,
  hi: number,
) {
  if (points.length < 2) return "";
  const spanT = Math.max(1, maxT - minT);
  const spanP = Math.max(0.0001, hi - lo);
  return points
    .map((point, index) => {
      const price = normalizePrice(point.p) ?? lo;
      const x = ((point.t - minT) / spanT) * width;
      const y = height - ((price - lo) / spanP) * (height - 10) - 5;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

function StaticPriceChart({
  yes,
  no,
  label,
  yesStroke,
}: {
  yes: HistoryPoint[];
  no: HistoryPoint[];
  label: string;
  yesStroke: string;
}) {
  if (yes.length < 2 && no.length < 2) return null;
  const width = 320;
  const height = 168;
  const times = [...yes, ...no].map((point) => point.t);
  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const { lo, hi } = priceBounds([...yes, ...no]);
  const outcomes = [yes.length >= 2 ? "yes" : "", no.length >= 2 ? "no" : ""].filter(Boolean).join(",");
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full"
      role="img"
      aria-label={label}
      data-price-history-chart=""
      data-outcome-lines={outcomes}
    >
      {yes.length >= 2 ? (
        <path
          d={seriesPath(yes, width, height, minT, maxT, lo, hi)}
          fill="none"
          stroke={yesStroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          data-outcome-line="yes"
        />
      ) : null}
      {no.length >= 2 ? (
        <path
          d={seriesPath(no, width, height, minT, maxT, lo, hi)}
          fill="none"
          stroke={NO_STROKE}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          data-outcome-line="no"
        />
      ) : null}
    </svg>
  );
}

function readHistoryRows(body: { history?: Record<string, unknown> } | null, tokenId: string) {
  const rows = Array.isArray(body?.history?.[tokenId]) ? body.history[tokenId] : [];
  return rows
    .map((row: { t?: number; p?: number }) => ({ t: Number(row?.t), p: Number(row?.p) }))
    .filter((row: HistoryPoint) => Number.isFinite(row.t) && Number.isFinite(row.p))
    .sort((a: HistoryPoint, b: HistoryPoint) => a.t - b.t);
}

async function loadPolymarketHistory(yesTokenId: string, noTokenId: string, signal: AbortSignal) {
  const key = `poly:${yesTokenId}:${noTokenId}:max`;
  const cached = historyCache.get(key);
  if (cached) return cached;
  const markets = noTokenId && noTokenId !== yesTokenId ? [yesTokenId, noTokenId] : [yesTokenId];
  const response = await fetch("/api/integrations/polymarket?query=getBatchPricesHistory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markets, interval: "max" }),
    signal,
  });
  const body = await response.json().catch(() => null);
  const series = {
    yes: readHistoryRows(body, yesTokenId),
    no: markets.length > 1 ? readHistoryRows(body, noTokenId) : [],
  };
  if (response.ok) historyCache.set(key, series);
  return series;
}

function candleClose(candle: Record<string, unknown>, key: "price" | "yes_bid" | "yes_ask" | "no" | "no_bid" | "no_ask") {
  const dist = candle[key];
  if (!dist || typeof dist !== "object") return null;
  const raw = (dist as { close_dollars?: unknown }).close_dollars;
  if (raw == null || raw === "") return null;
  return normalizePrice(Number(raw));
}

function kalshiOutcomePrice(candle: Record<string, unknown>, side: "yes" | "no") {
  const trade = side === "yes" ? candleClose(candle, "price") : null;
  if (trade != null) return trade;
  const bid = candleClose(candle, side === "yes" ? "yes_bid" : "no_bid");
  const ask = candleClose(candle, side === "yes" ? "yes_ask" : "no_ask");
  if (bid != null && ask != null) return (bid + ask) / 2;
  return bid ?? ask;
}

function complementPrice(price: number | null) {
  if (price == null) return null;
  return Math.max(0, Math.round((1 - price) * 10000) / 10000);
}

async function loadKalshiHistory(ticker: string, signal: AbortSignal) {
  const key = `kalshi:${ticker}:max`;
  const cached = historyCache.get(key);
  if (cached) return cached;
  const end = Math.floor(Date.now() / 1000);
  // Hourly candles, out to Kalshi's 5000-candle window, so the line covers the
  // available history instead of only the last 30 days.
  const start = end - 5000 * 60 * 60;
  const params = new URLSearchParams({
    market_tickers: ticker,
    start_ts: String(start),
    end_ts: String(end),
    period_interval: "60",
    per_ticker: "1",
  });
  const response = await fetch(`/api/integrations/kalshi-live/markets/candlesticks?${params}`, {
    credentials: "same-origin",
    signal,
  });
  const body = await response.json().catch(() => null);
  const markets = Array.isArray(body?.markets) ? body.markets : [];
  const group =
    markets.find(
      (row: { market_ticker?: string }) => String(row?.market_ticker || "").toUpperCase() === ticker.toUpperCase(),
    ) || markets[0];
  const candles = Array.isArray(group?.candlesticks) ? group.candlesticks : [];
  const yes: HistoryPoint[] = [];
  const no: HistoryPoint[] = [];
  for (const candle of candles) {
    if (!candle || typeof candle !== "object") continue;
    const row = candle as Record<string, unknown>;
    const t = Number(row.end_period_ts);
    if (!Number.isFinite(t)) continue;
    const yesPrice = kalshiOutcomePrice(row, "yes");
    const noRaw = row.no_price_dollars ?? row.no_price;
    const quotedNo =
      kalshiOutcomePrice(row, "no") ??
      (noRaw == null || noRaw === "" ? null : normalizePrice(Number(noRaw)));
    const noPrice = quotedNo ?? complementPrice(yesPrice);
    if (yesPrice != null) yes.push({ t, p: yesPrice });
    if (noPrice != null) no.push({ t, p: noPrice });
  }
  const series = { yes, no };
  if (response.ok) historyCache.set(key, series);
  return series;
}

function MarketImageArea({
  market,
  compact = false,
  lineColor,
}: {
  market: SocialRelatedMarket;
  compact?: boolean;
  lineColor?: string;
}) {
  const yesTokenId = market.venue === "polymarket" ? String(market.tokenId || "").trim() : "";
  const noTokenId = market.venue === "polymarket" ? String(market.noTokenId || "").trim() : "";
  const ticker = market.venue === "kalshi" ? String(market.ticker || "").trim() : "";
  const cacheKey =
    market.venue === "polymarket" && yesTokenId
      ? `poly:${yesTokenId}:${noTokenId}:max`
      : ticker
        ? `kalshi:${ticker}:max`
        : "";
  const [series, setSeries] = useState<HistorySeries>(() => (cacheKey ? historyCache.get(cacheKey) || { yes: [], no: [] } : { yes: [], no: [] }));

  useEffect(() => {
    if (!cacheKey) {
      setSeries({ yes: [], no: [] });
      return undefined;
    }
    const cached = historyCache.get(cacheKey);
    if (cached) {
      setSeries(cached);
      return undefined;
    }
    const controller = new AbortController();
    const load =
      market.venue === "polymarket"
        ? loadPolymarketHistory(yesTokenId, noTokenId, controller.signal)
        : loadKalshiHistory(ticker, controller.signal);
    void load
      .then((next) => {
        if (!controller.signal.aborted) setSeries(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSeries({ yes: [], no: [] });
      });
    return () => controller.abort();
  }, [cacheKey, market.venue, noTokenId, ticker, yesTokenId]);

  const chart = series.yes.length >= 2 || series.no.length >= 2;

  return (
    <div
      className={cn("relative overflow-hidden bg-muted", compact ? "h-[4.5rem]" : "h-40")}
      data-market-image=""
      data-history={chart ? "chart" : "fallback"}
      data-sparkline={compact && chart ? "" : undefined}
    >
      {chart ? (
        <div className="relative flex h-full w-full items-stretch bg-[#f4f7ff] px-1.5 py-1.5 dark:bg-slate-900">
          <StaticPriceChart
            yes={series.yes}
            no={series.no}
            label={market.venue === "polymarket" ? "Polymarket price history" : "Kalshi price history"}
            yesStroke={lineColor || (market.venue === "polymarket" ? YES_STROKE : KALSHI_STROKE)}
          />
          <div className="pointer-events-none absolute bottom-1.5 left-2 flex gap-2 text-[9px] font-medium uppercase tracking-wide">
            {series.yes.length >= 2 ? (
              <span style={{ color: lineColor || (market.venue === "polymarket" ? YES_STROKE : KALSHI_STROKE) }}>Yes</span>
            ) : null}
            {series.no.length >= 2 ? <span style={{ color: NO_STROKE }}>No</span> : null}
          </div>
        </div>
      ) : compact ? (
        <div className="flex h-full items-center px-3 text-[11px] text-muted-foreground" data-missing-chart="">
          Price history unavailable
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
  ];
}

export function RelatedMarketCard({
  market,
  compact = false,
  lineColor,
  onExploreMarket,
  onResearchHolder,
  onCompareKalshi,
}: {
  market: SocialRelatedMarket;
  compact?: boolean;
  lineColor?: string;
  onExploreMarket?: (market: SocialRelatedMarket) => void;
  onResearchHolder?: (market: SocialRelatedMarket) => void;
  onCompareKalshi?: (market: SocialRelatedMarket) => void;
}) {
  const venueLabel = market.venue === "polymarket" ? "Polymarket" : "Kalshi";
  return (
    <Card
      className={cn(
        "flex h-auto flex-col overflow-hidden pt-0",
        compact ? "w-full min-w-0" : "w-[18.5rem] shrink-0",
      )}
      data-related-market-card=""
      data-venue={market.venue}
      data-ticker={market.ticker || market.conditionId || undefined}
    >
      <MarketImageArea market={market} compact={compact} lineColor={lineColor} />
      <CardHeader className="gap-0.5 p-3 pb-1.5">
        <CardDescription className="text-[10px] font-semibold uppercase tracking-[0.12em]">
          {venueLabel}
        </CardDescription>
        <CardTitle className="line-clamp-2 text-[13px] leading-snug">{market.question}</CardTitle>
      </CardHeader>
      <CardContent className="px-3 pb-2">
        <InsightCards compact insights={insightsFor(market)} className="grid-cols-2 sm:grid-cols-2" />
      </CardContent>
      <CardFooter className={cn("mt-auto flex w-full flex-wrap items-center justify-center gap-1.5 px-3 pb-3")}>
        {market.venue === "polymarket" ? (
          <>
            <Button
              type="button"
              size="sm"
              className="h-6 rounded px-2 text-[10px]"
              data-related-action="explore-market"
              onClick={() => onExploreMarket?.(market)}
            >
              Explore Market
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 rounded px-2 text-[10px]"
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
              className="h-6 rounded px-2 text-[10px]"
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
              className="h-6 rounded px-2 text-[10px]"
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
      className={cn("flex h-full w-max items-stretch gap-3", className)}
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
