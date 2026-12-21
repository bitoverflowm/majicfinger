"use client";

import { VenueTag } from "@/components/warRoom/VenueTag";
import { Closes, MarketIcon, chance, usd } from "@/components/terminals/holder/browse/marketBrowseTable";
import { marketCardDepthMetric, marketCardTitleParts } from "@/lib/markets/dualVenueExplore";
import { marketTagLabels } from "@/lib/socialSignals/popupMarkets";
import { cn } from "@/lib/utils";

import type { SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";

const DEPTH_COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function formatDepthMetric(metric: { kind?: string; value?: number | null } | null) {
  if (!metric || metric.value == null || !Number.isFinite(metric.value)) return null;
  if (metric.kind === "liquidity") return usd(metric.value);
  if (metric.kind === "openInterest") return DEPTH_COMPACT.format(metric.value);
  const cents = metric.value * 100;
  if (cents < 0.05) return "<0.1¢";
  if (cents < 10) return `${cents.toFixed(1)}¢`;
  return `${Math.round(cents)}¢`;
}

function closeMs(value?: string | null) {
  const ms = Date.parse(String(value || ""));
  return Number.isFinite(ms) ? ms : null;
}

function Stat({ label, children }: { label: string; children: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate font-mono text-[12.5px] tabular-nums text-foreground">{children}</div>
    </div>
  );
}

/** Similar-market tile styled like a Market Explore card. No price chart. */
export function SimilarMarketCard({ market }: { market: SocialRelatedMarket }) {
  const outcomes = market.outcomes?.length ? market.outcomes : ["Yes", "No"];
  const firstOutcome = outcomes[0] || "Yes";
  const secondOutcome = outcomes[1] || "No";
  const rawPrice = market.yesPrice;
  const price =
    rawPrice != null && Number.isFinite(rawPrice) ? (rawPrice > 1 && rawPrice <= 100 ? rawPrice / 100 : rawPrice) : null;
  const tags = marketTagLabels(market.tags).slice(0, 3);
  const { heading, outcome } = marketCardTitleParts({
    question: market.question,
    eventTitle: market.eventTitle,
    outcomes,
    tags,
    seriesTicker: market.seriesTicker,
  });
  const outcomeLabel = outcome || (!/^yes$/i.test(firstOutcome) ? firstOutcome : "");
  const depth = marketCardDepthMetric(market);
  const depthText = formatDepthMetric(depth);
  const endAt = closeMs(market.closeAt);
  const iconMarket = {
    question: heading || market.question,
    venue: market.venue,
    icon: market.imageUrl || "",
  };
  const closeMarket = {
    closed: Boolean(market.closed),
    closedAt: null,
    gameAt: null,
    endAt,
  };
  const winner =
    market.closed && price != null
      ? price >= 0.99
        ? firstOutcome
        : price <= 0.01
          ? secondOutcome
          : ""
      : "";

  return (
    <div
      className="flex h-[256px] min-w-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-background p-3.5 text-[12px] transition-[border-color,box-shadow] hover:border-foreground/25 hover:shadow-sm"
      data-similar-explore-card=""
      data-venue={market.venue}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <MarketIcon market={iconMarket} className="size-10 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="min-w-0 text-[13.5px] font-semibold leading-snug text-foreground">{heading || market.question}</p>
          {outcomeLabel ? (
            <p className="mt-0.5 min-w-0 text-[12px] font-medium leading-snug text-foreground/80">{outcomeLabel}</p>
          ) : null}
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
            <VenueTag venue={market.venue} className="px-1.5 py-1 text-[8px] leading-none tracking-wide" />
            {tags.map((tag) => (
              <span key={tag} className="shrink-0 rounded bg-muted px-1.5 py-1 text-[9px] leading-none text-muted-foreground">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-auto flex items-end justify-between gap-2">
        {winner ? (
          <span
            title={`${winner} won`}
            className="inline-block max-w-[150px] truncate rounded bg-emerald-500/10 px-1.5 py-0.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300"
          >
            {winner} won
          </span>
        ) : (
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-[22px] font-semibold leading-none tabular-nums text-foreground">
              {chance(price ?? NaN)}
            </span>
            {price != null && Number.isFinite(price) ? (
              <span className="max-w-[72px] truncate text-[11px] text-muted-foreground">{firstOutcome}</span>
            ) : (
              <span className="text-[11px] text-muted-foreground">No trades yet</span>
            )}
            {market.change24h != null && market.change24h !== 0 ? (
              <span
                className={cn(
                  "font-mono text-[11px] tabular-nums",
                  market.change24h > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
                )}
              >
                {market.change24h > 0 ? "▲" : "▼"}
                {Math.abs(Math.round(market.change24h * 100))}
              </span>
            ) : null}
          </div>
        )}
        <div className="min-w-0 text-right text-[11.5px] leading-4">
          <div className="truncate">
            <Closes market={closeMarket} now={Date.now()} />
          </div>
        </div>
      </div>

      {winner ? (
        <div className="mt-2 h-1.5" aria-hidden />
      ) : (
        <div className="mt-2" aria-hidden>
          <div className={cn("h-1.5 overflow-hidden rounded-full", price != null && Number.isFinite(price) ? "bg-rose-500/20" : "bg-muted")}>
            {price != null && Number.isFinite(price) ? (
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(0, Math.min(100, price * 100))}%` }} />
            ) : null}
          </div>
        </div>
      )}
      {!winner && price != null && Number.isFinite(price) ? (
        <div className="mt-1 flex justify-between gap-2 text-[10px] text-muted-foreground">
          <span className="truncate">{firstOutcome}</span>
          <span className="truncate">{secondOutcome}</span>
        </div>
      ) : (
        <div className="mt-1 h-[15px]" aria-hidden />
      )}

      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-border/60 pt-2.5">
        <Stat label="24h vol">{usd(market.volume24h ?? NaN) ?? "—"}</Stat>
        <Stat label="Volume">{usd(market.volume ?? NaN) ?? "—"}</Stat>
        <Stat label={depth.label}>{depthText ?? "—"}</Stat>
      </div>
    </div>
  );
}
