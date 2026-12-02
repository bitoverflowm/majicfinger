"use client";

import { VenueTag } from "@/components/warRoom/VenueTag";
import { Skeleton } from "@/components/ui/skeleton";
import { marketCardDepthMetric, marketCardTitleParts } from "@/lib/markets/dualVenueExplore";
import { cn } from "@/lib/utils";
import {
  Closes,
  CompetitiveLine,
  MarketIcon,
  NewBadge,
  StatPending,
  chance,
  listedAgo,
  marketFigures,
  usd,
  useBrowseNow,
  useBrowseScroll,
  useReportVisible,
} from "./marketBrowseTable";

const DEPTH_COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function formatDepthMetric(metric) {
  if (!metric || metric.value == null || !Number.isFinite(metric.value)) return null;
  if (metric.kind === "liquidity") return usd(metric.value);
  if (metric.kind === "openInterest") return DEPTH_COMPACT.format(metric.value);
  // Spread in dollars → cents
  const cents = metric.value * 100;
  if (cents < 0.05) return "<0.1¢";
  if (cents < 10) return `${cents.toFixed(1)}¢`;
  return `${Math.round(cents)}¢`;
}

function browseMarketKey(market) {
  return String(market?.id || market?.conditionId || "").trim();
}

/** Taller so titles can wrap without crowding venue/tags into the heading. */
const CARD_HEIGHT = 256;
const CARD_MIN_WIDTH = 248;
const GAP = 12;
const PAD = 12;
const OVERSCAN_ROWS = 2;
const SKELETON_COUNT = 6;

function Stat({ label, children, className }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 truncate font-mono text-[12.5px] tabular-nums text-foreground", className)}>{children}</div>
    </div>
  );
}

function MarketCard({ market: base, now, live, arrivedAt, resolvedOutcome, onPick, showQuote }) {
  const { market, looked, quote, price, ticking, traded, volume24h, volume, elapsed, arriving, fresh, tags, firstOutcome, winner } = marketFigures({
    market: base,
    now,
    live,
    arrivedAt,
    resolvedOutcome,
  });
  const secondOutcome = market.outcomes[1] || "No";
  const listed = listedAgo(market, now);
  const { heading, outcome } = marketCardTitleParts(market);
  const outcomeLabel = outcome || (firstOutcome && !/^yes$/i.test(firstOutcome) ? firstOutcome : "");
  const depth = marketCardDepthMetric(market);
  const depthText = formatDepthMetric(depth);
  const depthLooked =
    looked ||
    market.liquidity != null ||
    market.openInterest != null ||
    (market.bestBid != null && market.bestAsk != null);
  const open = () => onPick(market);

  return (
    <div
      role="listitem"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }}
      aria-label={`Open ${heading}`}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border border-border/70 bg-background p-3.5 text-[12px] outline-none transition-[border-color,box-shadow] hover:border-foreground/25 hover:shadow-sm focus-visible:border-foreground/40",
        arriving && "animate-row-arrive",
      )}
      style={{ height: CARD_HEIGHT, ...(arriving ? { animationDelay: `-${elapsed}ms` } : null) }}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <MarketIcon market={market} className="size-10 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="min-w-0 text-[13.5px] font-semibold leading-snug text-foreground">{heading}</p>
          {outcomeLabel ? (
            <p className="mt-0.5 min-w-0 text-[12px] font-medium leading-snug text-foreground/80">{outcomeLabel}</p>
          ) : null}
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
            {market.venue ? (
              <VenueTag venue={market.venue} className="px-1.5 py-1 text-[8px] leading-none tracking-wide" />
            ) : null}
            {showQuote ? (
              <>
                {fresh ? <NewBadge /> : null}
                <CompetitiveLine market={market} withVolume={false} />
              </>
            ) : (
              <>
                {fresh ? <NewBadge /> : null}
                {tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="shrink-0 rounded bg-muted px-1.5 py-1 text-[9px] leading-none text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      <div className="mt-auto flex items-end justify-between gap-2">
        <div
          key={ticking ? quote.at : "still"}
          className={cn("-mx-1 rounded-md px-1", ticking && (quote.dir > 0 ? "animate-tick-up" : "animate-tick-down"))}
          style={ticking ? { animationDelay: `-${now - quote.at}ms` } : undefined}
        >
          {winner ? (
            <span
              title={`${winner} won`}
              className="inline-block max-w-[150px] truncate rounded bg-emerald-500/10 px-1.5 py-0.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {winner} won
            </span>
          ) : (
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[22px] font-semibold leading-none tabular-nums text-foreground">{chance(price)}</span>
              {Number.isFinite(price) ? (
                <span className="max-w-[72px] truncate text-[11px] text-muted-foreground">{firstOutcome}</span>
              ) : (
                <span className="text-[11px] text-muted-foreground">No trades yet</span>
              )}
              {market.change24h != null && market.change24h !== 0 ? (
                <span className={cn("font-mono text-[11px] tabular-nums", market.change24h > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                  {market.change24h > 0 ? "▲" : "▼"}
                  {Math.abs(Math.round(market.change24h * 100))}
                </span>
              ) : null}
            </div>
          )}
        </div>
        <div className="min-w-0 text-right text-[11.5px] leading-4">
          <div className="truncate">
            <Closes market={market} now={now} />
          </div>
          {listed ? <div className="truncate text-[10.5px] text-muted-foreground">Listed {listed}</div> : null}
        </div>
      </div>

      {winner ? (
        <div className="mt-2 h-1.5" aria-hidden />
      ) : (
        <div className="mt-2" aria-hidden>
          <div className={cn("h-1.5 overflow-hidden rounded-full", Number.isFinite(price) ? "bg-rose-500/20" : "bg-muted")}>
            {Number.isFinite(price) ? <div className="h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${price * 100}%` }} /> : null}
          </div>
        </div>
      )}
      {!winner && Number.isFinite(price) ? (
        <div className="mt-1 flex justify-between gap-2 text-[10px] text-muted-foreground">
          <span className="truncate">{firstOutcome}</span>
          <span className="truncate">{secondOutcome}</span>
        </div>
      ) : (
        <div className="mt-1 h-[15px]" aria-hidden />
      )}

      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-border/60 pt-2.5">
        <Stat label="24h vol" className={traded > 0 ? "text-emerald-700 dark:text-emerald-300" : undefined}>
          {usd(volume24h) ?? <StatPending looked={looked} />}
        </Stat>
        <Stat label="Volume">{usd(volume) ?? <StatPending looked={looked} />}</Stat>
        <Stat label={depth.label}>{depthText ?? <StatPending looked={depthLooked} />}</Stat>
      </div>
    </div>
  );
}

function MarketCardSkeleton() {
  return (
    <div
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-background p-3.5"
      style={{ height: CARD_HEIGHT }}
      aria-hidden
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <Skeleton className="size-10 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-[92%]" />
          <Skeleton className="h-3.5 w-[70%]" />
          <Skeleton className="h-3 w-24" />
          <div className="flex gap-1.5 pt-0.5">
            <Skeleton className="h-4 w-14 rounded" />
            <Skeleton className="h-4 w-12 rounded" />
          </div>
        </div>
      </div>
      <div className="mt-auto flex items-end justify-between gap-2">
        <Skeleton className="h-7 w-20" />
        <Skeleton className="h-3 w-16" />
      </div>
      <Skeleton className="mt-2 h-1.5 w-full rounded-full" />
      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-border/60 pt-2.5">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    </div>
  );
}

/**
 * Markets as a grid of cards, drawn only where the grid is scrolled to. Same live data as the
 * table: prices tick, new markets flash in, stats load as cards come into view.
 */
export function MarketBrowseCards({
  markets,
  live,
  arrivals,
  resolved,
  onPick,
  onVisible,
  empty,
  height = 620,
  resetKey,
  showQuote,
  loading = false,
}) {
  const { scrollRef, view, onScroll } = useBrowseScroll({ height, resetKey });
  const now = useBrowseNow(live, markets);

  const columns = Math.max(1, Math.floor((view.width - PAD * 2 + GAP) / (CARD_MIN_WIDTH + GAP)));
  const rowHeight = CARD_HEIGHT + GAP;
  const rows = Math.ceil(markets.length / columns);
  const firstRow = Math.max(0, Math.floor((view.top - PAD) / rowHeight) - OVERSCAN_ROWS);
  const lastRow = Math.min(rows, Math.ceil((view.top + view.height) / rowHeight) + OVERSCAN_ROWS);
  const visible = view.width ? markets.slice(firstRow * columns, lastRow * columns) : [];
  useReportVisible(visible, onVisible);

  const rowItems = [];
  for (let row = firstRow; row < lastRow && view.width; row += 1) {
    rowItems.push({ row, markets: markets.slice(row * columns, (row + 1) * columns) });
  }

  const showSkeleton = loading && !markets.length;
  const skeletonCols = Math.max(1, columns);

  return (
    <div ref={scrollRef} onScroll={onScroll} className="overflow-auto overscroll-contain bg-muted/30" style={{ height }}>
      {showSkeleton ? (
        <div
          role="status"
          aria-label="Loading markets"
          className="grid p-3"
          style={{ gap: GAP, gridTemplateColumns: `repeat(${skeletonCols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: SKELETON_COUNT }, (_, index) => (
            <MarketCardSkeleton key={index} />
          ))}
        </div>
      ) : markets.length ? (
        <div role="list" aria-label="Markets" className="relative" style={{ height: rows * rowHeight - GAP + PAD * 2 }}>
          {rowItems.map(({ row, markets: cards }) => (
            <div
              key={row}
              className="absolute grid"
              style={{ top: PAD + row * rowHeight, left: PAD, right: PAD, gap: GAP, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {cards.map((market) => {
                const key = browseMarketKey(market);
                return (
                  <MarketCard
                    key={key}
                    market={market}
                    now={now}
                    live={live}
                    arrivedAt={arrivals.get(market.conditionId) || arrivals.get(key)}
                    resolvedOutcome={resolved.get(market.conditionId) || resolved.get(key)}
                    onPick={onPick}
                    showQuote={showQuote}
                  />
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex h-40 items-center justify-center gap-2 text-[12px] text-muted-foreground">{empty}</div>
      )}
    </div>
  );
}
