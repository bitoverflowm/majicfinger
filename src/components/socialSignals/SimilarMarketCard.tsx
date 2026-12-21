"use client";

import { Closes, MarketIcon, chance, usd } from "@/components/terminals/holder/browse/marketBrowseTable";
import { marketCardDepthMetric, marketCardTitleParts } from "@/lib/markets/dualVenueExplore";
import { marketTagLabels } from "@/lib/socialSignals/popupMarkets";
import { cn } from "@/lib/utils";

import type { SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";

const DEPTH_COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const PILL =
  "inline-flex h-6 shrink-0 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 text-[10px] font-medium text-[#5c554c] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#c8c0b6]";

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
      <div className="text-[10px] font-medium uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">{label}</div>
      <div className="mt-0.5 truncate text-[12px] tabular-nums text-[#1c1916] dark:text-[#f7f3ee]">{children}</div>
    </div>
  );
}

function venueLabel(venue: SocialRelatedMarket["venue"]) {
  return venue === "kalshi" ? "Kalshi" : "Polymarket";
}

/** Similar-market tile: Market Explore layout on the Social Signals card surface. No price chart. */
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
      className="flex h-[256px] min-w-0 flex-col overflow-hidden rounded-[18px] border border-[#e4ddd4] bg-white px-4 pb-3.5 pt-3.5 text-[12px] text-[#1c1916] transition-[border-color] hover:border-[#d4ccc2] dark:border-[#2c2824] dark:bg-[#1c1916] dark:text-[#f7f3ee] dark:hover:border-[#3a342e]"
      data-similar-explore-card=""
      data-venue={market.venue}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <MarketIcon market={iconMarket} className="size-10 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="min-w-0 text-[13px] font-medium leading-snug text-[#1c1916] dark:text-[#f7f3ee]">{heading || market.question}</p>
          {outcomeLabel ? (
            <p className="mt-0.5 min-w-0 text-[12px] leading-snug text-[#5c554c] dark:text-[#c4bdb3]">{outcomeLabel}</p>
          ) : null}
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5">
            <span className={PILL}>{venueLabel(market.venue)}</span>
            {tags.map((tag) => (
              <span key={tag} className={PILL}>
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
            className="inline-block max-w-[150px] truncate rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 py-0.5 text-[12px] font-medium text-[#1c1916] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#f7f3ee]"
          >
            {winner} won
          </span>
        ) : (
          <div className="flex items-baseline gap-1.5">
            <span className="text-[22px] font-semibold leading-none tabular-nums text-[#1c1916] dark:text-[#f7f3ee]">{chance(price ?? NaN)}</span>
            {price != null && Number.isFinite(price) ? (
              <span className="max-w-[72px] truncate text-[11px] text-[#6f675e] dark:text-[#9a9288]">{firstOutcome}</span>
            ) : (
              <span className="text-[11px] text-[#6f675e] dark:text-[#9a9288]">No trades yet</span>
            )}
            {market.change24h != null && market.change24h !== 0 ? (
              <span className="text-[11px] tabular-nums text-[#5c554c] dark:text-[#c8c0b6]">
                {market.change24h > 0 ? "▲" : "▼"}
                {Math.abs(Math.round(market.change24h * 100))}
              </span>
            ) : null}
          </div>
        )}
        <div className="min-w-0 text-right text-[11px] leading-4 text-[#6f675e] dark:text-[#9a9288]">
          <div className="truncate">
            <Closes market={closeMarket} now={Date.now()} />
          </div>
        </div>
      </div>

      {winner ? (
        <div className="mt-2 h-1.5" aria-hidden />
      ) : (
        <div className="mt-2" aria-hidden>
          <div className={cn("h-1.5 overflow-hidden rounded-full", price != null && Number.isFinite(price) ? "bg-[#e4ddd4] dark:bg-[#2c2824]" : "bg-[#efe8df] dark:bg-[#24201c]")}>
            {price != null && Number.isFinite(price) ? (
              <div className="h-full rounded-full bg-[#5c554c] dark:bg-[#c8c0b6]" style={{ width: `${Math.max(0, Math.min(100, price * 100))}%` }} />
            ) : null}
          </div>
        </div>
      )}
      {!winner && price != null && Number.isFinite(price) ? (
        <div className="mt-1 flex justify-between gap-2 text-[10px] text-[#6f675e] dark:text-[#9a9288]">
          <span className="truncate">{firstOutcome}</span>
          <span className="truncate">{secondOutcome}</span>
        </div>
      ) : (
        <div className="mt-1 h-[15px]" aria-hidden />
      )}

      <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#e4ddd4] pt-2.5 dark:border-[#2c2824]">
        <Stat label="24h vol">{usd(market.volume24h ?? NaN) ?? "—"}</Stat>
        <Stat label="Volume">{usd(market.volume ?? NaN) ?? "—"}</Stat>
        <Stat label={depth.label}>{depthText ?? "—"}</Stat>
      </div>
    </div>
  );
}
