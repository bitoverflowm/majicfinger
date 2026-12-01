"use client";

import { VenueTag } from "@/components/warRoom/VenueTag";
import { cn } from "@/lib/utils";
import { marketFromSummarySheet } from "@/components/dashboardComposer/crossVenueMarketSummaryData";

export {
  CROSS_VENUE_SUMMARY_COLUMNS,
  crossVenueSummaryMarketFromParts,
  marketFromSummarySheet,
  summaryRowFromMarket,
} from "@/components/dashboardComposer/crossVenueMarketSummaryData";

function chance(price) {
  if (!Number.isFinite(price)) return "—";
  const pct = price <= 1 ? price * 100 : price;
  return `${Math.round(pct * 10) / 10}%`;
}

function usd(value) {
  if (!Number.isFinite(value)) return null;
  if (Math.abs(value) >= 1000) {
    return `$${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;
  }
  return `$${Math.round(value).toLocaleString()}`;
}

function closesLabel(closeAt) {
  if (closeAt == null || !Number.isFinite(closeAt)) return "No end date";
  const diff = closeAt - Date.now();
  if (diff < 0) return "Awaiting result";
  const day = 24 * 60 * 60 * 1000;
  if (diff < 30 * day) {
    const hours = Math.round(diff / (60 * 60 * 1000));
    if (hours < 48) return `in ${hours}h`;
    return `in ${Math.round(diff / day)}d`;
  }
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(closeAt));
  } catch {
    return new Date(closeAt).toLocaleDateString();
  }
}

/**
 * Markets Terminal–style summary card for one Kalshi or Polymarket side of a
 * fast-track pair. Static snapshot (no browse live quotes).
 */
export function CrossVenueMarketSummaryCard({ market, className }) {
  if (!market) return null;
  const venue = market.venue === "kalshi" ? "kalshi" : "polymarket";
  const title = String(market.question || market.title || market.ticker || market.slug || "Market").trim();
  const firstOutcome = String(market.firstOutcome || market.outcomes?.[0] || "Yes").trim() || "Yes";
  const secondOutcome = String(market.secondOutcome || market.outcomes?.[1] || "No").trim() || "No";
  const price = Number.isFinite(market.price) ? market.price : null;
  const volume24h = Number.isFinite(market.volume24h) ? market.volume24h : null;
  const volume = Number.isFinite(market.volume) ? market.volume : null;
  const liquidity = Number.isFinite(market.liquidity) ? market.liquidity : null;
  const closeAt = Number.isFinite(market.closeAt) ? market.closeAt : null;
  const subtitle = String(market.eventTitle || market.ticker || market.slug || "").trim();

  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col rounded-xl border border-border/70 bg-background p-3.5 text-[12px]",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-[13px] font-semibold text-muted-foreground">
          {(title || "?").charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start gap-1.5">
            <VenueTag venue={venue} className="mt-0.5" />
            <p className="line-clamp-2 min-w-0 flex-1 text-[13px] font-semibold leading-[18px] text-foreground" title={title}>
              {title}
            </p>
          </div>
          {subtitle ? (
            <p className="mt-1 truncate text-[11px] text-muted-foreground" title={subtitle}>
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[22px] font-semibold leading-none tabular-nums text-foreground">{chance(price)}</span>
          {Number.isFinite(price) ? (
            <span className="max-w-[72px] truncate text-[11px] text-muted-foreground">{firstOutcome}</span>
          ) : (
            <span className="text-[11px] text-muted-foreground">No price yet</span>
          )}
        </div>
        <div className="min-w-0 text-right text-[11.5px] leading-4 text-muted-foreground">
          <div className="truncate">{closesLabel(closeAt)}</div>
        </div>
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        {Number.isFinite(price) ? (
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
            style={{ width: `${Math.max(0, Math.min(100, (price <= 1 ? price : price / 100) * 100))}%` }}
          />
        ) : null}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-[10px] text-muted-foreground">
        <span className="truncate">{firstOutcome}</span>
        <span className="truncate">{secondOutcome}</span>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-border/60 pt-2.5">
        <SummaryStat label="24h vol">{usd(volume24h) ?? "—"}</SummaryStat>
        <SummaryStat label="Volume">{usd(volume) ?? "—"}</SummaryStat>
        <SummaryStat label="Liquidity">{usd(liquidity) ?? "—"}</SummaryStat>
      </div>
    </div>
  );
}

function SummaryStat({ label, children }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[12.5px] tabular-nums text-foreground">{children}</div>
    </div>
  );
}

/** Sheet body: Markets Terminal card instead of Glide. */
export function CrossVenueMarketSummarySheetBody({ sheet }) {
  const market = marketFromSummarySheet(sheet);
  return (
    <div className="flex min-h-0 flex-1 flex-col p-2">
      <CrossVenueMarketSummaryCard market={market} />
    </div>
  );
}
