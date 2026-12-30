"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Liveline } from "liveline";

import { openPolymarketMarketFeed } from "@/lib/polymarketLive/openPolymarketMarketSocket";
import { fetchPriceHistory } from "@/components/terminals/holder/useMarketPriceHistory";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { formatAge, formatCents } from "./format";
import {
  annotateTradeIntents,
  intentLabel,
  mapKalshiTradeRow,
  mapLivePolymarketTrade,
  mapPolymarketTradeRow,
  mergeSeedWithNoTrades,
  mergeSeedWithTrades,
  unwrapPolymarketTradeRows,
  type TradeRow,
} from "./tradesFeedModel";
import { useWarRoomTheme } from "./useWarRoomTheme";
import { useRegisterTerminalHost } from "@/lib/jarvis/terminals/useRegisterTerminalHost";

type LivePoint = { time: number; value: number };

/** Homepage War Room YES/NO. Hex matches the requested oklch so Liveline can parse the line color. */
const YES_COLOR = "#00c950";
const NO_COLOR = "#fb2c36";
const YES_COLOR_CSS = "oklch(72.3% 0.219 149.579)";
const NO_COLOR_CSS = "oklch(63.7% 0.237 25.331)";

/** Seed enough history that “All” can show the full line we fetched. */
const FULL_HISTORY_SECS = 90 * 24 * 3600;
const MOVE_WINDOW_SECS = 3600;
const ALL_WINDOW_SECS = FULL_HISTORY_SECS;

/**
 * Fixed canvas box only — Liveline’s built-in window bar / value label are document-flow
 * siblings of a height:100% canvas, so putting them inside this box clips the line.
 * Window pills live outside; the canvas fills this box alone.
 */
const CHART_H_TALL = "h-[18rem] min-h-[18rem] max-h-[18rem]";
const CHART_H_COMPACT = "h-[9rem] min-h-[9rem] max-h-[9rem]";
const TRADES_H_TALL = "min-h-[9rem]";
const TRADES_H_COMPACT = "min-h-[5.5rem]";
/** Mobile sheet: keep the tall chart, but only ~2 trade rows so CTAs stay on-screen. */
const TRADES_H_SHEET = "min-h-0 max-h-[5.25rem]";
const TRADES_FEED_H_SHEET = "max-h-[4.25rem]";
const TRADES_FEED_H_TALL = "max-h-[14rem]";
const TRADES_FEED_H_COMPACT = "max-h-[7rem]";

const LIVELINE_WINDOWS = [
  { label: "1h", secs: MOVE_WINDOW_SECS },
  { label: "6h", secs: 6 * 3600 },
  { label: "1d", secs: 24 * 3600 },
  { label: "7d", secs: 7 * 24 * 3600 },
  { label: "All", secs: ALL_WINDOW_SECS },
];

/**
 * Liveline always anchors the right edge to wall-clock now. A fixed 90d “All” window
 * leaves short-lived markets as a stub on the right while hover still reads older prints.
 * Size All to the span of available points (same idea as hub full-history Liveline windows).
 */
function windowForData(requestedSecs: number, data: readonly LivePoint[]): number {
  if (requestedSecs !== ALL_WINDOW_SECS || data.length < 2) return requestedSecs;
  let oldest = Number.POSITIVE_INFINITY;
  let newest = Number.NEGATIVE_INFINITY;
  for (const point of data) {
    if (!Number.isFinite(point.time)) continue;
    if (point.time < oldest) oldest = point.time;
    if (point.time > newest) newest = point.time;
  }
  if (!Number.isFinite(oldest) || !Number.isFinite(newest)) return requestedSecs;
  const now = Date.now() / 1000;
  // Cover from first print through now; pad for Liveline’s ~5% right buffer so the
  // oldest point lands near the left edge instead of floating mid-canvas.
  const coverOldest = Math.max(60, now - oldest);
  const spanSecs = Math.max(60, newest - oldest);
  const padded = Math.ceil(Math.max(spanSecs, coverOldest) * 1.08) + 12;
  return Math.min(ALL_WINDOW_SECS, Math.max(MOVE_WINDOW_SECS, padded));
}

/** Default Liveline time format is always HH:MM:SS — day ticks become “00:00:00”. */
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
  const s = d.getSeconds().toString().padStart(2, "0");
  return `${h}:${m}:${s}`;
}

/** Polymarket/Kalshi prices as 0–1. Rejects garbage that would read as 800¢. */
function asProb(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n < 0 || n > 1) return null;
  return n;
}

function formatProb(value: number) {
  const p = asProb(value);
  if (p == null) return "—";
  return `${Math.round(p * 100)}¢`;
}

function mapPriceHistory(points: { t: number; p: number }[] | undefined): LivePoint[] {
  return (points || [])
    .map((point) => {
      const value = asProb(point.p);
      if (value == null) return null;
      return {
        time: point.t > 1e12 ? point.t / 1000 : point.t,
        value,
      };
    })
    .filter(Boolean)
    .sort((a: LivePoint, b: LivePoint) => a.time - b.time) as LivePoint[];
}

/** One CLOB batch for YES (+ NO when present) so both Liveline series get full history. */
async function seedPolymarketYesNoHistory(
  yesTokenId: string,
  noTokenId: string | null,
  signal: AbortSignal,
): Promise<{ yes: LivePoint[]; no: LivePoint[] }> {
  const end = Math.floor(Date.now() / 1000);
  const start = end - FULL_HISTORY_SECS;
  const tokens = noTokenId && noTokenId !== yesTokenId ? [yesTokenId, noTokenId] : [yesTokenId];
  const histories = await fetchPriceHistory(tokens, start, end, signal);
  return {
    yes: mapPriceHistory(histories[0]),
    no: tokens.length > 1 ? mapPriceHistory(histories[1]) : [],
  };
}

/** Hourly candles across the full seed window (same stitch as Connect trade history). */
async function seedKalshiCandles(ticker: string, signal: AbortSignal): Promise<LivePoint[]> {
  const end = Math.floor(Date.now() / 1000);
  const start = end - FULL_HISTORY_SECS;
  const params = new URLSearchParams({
    market_tickers: ticker,
    start_ts: String(start),
    end_ts: String(end),
    period_interval: "60",
    per_ticker: "1",
  });
  const res = await fetch(`/api/integrations/kalshi-live/markets/candlesticks?${params}`, {
    credentials: "same-origin",
    signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  const markets = Array.isArray(body?.markets) ? body.markets : [];
  const group =
    markets.find(
      (row: { market_ticker?: string }) =>
        String(row?.market_ticker || "").toUpperCase() === ticker.toUpperCase(),
    ) || markets[0];
  const candles = Array.isArray(group?.candlesticks) ? group.candlesticks : [];
  return candles
    .map((candle: Record<string, unknown>) => {
      const t = Number(candle.end_period_ts);
      const price = candle.price && typeof candle.price === "object" ? (candle.price as Record<string, unknown>) : null;
      const yesBid =
        candle.yes_bid && typeof candle.yes_bid === "object"
          ? (candle.yes_bid as Record<string, unknown>)
          : null;
      const value = asProb(price?.close_dollars ?? yesBid?.close_dollars ?? candle.price_close_dollars);
      if (!Number.isFinite(t) || value == null) return null;
      return { time: t, value };
    })
    .filter(Boolean)
    .sort((a: LivePoint, b: LivePoint) => a.time - b.time) as LivePoint[];
}

async function fetchKalshiRecentTrades(ticker: string, signal: AbortSignal): Promise<TradeRow[]> {
  const res = await fetch(
    `/api/integrations/kalshi-live/markets/trades?${new URLSearchParams({ ticker, limit: "100" })}`,
    { credentials: "same-origin", signal },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  const rows = Array.isArray(body?.trades) ? body.trades : [];
  const mapped = rows
    .map((row: Record<string, unknown>, index: number) => mapKalshiTradeRow(row, index, ticker))
    .filter(Boolean) as TradeRow[];
  return annotateTradeIntents(mapped.sort((a, b) => b.at - a.at));
}

async function fetchPolymarketRecentTrades(
  conditionId: string,
  tokenId: string,
  signal: AbortSignal,
): Promise<TradeRow[]> {
  const params = new URLSearchParams({
    query: "getTradesByMarket",
    market: conditionId,
    limit: "100",
    takerOnly: "false",
    skipFlatten: "true",
  });
  const res = await fetch(`/api/integrations/polymarket?${params}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  const rows = unwrapPolymarketTradeRows(payload);
  const mapped = rows
    .map((row, index) => mapPolymarketTradeRow(row, index, conditionId, tokenId))
    .filter(Boolean) as TradeRow[];
  return annotateTradeIntents(mapped.sort((a, b) => b.at - a.at));
}

function prependLiveTrade(prev: TradeRow[], next: TradeRow): TradeRow[] {
  if (prev.some((row) => row.id === next.id)) return prev;
  return annotateTradeIntents([next, ...prev].slice(0, 80));
}

function TradesFeed({
  trades,
  tall,
  sheet,
  loading,
}: {
  trades: TradeRow[];
  tall?: boolean;
  /** Shorter scroll window for the mobile War Room sheet. */
  sheet?: boolean;
  loading?: boolean;
}) {
  const { dark } = useWarRoomTheme();
  if (!trades.length) {
    return (
      <p className={cn("py-2 text-[11px]", dark ? "text-slate-500" : "text-muted-foreground")}>
        {loading ? "Loading trade history…" : "No trades yet — waiting for the next fill…"}
      </p>
    );
  }
  return (
    <ul
      className={cn(
        "overflow-y-auto",
        sheet ? TRADES_FEED_H_SHEET : tall ? TRADES_FEED_H_TALL : TRADES_FEED_H_COMPACT,
      )}
    >
      {trades.slice(0, 40).map((trade) => {
        const buy = trade.action === "buy";
        const sell = trade.action === "sell";
        const outcome =
          trade.outcome === "yes" ? "YES" : trade.outcome === "no" ? "NO" : null;
        const intent = intentLabel(trade.intent);
        const who = trade.traderLabel || null;
        return (
          <li
            key={trade.id}
            className={cn(
              "border-b py-1.5 text-[11px] last:border-b-0",
              dark ? "border-white/[0.04]" : "border-border/60",
            )}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              {buy || sell ? (
                <span
                  className={cn(
                    "w-8 shrink-0 font-semibold",
                    buy && (dark ? "text-emerald-300" : "text-emerald-600"),
                    sell && (dark ? "text-rose-300" : "text-rose-600"),
                  )}
                >
                  {buy ? "Buy" : "Sell"}
                </span>
              ) : null}
              {outcome ? (
                <span
                  className="shrink-0 font-semibold tracking-wide"
                  style={{ color: trade.outcome === "yes" ? YES_COLOR_CSS : NO_COLOR_CSS }}
                >
                  {outcome}
                </span>
              ) : null}
              <span
                className={cn(
                  "font-mono tabular-nums",
                  dark ? "text-slate-100" : "text-foreground",
                )}
              >
                {formatCents(trade.fillPrice ?? trade.price)}
              </span>
              {trade.big ? (
                <span
                  className={cn(
                    "shrink-0 rounded px-1 py-px text-[9px] font-semibold uppercase tracking-wide",
                    dark
                      ? "bg-amber-400/15 text-amber-200"
                      : "bg-amber-100 text-amber-800",
                  )}
                  title={
                    trade.blockTrade
                      ? "Kalshi block trade"
                      : "Notional ≥ $2,500"
                  }
                >
                  {trade.blockTrade ? "Block" : "BIG"}
                </span>
              ) : null}
              <span
                className={cn(
                  "ml-auto shrink-0 tabular-nums",
                  dark ? "text-slate-500" : "text-muted-foreground",
                )}
              >
                {trade.size != null ? Math.round(trade.size) : "—"}
                <span className={cn("mx-1", dark ? "text-slate-600" : "text-muted-foreground/70")}>
                  ·
                </span>
                {formatAge(new Date(trade.at).toISOString())}
              </span>
            </div>
            {who || intent ? (
              <div
                className={cn(
                  "mt-0.5 flex min-w-0 items-center gap-1.5 truncate pl-0 text-[10px]",
                  buy || sell ? "pl-8" : "",
                  dark ? "text-slate-500" : "text-muted-foreground",
                )}
              >
                {who ? (
                  <span className="truncate font-medium" title={trade.traderId || who}>
                    {who}
                  </span>
                ) : null}
                {who && intent ? (
                  <span className={dark ? "text-slate-600" : "text-muted-foreground/70"}>·</span>
                ) : null}
                {intent ? <span className="shrink-0 italic">{intent}</span> : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function WindowPills({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (secs: number) => void;
  className?: string;
}) {
  const { dark } = useWarRoomTheme();
  return (
    <div
      role="tablist"
      aria-label="Chart range"
      className={cn(
        "inline-flex rounded-full p-0.5 text-[11px]",
        dark ? "bg-white/[0.03]" : "bg-muted",
        className,
      )}
    >
      {LIVELINE_WINDOWS.map((option) => {
        const active = option.secs === value;
        return (
          <button
            key={option.label}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.secs)}
            className={cn(
              "rounded-full px-2.5 py-1 font-medium transition-colors",
              active
                ? dark
                  ? "bg-white/[0.08] text-white"
                  : "bg-background text-foreground shadow-sm"
                : dark
                  ? "text-slate-500 hover:text-slate-300"
                  : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function ChartCanvas({
  data,
  value,
  windowSecs,
  loading,
  noSeries,
  className,
}: {
  data: LivePoint[];
  value: number;
  windowSecs: number;
  loading?: boolean;
  /** Polymarket NO fills as a second Liveline series (outcome-token price). */
  noSeries?: LivePoint[];
  className?: string;
}) {
  const { chartTheme } = useWarRoomTheme();
  const viewWindow = windowForData(windowSecs, data);
  const chartData = useMemo(() => {
    if (data.length < 2) return data;
    return [...data].sort((a, b) => a.time - b.time);
  }, [data]);
  const yesColor = YES_COLOR;
  const noColor = NO_COLOR;
  const overlaySeries = useMemo(() => {
    if (!noSeries?.length) return undefined;
    const sorted = [...noSeries].sort((a, b) => a.time - b.time);
    const last = sorted[sorted.length - 1]?.value ?? 0;
    return [
      {
        id: "yes",
        data: chartData,
        value,
        color: yesColor,
        label: "YES",
      },
      {
        id: "no",
        data: sorted,
        value: last,
        color: noColor,
        label: "NO",
      },
    ];
  }, [noSeries, chartData, value, yesColor, noColor]);
  return (
    <Liveline
      data={chartData}
      value={value}
      series={overlaySeries}
      theme={chartTheme}
      color={yesColor}
      momentum
      /* Controlled window only — no `windows` / `showValue` (those sit above height:100% canvas and clip). */
      window={viewWindow}
      scrub
      badge
      badgeVariant="default"
      seriesToggleCompact={Boolean(overlaySeries?.length)}
      loading={loading}
      emptyText="Loading price history…"
      formatValue={formatProb}
      formatTime={(t) => formatAxisTime(t, viewWindow)}
      /* No exaggerate — tight Y margin lets momentum overshoot the plot. */
      padding={{ top: 20, right: 48, bottom: 28, left: 10 }}
      className={cn("h-full min-h-0 w-full", className)}
      style={{ backgroundColor: "transparent", height: "100%", width: "100%" }}
    />
  );
}

export function WarRoomMarketChart({
  venue,
  tokenIds,
  ticker,
  conditionId,
  title,
  className,
  chartClassName,
  tall,
  sheet,
  onLivePrice,
  onMove,
  windowLabel,
  fullscreenOpen,
  onWindowLabelChange,
  onFullscreenChange,
}: {
  venue?: string | null;
  tokenIds?: string[] | null;
  ticker?: string | null;
  /** Polymarket condition id — used to seed trade history before the socket. */
  conditionId?: string | null;
  title?: string | null;
  className?: string;
  chartClassName?: string;
  /** Roomier chart + trade list for the left detail panel. */
  tall?: boolean;
  /** Mobile sheet: keep tall chart height, shrink the trades pane. */
  sheet?: boolean;
  onLivePrice?: (price: number | null) => void;
  /** Move across the seeded history window when the desk quote has no move. */
  onMove?: (move: number | null) => void;
  windowLabel?: string;
  fullscreenOpen?: boolean;
  onWindowLabelChange?: (label: string) => void;
  onFullscreenChange?: (open: boolean) => void;
}) {
  const [points, setPoints] = useState<LivePoint[]>([]);
  const [noPoints, setNoPoints] = useState<LivePoint[]>([]);
  const [trades, setTrades] = useState<TradeRow[]>([]);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [windowSecsState, setWindowSecsState] = useState(ALL_WINDOW_SECS);
  const [fullscreenState, setFullscreenState] = useState(false);
  const windowSecs = windowSecsState;
  const fullscreen = fullscreenOpen ?? fullscreenState;
  const setWindowSecs = (secs: number) => {
    setWindowSecsState(secs);
    const match = LIVELINE_WINDOWS.find((option) => option.secs === secs);
    onWindowLabelChange?.(match?.label || "All");
  };
  const setFullscreen = (open: boolean) => {
    setFullscreenState(open);
    onFullscreenChange?.(open);
  };
  useEffect(() => {
    if (!windowLabel) return;
    const match = LIVELINE_WINDOWS.find((option) => option.label === windowLabel);
    if (match) setWindowSecsState(match.secs);
  }, [windowLabel]);
  useEffect(() => {
    if (typeof fullscreenOpen === "boolean") setFullscreenState(fullscreenOpen);
  }, [fullscreenOpen]);
  const chartLabel = LIVELINE_WINDOWS.find((option) => option.secs === windowSecs)?.label || "All";
  useRegisterTerminalHost("war-room", {
    clientId: "browser",
    route: "/war-room",
    read: () => ({ chartWindow: chartLabel, chartFullscreen: fullscreen }),
    write: (next) => {
      if (next.chartWindow) {
        const match = LIVELINE_WINDOWS.find((option) => option.label === next.chartWindow);
        if (match) setWindowSecsState(match.secs);
      }
      if (typeof next.chartFullscreen === "boolean") setFullscreenState(next.chartFullscreen);
    },
  });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [tradesLoading, setTradesLoading] = useState(false);
  const pointsRef = useRef<LivePoint[]>([]);
  const seedRef = useRef<LivePoint[]>([]);
  const noPointsRef = useRef<LivePoint[]>([]);
  const noSeedRef = useRef<LivePoint[]>([]);
  const onLivePriceRef = useRef(onLivePrice);
  const onMoveRef = useRef(onMove);
  onLivePriceRef.current = onLivePrice;
  onMoveRef.current = onMove;
  const tokenId = tokenIds?.[0] || null;
  const noTokenId = tokenIds?.[1] && tokenIds[1] !== tokenId ? tokenIds[1] : null;

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    onLivePriceRef.current?.(livePrice);
  }, [livePrice]);

  const reportMove = useCallback((seed: LivePoint[]) => {
    if (!seed.length) {
      onMoveRef.current?.(null);
      return;
    }
    const last = seed[seed.length - 1].value;
    const cutoff = seed[seed.length - 1].time - MOVE_WINDOW_SECS;
    const first = seed.find((point) => point.time >= cutoff)?.value ?? seed[0].value;
    setLivePrice(last);
    onMoveRef.current?.(Number((last - first).toFixed(4)));
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    let closeSocket: (() => void) | null = null;
    let pollTimer: number | null = null;

    setPoints([]);
    setNoPoints([]);
    setTrades([]);
    setLivePrice(null);
    setWindowSecs(ALL_WINDOW_SECS);
    setHistoryLoading(true);
    setTradesLoading(false);
    seedRef.current = [];
    noSeedRef.current = [];
    noPointsRef.current = [];
    onLivePriceRef.current?.(null);
    onMoveRef.current?.(null);

    const paintHistory = (seed: LivePoint[], noSeed: LivePoint[] = []) => {
      seedRef.current = seed;
      pointsRef.current = seed;
      setPoints(seed);
      noSeedRef.current = noSeed;
      noPointsRef.current = noSeed;
      setNoPoints(noSeed);
      if (seed.length) reportMove(seed);
      setHistoryLoading(false);
    };

    if (venue === "polymarket" && tokenId) {
      (async () => {
        try {
          // 1) CLOB price history for YES and NO — paint both lines before the socket.
          const { yes: seed, no: noSeed } = await seedPolymarketYesNoHistory(tokenId, noTokenId, abort.signal);
          if (abort.signal.aborted) return;
          paintHistory(seed, noSeed);

          // 2) Trade history tape, then live prints on top.
          setTradesLoading(true);
          if (conditionId) {
            try {
              const historyTrades = await fetchPolymarketRecentTrades(conditionId, tokenId, abort.signal);
              if (abort.signal.aborted) return;
              setTrades(historyTrades);
              if (historyTrades.length) {
                const merged = mergeSeedWithTrades(seedRef.current, historyTrades, "polymarket");
                pointsRef.current = merged;
                setPoints(merged);
                reportMove(merged);
                const mergedNo = mergeSeedWithNoTrades(noSeedRef.current, historyTrades);
                noPointsRef.current = mergedNo;
                setNoPoints(mergedNo);
              }
            } catch {
              /* live socket still attaches below */
            }
          }
          if (abort.signal.aborted) return;
          setTradesLoading(false);

          // 3) Live websocket for YES (+ NO when we have its token) after history is on screen.
          const assetIds = noTokenId ? [tokenId, noTokenId] : [tokenId];
          closeSocket = openPolymarketMarketFeed({
            assetIds,
            onTrade: (trade: { asset_id?: string; price?: number; size?: number; side?: string; timestamp?: number }) => {
              const price = asProb(trade.price);
              if (price == null) return;
              const at = Number(trade.timestamp) || Date.now();
              const now = at > 1e12 ? at / 1000 : at;
              const assetId = String(trade.asset_id || "");
              const isNo = !!noTokenId && assetId === noTokenId;
              if (isNo) {
                const nextNo = [...noPointsRef.current, { time: now, value: price }];
                const cappedNo = nextNo.length > 12_000 ? nextNo.slice(nextNo.length - 12_000) : nextNo;
                noPointsRef.current = cappedNo;
                setNoPoints(cappedNo);
                setTrades((prev) =>
                  prependLiveTrade(
                    prev,
                    mapLivePolymarketTrade({
                      id: `${assetId || noTokenId}-${at}-${price}`,
                      price: Number((1 - price).toFixed(6)),
                      fillPrice: price,
                      size: Number(trade.size) || null,
                      side: trade.side || null,
                      at: at > 1e12 ? at : at * 1000,
                      outcome: "no",
                    }),
                  ),
                );
                return;
              }
              // Keep the seeded history for “All”; only trim runaway live tails.
              const nextPoints = [...pointsRef.current, { time: now, value: price }];
              const capped =
                nextPoints.length > 12_000 ? nextPoints.slice(nextPoints.length - 12_000) : nextPoints;
              pointsRef.current = capped;
              setPoints(capped);
              setLivePrice(price);
              setTrades((prev) =>
                prependLiveTrade(
                  prev,
                  mapLivePolymarketTrade({
                    id: `${assetId || tokenId}-${at}-${price}`,
                    price,
                    size: Number(trade.size) || null,
                    side: trade.side || null,
                    at: at > 1e12 ? at : at * 1000,
                    outcome: "yes",
                  }),
                ),
              );
            },
            onQuote: (quote: { asset_id?: string; mid?: number; price?: number }) => {
              const price = asProb(quote.mid ?? quote.price);
              if (price == null) return;
              // Live headline price stays YES-denominated.
              if (noTokenId && String(quote.asset_id || "") === noTokenId) return;
              setLivePrice(price);
            },
          });
        } catch {
          if (!abort.signal.aborted) {
            setHistoryLoading(false);
            setTradesLoading(false);
          }
        }
      })();

      return () => {
        abort.abort();
        closeSocket?.();
      };
    }

    if (venue === "kalshi" && ticker) {
      (async () => {
        try {
          // 1) Candles first.
          const seed = await seedKalshiCandles(ticker, abort.signal);
          if (abort.signal.aborted) return;
          paintHistory(seed);

          // 2) Trade history, then poll for new prints.
          setTradesLoading(true);
          const pullTrades = async (merge: boolean) => {
            const rows = await fetchKalshiRecentTrades(ticker, abort.signal);
            if (abort.signal.aborted || !rows.length) return;
            setTrades(rows);
            if (merge) {
              const merged = mergeSeedWithTrades(seedRef.current, rows, "kalshi");
              pointsRef.current = merged;
              setPoints(merged);
              reportMove(merged);
            }
          };
          try {
            await pullTrades(true);
          } catch {
            /* keep candle chart */
          }
          if (abort.signal.aborted) return;
          setTradesLoading(false);

          pollTimer = window.setInterval(() => {
            pullTrades(false).catch(() => {});
          }, 4000);
        } catch {
          if (!abort.signal.aborted) {
            setHistoryLoading(false);
            setTradesLoading(false);
          }
        }
      })();

      return () => {
        abort.abort();
        if (pollTimer != null) window.clearInterval(pollTimer);
      };
    }

    setHistoryLoading(false);
    return () => abort.abort();
  }, [venue, tokenId, noTokenId, ticker, conditionId, reportMove]);

  const { dark } = useWarRoomTheme();
  const liveData = useMemo(() => points, [points]);
  const noSeries = venue === "polymarket" ? noPoints : [];
  const value = livePrice ?? liveData[liveData.length - 1]?.value ?? 0;
  const chartTitle = String(title || ticker || "Market").trim() || "Market";
  const chartBoxClass = tall ? CHART_H_TALL : CHART_H_COMPACT;
  const tradesBoxClass = sheet ? TRADES_H_SHEET : tall ? TRADES_H_TALL : TRADES_H_COMPACT;
  const chartSurface = dark
    ? "border-white/10 bg-black/40"
    : "border-border/70 bg-white";
  const iconBtn = dark
    ? "border-white/10 bg-black/40 text-slate-300 hover:bg-black/60 hover:text-white"
    : "border-border/70 bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground";

  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <div className="flex shrink-0 items-center gap-2">
        <WindowPills value={windowSecs} onChange={setWindowSecs} />
        <button
          type="button"
          onClick={() => setFullscreen(true)}
          className={cn("ml-auto inline-flex size-7 items-center justify-center rounded-md border", iconBtn)}
          aria-label="Open chart fullscreen"
          title="Fullscreen"
        >
          <Maximize2 className="size-3.5" />
        </button>
      </div>
      <div
        className={cn(
          "relative shrink-0 overflow-hidden rounded-md border",
          chartSurface,
          chartBoxClass,
          chartClassName,
        )}
      >
        <ChartCanvas
          data={liveData}
          value={value}
          windowSecs={windowSecs}
          loading={historyLoading && !liveData.length}
          noSeries={noSeries}
        />
      </div>
      <div
        className={cn(
          "min-h-0 min-w-0 overflow-hidden",
          !sheet && "flex-1",
          tradesBoxClass,
        )}
      >
        <p
          className={cn(
            "mb-0.5 text-[9px] font-semibold uppercase tracking-[0.14em]",
            dark ? "text-slate-500" : "text-muted-foreground",
          )}
        >
          Trades
        </p>
        <TradesFeed
          trades={trades}
          tall={tall}
          sheet={sheet}
          loading={tradesLoading || historyLoading}
        />
      </div>

      <Dialog open={fullscreen} onOpenChange={setFullscreen}>
        <DialogContent
          className={cn(
            "flex h-[min(92svh,52rem)] w-[min(96vw,72rem)] max-w-none flex-col gap-3 overflow-hidden p-3 pt-10 sm:rounded-xl",
            dark
              ? "border-white/10 bg-[#07090f] text-slate-100"
              : "border-border bg-background text-foreground",
          )}
        >
          <div className="flex min-w-0 items-start justify-between gap-3 pr-8">
            <div className="min-w-0">
              <DialogTitle
                className={cn(
                  "truncate text-[14px] font-medium",
                  dark ? "text-slate-50" : "text-foreground",
                )}
              >
                {chartTitle}
              </DialogTitle>
              <p
                className={cn(
                  "mt-0.5 font-mono text-[12px] tabular-nums",
                  dark ? "text-slate-400" : "text-muted-foreground",
                )}
              >
                {formatProb(value)}
                <span
                  className={cn(
                    "ml-2 text-[10px] uppercase tracking-[0.12em]",
                    dark ? "text-slate-500" : "text-muted-foreground",
                  )}
                >
                  Focus mode
                </span>
              </p>
            </div>
            <WindowPills value={windowSecs} onChange={setWindowSecs} />
          </div>
          <div className={cn("min-h-0 flex-1 overflow-hidden rounded-md border", chartSurface)}>
            <ChartCanvas
              data={liveData}
              value={value}
              windowSecs={windowSecs}
              loading={historyLoading && !liveData.length}
              noSeries={noSeries}
            />
          </div>
          <div className="max-h-[10rem] shrink-0 overflow-hidden">
            <p
              className={cn(
                "mb-0.5 text-[9px] font-semibold uppercase tracking-[0.14em]",
                dark ? "text-slate-500" : "text-muted-foreground",
              )}
            >
              Trades
            </p>
            <TradesFeed trades={trades} tall loading={tradesLoading || historyLoading} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
