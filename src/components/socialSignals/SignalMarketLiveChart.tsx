"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Liveline } from "liveline";

import type { SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";
import { ChartOverlayLayer } from "@/components/socialSignals/ChartOverlayLayer";
import type { OverlayMarker } from "@/components/socialSignals/useChartOverlays";
import { Skeleton } from "@/components/ui/skeleton";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { openPolymarketMarketFeed } from "@/lib/polymarketLive/openPolymarketMarketSocket";
import { LIVELINE_PAD } from "@/lib/socialSignals/livelineProjection";

/** Same surfaces as the Social Signals popup card. */
export const POPUP_CARD_SURFACE = {
  light: "#f7f4ef",
  dark: "#161310",
} as const;

type LivePoint = { time: number; value: number };

/** Requested popup line color. Liveline only parses hex/rgb, so the stroke uses the sRGB equivalent. */
export const POPUP_CHART_LINE_OKLCH = "oklch(65.6% 0.241 354.308)";
export const POPUP_CHART_LINE = "#f6339a";

function asProb(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n < 0 || n > 1) return null;
  return n;
}

function mapHistory(points: { t: number; p: number }[]): LivePoint[] {
  return points
    .map((point) => {
      const value = asProb(point.p);
      if (value == null || !Number.isFinite(point.t)) return null;
      return { time: point.t > 1e12 ? point.t / 1000 : point.t, value };
    })
    .filter(Boolean)
    .sort((a, b) => a!.time - b!.time) as LivePoint[];
}

function windowForData(data: readonly LivePoint[]): number {
  if (data.length < 2) return 3600;
  let oldest = Number.POSITIVE_INFINITY;
  let newest = Number.NEGATIVE_INFINITY;
  for (const point of data) {
    if (!Number.isFinite(point.time)) continue;
    if (point.time < oldest) oldest = point.time;
    if (point.time > newest) newest = point.time;
  }
  if (!Number.isFinite(oldest) || !Number.isFinite(newest)) return 3600;
  const now = Date.now() / 1000;
  const coverOldest = Math.max(60, now - oldest);
  const spanSecs = Math.max(60, newest - oldest);
  return Math.ceil(Math.max(spanSecs, coverOldest) * 1.08) + 12;
}

function formatAxisTime(t: number, windowSecs: number) {
  const d = new Date(t * 1000);
  if (!Number.isFinite(d.getTime())) return "—";
  if (windowSecs >= 7 * 24 * 3600) {
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  if (windowSecs >= 24 * 3600) {
    return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${h}:${m}`;
}

function formatProb(value: number) {
  const p = asProb(value);
  if (p == null) return "—";
  return `${Math.round(p * 100)}¢`;
}

async function loadPolymarketHistory(yesTokenId: string, signal: AbortSignal): Promise<LivePoint[]> {
  const response = await fetch("/api/integrations/polymarket?query=getBatchPricesHistory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markets: [yesTokenId], interval: "max" }),
    signal,
  });
  const body = await response.json().catch(() => null);
  const rows = Array.isArray(body?.history?.[yesTokenId]) ? body.history[yesTokenId] : [];
  return mapHistory(
    rows.map((row: { t?: number; p?: number }) => ({ t: Number(row?.t), p: Number(row?.p) })),
  );
}

function candleClose(candle: Record<string, unknown>, key: "price" | "yes_bid" | "yes_ask") {
  const dist = candle[key];
  if (!dist || typeof dist !== "object") return null;
  const raw = (dist as { close_dollars?: unknown }).close_dollars;
  if (raw == null || raw === "") return null;
  return asProb(Number(raw));
}

async function loadKalshiHistory(ticker: string, signal: AbortSignal): Promise<LivePoint[]> {
  const end = Math.floor(Date.now() / 1000);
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
  const points: LivePoint[] = [];
  for (const candle of candles) {
    if (!candle || typeof candle !== "object") continue;
    const row = candle as Record<string, unknown>;
    const t = Number(row.end_period_ts);
    const price = candleClose(row, "price");
    const bid = candleClose(row, "yes_bid");
    const ask = candleClose(row, "yes_ask");
    const value = price ?? (bid != null && ask != null ? (bid + ask) / 2 : bid ?? ask);
    if (!Number.isFinite(t) || value == null) continue;
    points.push({ time: t, value });
  }
  return points.sort((a, b) => a.time - b.time);
}

async function fetchKalshiRecentTrades(ticker: string, signal: AbortSignal) {
  const res = await fetch(
    `/api/integrations/kalshi-live/markets/trades?${new URLSearchParams({ ticker, limit: "100" })}`,
    { credentials: "same-origin", signal },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return [] as LivePoint[];
  const rows = Array.isArray(body?.trades) ? body.trades : [];
  return rows
    .map((row: Record<string, unknown>) => {
      const price = asProb(row.yes_price_dollars ?? row.yes_price ?? row.price);
      const rawTime = row.created_time || row.ts || row.timestamp;
      const ms = rawTime ? new Date(String(rawTime)).getTime() : NaN;
      if (price == null || !Number.isFinite(ms)) return null;
      return { time: ms / 1000, value: price };
    })
    .filter(Boolean)
    .sort((a: LivePoint, b: LivePoint) => a.time - b.time) as LivePoint[];
}

function mergeLive(seed: LivePoint[], extra: LivePoint[]) {
  if (!extra.length) return seed;
  const lastSeed = seed[seed.length - 1]?.time ?? 0;
  const tail = extra.filter((point) => point.time >= lastSeed);
  const merged = [...seed];
  for (const point of tail) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last.time - point.time) < 1 && last.value === point.value) continue;
    merged.push(point);
  }
  return merged.length > 12_000 ? merged.slice(merged.length - 12_000) : merged;
}

function outcomePrice(price: number | null, outcome: "yes" | "no") {
  if (price == null || !Number.isFinite(price)) return null;
  return outcome === "no" ? Math.max(0, Math.min(1, 1 - price)) : price;
}

const COMPARE_SERIES_COLORS = ["#3aa0ff", "#e0a100", "#2fbf71", "#8b7cf6", "#ff7a45"];

function marketSeriesId(market: SocialRelatedMarket) {
  return market.venue === "kalshi"
    ? `kalshi:${String(market.ticker || "").trim()}`
    : `polymarket:${String(market.conditionId || market.tokenId || "").trim()}`;
}

function marketSeriesLabel(market: SocialRelatedMarket) {
  const label = String(market.contractLabel || market.question || market.ticker || "Market").trim();
  return label.length > 28 ? `${label.slice(0, 27)}…` : label;
}

async function loadMarketHistory(market: SocialRelatedMarket, outcome: "yes" | "no", signal: AbortSignal): Promise<LivePoint[]> {
  const yesTokenId = market.venue === "polymarket" ? String(market.tokenId || "").trim() : "";
  const noTokenId = market.venue === "polymarket" ? String(market.noTokenId || "").trim() : "";
  const tokenId = outcome === "no" && noTokenId ? noTokenId : yesTokenId;
  const invertSeries = outcome === "no" && !(market.venue === "polymarket" && noTokenId);
  let points: LivePoint[] = [];
  if (market.venue === "polymarket" && tokenId) points = await loadPolymarketHistory(tokenId, signal);
  else if (market.venue === "kalshi" && market.ticker) points = await loadKalshiHistory(String(market.ticker).trim(), signal);
  if (!invertSeries) return points;
  return points.map((point) => ({ ...point, value: Math.max(0, Math.min(1, 1 - point.value)) }));
}

export function SignalMarketLiveChart({
  market,
  compareMarkets = [],
  outcome = "yes",
  liveEnabled = true,
  onLivePrice,
  onVisibleWindow,
  overlays,
  onInspectTrader,
  onResearchHolder,
}: {
  market: SocialRelatedMarket;
  compareMarkets?: SocialRelatedMarket[];
  outcome?: "yes" | "no";
  liveEnabled?: boolean;
  onLivePrice?: (price: number | null) => void;
  onVisibleWindow?: (window: { startMs: number; endMs: number; viewWindow: number }) => void;
  overlays?: OverlayMarker[];
  onInspectTrader?: (traderId: number, name: string) => void;
  onResearchHolder?: () => void;
}) {
  const [points, setPoints] = useState<LivePoint[]>([]);
  const [loading, setLoading] = useState(true);
  const seedPrice = outcome === "no" ? market.noPrice ?? outcomePrice(market.yesPrice ?? null, "no") : market.yesPrice ?? null;
  const [livePrice, setLivePrice] = useState<number | null>(seedPrice);
  const pointsRef = useRef<LivePoint[]>([]);
  const onLivePriceRef = useRef(onLivePrice);
  onLivePriceRef.current = onLivePrice;

  const yesTokenId = market.venue === "polymarket" ? String(market.tokenId || "").trim() : "";
  const noTokenId = market.venue === "polymarket" ? String(market.noTokenId || "").trim() : "";
  const tokenId = outcome === "no" && noTokenId ? noTokenId : yesTokenId;
  const invertSeries = outcome === "no" && !(market.venue === "polymarket" && noTokenId);
  const ticker = market.venue === "kalshi" ? String(market.ticker || "").trim() : "";

  useEffect(() => {
    onLivePriceRef.current?.(livePrice);
  }, [livePrice]);

  useEffect(() => {
    const abort = new AbortController();
    let closeSocket: (() => void) | null = null;
    let pollTimer: number | null = null;
    setPoints([]);
    pointsRef.current = [];
    setLivePrice(seedPrice);
    setLoading(true);

    const paint = (next: LivePoint[]) => {
      const shown = invertSeries ? next.map((point) => ({ ...point, value: Math.max(0, Math.min(1, 1 - point.value)) })) : next;
      pointsRef.current = shown;
      setPoints(shown);
      const last = shown[shown.length - 1]?.value;
      if (last != null) setLivePrice(last);
      setLoading(false);
    };

    if (market.venue === "polymarket" && tokenId) {
      (async () => {
        try {
          const seed = await loadPolymarketHistory(tokenId, abort.signal);
          if (abort.signal.aborted) return;
          paint(seed);
          if (!liveEnabled) return;
          closeSocket = openPolymarketMarketFeed({
            assetIds: [tokenId],
            onTrade: (trade: { asset_id?: string; price?: number; timestamp?: number }) => {
              if (String(trade.asset_id || "") && String(trade.asset_id) !== tokenId) return;
              const raw = asProb(trade.price);
              const price = invertSeries ? outcomePrice(raw, "no") : raw;
              if (price == null) return;
              const at = Number(trade.timestamp) || Date.now();
              const now = at > 1e12 ? at / 1000 : at;
              const next = mergeLive(pointsRef.current, [{ time: now, value: price }]);
              pointsRef.current = next;
              setPoints(next);
              setLivePrice(price);
            },
            onQuote: (quote: { asset_id?: string; mid?: number; price?: number }) => {
              if (String(quote.asset_id || "") && String(quote.asset_id) !== tokenId) return;
              const raw = asProb(quote.mid ?? quote.price);
              const price = invertSeries ? outcomePrice(raw, "no") : raw;
              if (price == null) return;
              setLivePrice(price);
            },
          });
        } catch {
          if (!abort.signal.aborted) setLoading(false);
        }
      })();
      return () => {
        abort.abort();
        closeSocket?.();
      };
    }

    if (market.venue === "kalshi" && ticker) {
      (async () => {
        try {
          const seed = await loadKalshiHistory(ticker, abort.signal);
          if (abort.signal.aborted) return;
          paint(seed);
          if (!liveEnabled) return;
          const pullTrades = async () => {
            const trades = await fetchKalshiRecentTrades(ticker, abort.signal);
            if (abort.signal.aborted || !trades.length) return;
            const shown = invertSeries
              ? trades.map((point) => ({ ...point, value: Math.max(0, Math.min(1, 1 - point.value)) }))
              : trades;
            const next = mergeLive(pointsRef.current, shown);
            pointsRef.current = next;
            setPoints(next);
            const last = next[next.length - 1]?.value;
            if (last != null) setLivePrice(last);
          };
          try {
            await pullTrades();
          } catch {
            /* keep candle history */
          }
          pollTimer = window.setInterval(() => {
            pullTrades().catch(() => {});
          }, 4000);
        } catch {
          if (!abort.signal.aborted) setLoading(false);
        }
      })();
      return () => {
        abort.abort();
        if (pollTimer != null) window.clearInterval(pollTimer);
      };
    }

    setLoading(false);
    return () => abort.abort();
  }, [invertSeries, liveEnabled, market.noPrice, market.venue, market.yesPrice, outcome, seedPrice, ticker, tokenId]);

  const dark = useHtmlDarkClass();
  const chartData = useMemo(() => points, [points]);
  const value = livePrice ?? chartData[chartData.length - 1]?.value ?? 0;
  const compareKey = compareMarkets.map((row) => marketSeriesId(row)).join("|");
  const [compareSeries, setCompareSeries] = useState<Record<string, LivePoint[]>>({});
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(() => new Set());
  const primarySeriesId = marketSeriesId(market);
  const livelineHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHiddenSeries(new Set());
  }, [primarySeriesId, compareKey]);

  const visibleOverlays = useMemo(() => {
    if (!overlays?.length) return [];
    return overlays
      .map((marker) => {
        if (marker.layer === "whales") {
          const conditionId = String(marker.detail?.conditionId || "").trim();
          return { ...marker, seriesId: conditionId ? `polymarket:${conditionId}` : primarySeriesId };
        }
        return { ...marker, seriesId: marker.seriesId || primarySeriesId };
      })
      .filter((marker) => !marker.seriesId || !hiddenSeries.has(marker.seriesId));
  }, [overlays, hiddenSeries, primarySeriesId]);

  useEffect(() => {
    const abort = new AbortController();
    setCompareSeries({});
    if (!compareMarkets.length) return () => abort.abort();
    void Promise.all(
      compareMarkets.map(async (row) => {
        try {
          const history = await loadMarketHistory(row, outcome, abort.signal);
          return [marketSeriesId(row), history] as const;
        } catch {
          return [marketSeriesId(row), []] as const;
        }
      }),
    ).then((rows) => {
      if (abort.signal.aborted) return;
      setCompareSeries(Object.fromEntries(rows));
    });
    return () => abort.abort();
  }, [compareKey, compareMarkets, outcome]);

  const viewWindow = windowForData([...chartData, ...Object.values(compareSeries).flat()]);
  const chartSeries = useMemo(() => {
    if (!compareMarkets.length || !chartData.length) return undefined;
    return [
      {
        id: marketSeriesId(market),
        data: chartData,
        value,
        color: POPUP_CHART_LINE,
        label: marketSeriesLabel(market),
      },
      ...compareMarkets.map((row, index) => {
        const data = compareSeries[marketSeriesId(row)] || [];
        return {
          id: marketSeriesId(row),
          data,
          value: data[data.length - 1]?.value ?? 0,
          color: COMPARE_SERIES_COLORS[index % COMPARE_SERIES_COLORS.length],
          label: marketSeriesLabel(row),
        };
      }),
    ];
  }, [chartData, compareMarkets, compareSeries, market, value]);
  const seriesPills = useMemo(() => {
    if (!chartSeries?.length) return [];
    return chartSeries.map((row) => ({
      id: row.id,
      label: row.label || row.id,
      color: row.color,
    }));
  }, [chartSeries]);
  useLayoutEffect(() => {
    const host = livelineHostRef.current;
    if (!host || seriesPills.length < 2) return undefined;
    const hideLegend = () => {
      for (const child of host.children) {
        if (!(child instanceof HTMLElement)) continue;
        if (child.hasAttribute("data-chart-overlays") || child.hasAttribute("data-popup-chart-skeleton")) continue;
        if (child.querySelector("canvas")) continue;
        if (child.querySelector("button")) child.style.display = "none";
      }
    };
    hideLegend();
    const observer = new MutationObserver(hideLegend);
    observer.observe(host, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [seriesPills.length, chartData.length, loading]);
  const color = POPUP_CHART_LINE;
  const surface = dark ? POPUP_CARD_SURFACE.dark : POPUP_CARD_SURFACE.light;
  const onVisibleWindowRef = useRef(onVisibleWindow);
  onVisibleWindowRef.current = onVisibleWindow;
  const publishedWindowRef = useRef("");

  useEffect(() => {
    publishedWindowRef.current = "";
  }, [market.venue, tokenId, ticker]);

  useEffect(() => {
    if (loading || !chartData.length || publishedWindowRef.current) return;
    // Publish once the history for this market has loaded. Later live ticks
    // must not move the overlay window or abort an in-flight news lookup.
    publishedWindowRef.current = "ready";
    const endMs = Date.now();
    onVisibleWindowRef.current?.({
      startMs: endMs - viewWindow * 1000,
      endMs,
      viewWindow,
    });
  }, [loading, chartData.length, viewWindow, market.venue, tokenId, ticker]);

  return (
    <div
      className="absolute inset-0 flex flex-col overflow-hidden bg-[#f7f4ef] dark:bg-[#161310]"
      data-popup-chart=""
      data-chart-venue={market.venue}
      data-chart-live={chartData.length ? "true" : "false"}
      data-chart-series-count={String(1 + compareMarkets.length)}
      data-chart-compare-ready={
        compareMarkets.length === 0 || compareMarkets.every((row) => (compareSeries[marketSeriesId(row)] || []).length > 1)
          ? "true"
          : "false"
      }
      data-chart-live-refresh={liveEnabled ? "true" : "false"}
      data-chart-outcome={outcome}
      data-chart-loading={loading && !chartData.length ? "true" : "false"}
      data-chart-surface={surface}
      data-chart-line={POPUP_CHART_LINE_OKLCH}
      data-chart-degen="true"
    >
      {seriesPills.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5 px-2 pt-2" data-popup-hit-pills="">
          {seriesPills.map((pill) => {
            const hidden = hiddenSeries.has(pill.id);
            return (
              <button
                key={pill.id}
                type="button"
                className="inline-flex items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 py-0.5 text-[11px] font-medium text-[#1c1916] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8]"
                style={{ opacity: hidden ? 0.45 : 1, borderColor: hidden ? undefined : pill.color }}
                data-popup-hit-pill={pill.id}
                aria-pressed={!hidden}
                onClick={() => {
                  const host = livelineHostRef.current;
                  const button = [...(host?.querySelectorAll("button") || [])].find(
                    (el) => !el.closest("[data-chart-overlays]") && (el.textContent || "").replace(/\s+/g, " ").trim() === pill.label,
                  );
                  button?.click();
                }}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <div ref={livelineHostRef} className="relative min-h-0 flex-1" data-popup-liveline="">
        {loading && !chartData.length ? (
          <Skeleton
            className="absolute inset-0 rounded-none bg-[#e4ddd4] dark:bg-[#2a2622]"
            data-popup-chart-skeleton=""
          />
        ) : (
          <Liveline
            data={chartData}
            value={value}
            series={chartSeries}
            theme={dark ? "dark" : "light"}
            color={color}
            momentum
            degen
            window={viewWindow}
            scrub
            badge
            badgeVariant="default"
            loading={false}
            emptyText="Price history unavailable"
            formatValue={formatProb}
            formatTime={(t) => formatAxisTime(t, viewWindow)}
            padding={LIVELINE_PAD}
            onSeriesToggle={(id, visible) => {
              setHiddenSeries((prev) => {
                const next = new Set(prev);
                if (visible) next.delete(id);
                else next.add(id);
                return next;
              });
            }}
            className="h-full min-h-0 w-full"
            style={{ backgroundColor: surface, height: "100%", width: "100%" }}
          />
        )}
        {visibleOverlays.length && chartData.length ? (
          <ChartOverlayLayer
            markers={visibleOverlays}
            points={chartData}
            windowSecs={viewWindow}
            currentValue={value}
            chartOutcome={outcome}
            hiddenSeries={hiddenSeries}
            onInspectTrader={onInspectTrader}
            onResearchHolder={onResearchHolder}
          />
        ) : null}
      </div>
    </div>
  );
}
