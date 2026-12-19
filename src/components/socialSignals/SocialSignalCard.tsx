"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { sourceText } from "@/lib/centaur/sourceText";
import { actionPriceLabel, finiteNumber, priceQualifier } from "@/lib/socialSignals/enrichment";
import { cn } from "@/lib/utils";
import { formatAge } from "@/components/warRoom/format";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Skeleton } from "@/components/ui/skeleton";
import { InspectTraderDialog } from "@/components/socialSignals/InspectTraderDialog";

export type FeedAsset = {
  id?: number;
  name?: string;
  symbol?: string;
  slug?: string | null;
  logoUrl?: string | null;
  assetClass?: string | null;
  resolvedAssetClass?: string | null;
  className?: string | null;
};

export type FeedEvent = {
  id?: number;
  type?: string;
  direction?: string;
  price?: number | null;
  priceStatus?: string | null;
  quoteSymbol?: string | null;
  assumed?: boolean;
  retrospective?: boolean;
  positionId?: number;
  traderId?: number;
  assetId?: number;
  asset?: FeedAsset | null;
};

export type FeedView = {
  id?: number;
  direction?: string;
  traderId?: number;
  assetId?: number;
  asset?: FeedAsset | null;
};

export type FeedItem = {
  id?: string;
  writtenAt?: string;
  trader?: { id?: number; name?: string; slug?: string; avatarUrl?: string | null } | null;
  source?: {
    platform?: string;
    url?: string | null;
    text?: string | null;
    identity?: {
      displayName?: string;
      handle?: string;
      avatarUrl?: string | null;
      profileUrl?: string | null;
    } | null;
  } | null;
  events?: FeedEvent[];
  views?: FeedView[];
};

export type PositionEnrichment = {
  positionId: number;
  open?: boolean;
  openPrice?: number | null;
  currentPrice?: number | null;
  currentReturnPercentage?: number | null;
  return30d?: number | null;
  quoteSymbol?: string | null;
};

export type TraderEnrichment = {
  rank?: number | null;
  scoredPositionsCount?: number | null;
  averageReturnPercentage?: number | null;
  medianReturnPercentage?: number | null;
  winRatePercentage?: number | null;
  sharpeRatio?: number | null;
};

export type AssetRankEnrichment = {
  rank?: number | null;
  metricValue?: number | null;
  scoredPositionsCount?: number | null;
};

export type SignalEnrichment = {
  positions: Record<string, PositionEnrichment>;
  traders: Record<string, TraderEnrichment>;
  assets: Record<string, Record<string, AssetRankEnrichment>>;
};

type SourceKind = "x" | "telegram" | "other";

function sourceKind(platform?: string | null): SourceKind {
  const p = String(platform || "")
    .trim()
    .toUpperCase();
  if (p === "X" || p === "TWITTER") return "x";
  if (p === "TELEGRAM") return "telegram";
  return "other";
}

function platformLabel(platform?: string | null) {
  const kind = sourceKind(platform);
  if (kind === "x") return "X";
  if (kind === "telegram") return "Telegram";
  const raw = String(platform || "").trim();
  return raw || "Source";
}

function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <path
        fill="#111111"
        d="M5.4 11.7 16.9 7.3c.5-.2 1 .1.8.9l-2 9.2c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9Z"
      />
    </svg>
  );
}

function formatPriceNumber(value: number) {
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: abs >= 1 ? 2 : 0,
    maximumFractionDigits: digits,
  }).format(value);
}

function formatSignedPercent(value: number) {
  const abs = Math.abs(value);
  const digits = abs > 0 && abs < 1 ? 2 : abs >= 10 ? 0 : 1;
  const factor = 10 ** digits;
  let rounded = Math.round(value * factor) / factor;
  if (rounded === 0 && value !== 0) rounded = value > 0 ? 1 / factor : -1 / factor;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}`;
}

function formatMoney(value: number, quote?: string | null) {
  return `${quotePrefix(quote)}${formatPriceNumber(value)}${quoteSuffix(quote)}`;
}

function formatPlain(value: number, digits = 1) {
  return new Intl.NumberFormat("en", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value);
}

function quotePrefix(quote?: string | null) {
  const quoteSymbol = String(quote || "")
    .trim()
    .toUpperCase();
  if (quoteSymbol === "USD" || quoteSymbol === "USDT" || quoteSymbol === "USDC") return "$";
  return "";
}

function quoteSuffix(quote?: string | null) {
  const quoteSymbol = String(quote || "")
    .trim()
    .toUpperCase();
  if (!quoteSymbol || quoteSymbol === "USD" || quoteSymbol === "USDT" || quoteSymbol === "USDC") return "";
  return ` ${quoteSymbol}`;
}

function markForEvent(event: FeedEvent, enrichment: SignalEnrichment | null) {
  const positionId = Number(event.positionId);
  if (!Number.isSafeInteger(positionId) || positionId <= 0) return null;
  return enrichment?.positions?.[positionId] || enrichment?.positions?.[String(positionId)] || null;
}

function rankForAsset(
  assetIdRaw: unknown,
  traderIdRaw: unknown,
  enrichment: SignalEnrichment | null,
) {
  const assetId = Number(assetIdRaw);
  const traderId = Number(traderIdRaw);
  if (!Number.isSafeInteger(assetId) || assetId <= 0 || !Number.isSafeInteger(traderId) || traderId <= 0) {
    return null;
  }
  return (
    enrichment?.assets?.[assetId]?.[traderId] ||
    enrichment?.assets?.[String(assetId)]?.[traderId] ||
    enrichment?.assets?.[String(assetId)]?.[String(traderId)] ||
    null
  );
}

function AssetLogo({ logoUrl }: { logoUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      className="size-4 shrink-0 rounded-full bg-white object-contain"
      onError={() => setFailed(true)}
    />
  );
}

const PILL =
  "inline-flex shrink-0 items-center gap-1 rounded-full bg-[#2a2a2a] px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-[#d4d4d4]";
const TRADE_PILL = "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold";

function TradeBadges({
  direction,
  asset,
  event,
  viewOnly,
  mark,
  enriching,
  assetRank,
  inline = false,
  metricsOnly = false,
}: {
  direction?: string | null;
  asset?: FeedAsset | null;
  event?: FeedEvent | null;
  viewOnly?: boolean;
  mark?: PositionEnrichment | null;
  enriching: boolean;
  assetRank?: AssetRankEnrichment | null;
  inline?: boolean;
  metricsOnly?: boolean;
}) {
  const side = String(direction || "")
    .trim()
    .toLowerCase();
  const symbol = String(asset?.symbol || "").trim();
  const price = viewOnly ? null : finiteNumber(event?.price);
  const priceLabel = viewOnly ? null : actionPriceLabel(event?.type);
  const qualifier = viewOnly ? null : priceQualifier(event);
  const quote = event?.quoteSymbol || mark?.quoteSymbol;
  const openReturn = !viewOnly && mark?.open ? finiteNumber(mark.currentReturnPercentage) : null;
  const windowReturn = !viewOnly && mark && !mark.open ? finiteNumber(mark.return30d) : null;
  const returnValue = openReturn ?? windowReturn;
  const returnLabel = openReturn != null ? "Open return" : windowReturn != null ? "30D return" : null;
  const positive = (returnValue || 0) >= 0;
  const waitingReturn = Boolean(!viewOnly && event?.positionId && enriching && !mark);

  if (side !== "long" && side !== "short" && !symbol && price == null && returnValue == null && !waitingReturn) {
    return null;
  }

  const directionChip =
    side === "long" || side === "short" ? (
      <span
        data-trade-direction={side}
        className={cn(
          TRADE_PILL,
          side === "long" ? "bg-emerald-950 text-emerald-300" : "bg-[#3a1518] text-[#f07178]",
        )}
      >
        {side === "long" ? "Long" : "Short"}
        {side === "long" ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
      </span>
    ) : null;
  const assetChip = symbol ? (
    <span data-trade-asset={symbol} className={cn(TRADE_PILL, "bg-[#1c1c1c] font-semibold text-zinc-100")}>
      <AssetLogo logoUrl={asset?.logoUrl} />
      {symbol}
    </span>
  ) : null;
  const priceChip =
    price != null && priceLabel ? (
      <span data-trade-entry="" className={cn(TRADE_PILL, "bg-[#1c1c1c] font-medium text-zinc-200")}>
        {priceLabel}:{" "}
        <NumberTicker value={price} format={(n) => formatMoney(n, quote)} startOnView={false} duration={0.6} />
        {qualifier ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">{qualifier}</span>
        ) : null}
      </span>
    ) : null;
  const returnChip = waitingReturn ? (
    <Skeleton className="h-5 w-24 rounded-md bg-[#2a2a2a]" data-return-skeleton="" />
  ) : returnValue != null && returnLabel ? (
    <span data-trade-return={returnLabel} className={cn(TRADE_PILL, "bg-[#1c1c1c] font-medium text-zinc-200")}>
      <span className={cn("size-1.5 rounded-full", positive ? "bg-emerald-400" : "bg-rose-400")} aria-hidden />
      <span>
        {returnLabel}{" "}
        <span className={cn("font-semibold", positive ? "text-emerald-300" : "text-rose-300")}>
          <NumberTicker
            value={returnValue}
            format={formatSignedPercent}
            suffix="%"
            startOnView={false}
            duration={0.6}
          />
        </span>
      </span>
    </span>
  ) : null;
  const rankChip =
    assetRank?.rank != null && symbol ? (
      <span data-asset-rank="" className={cn(TRADE_PILL, "bg-[#1c1c1c] text-[10px] font-medium text-zinc-300")}>
        #
        <NumberTicker value={assetRank.rank} format={(n) => String(Math.round(n))} startOnView={false} duration={0.5} />
        {` on ${symbol}`}
      </span>
    ) : null;

  if (inline) {
    return (
      <>
        {metricsOnly ? null : directionChip}
        {metricsOnly ? null : assetChip}
        {priceChip || returnChip ? (
          <span className="inline-flex max-w-full flex-wrap items-center gap-1.5" data-trade-badge-row="">
            {priceChip}
            {returnChip}
          </span>
        ) : null}
        {rankChip}
      </>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-trade-badge-row="">
      {directionChip}
      {assetChip}
      {priceChip}
      {returnChip}
      {rankChip}
    </div>
  );
}

export function SocialSignalCard({
  item,
  enrichment,
  enriching,
  onBeforeInspect,
  onAfterInspect,
}: {
  item: FeedItem;
  enrichment: SignalEnrichment | null;
  enriching: boolean;
  onBeforeInspect: (opener: HTMLElement) => void;
  onAfterInspect: () => void;
}) {
  const identity = item.source?.identity;
  const traderName = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const age = formatAge(item.writtenAt);
  const events = Array.isArray(item.events) ? item.events : [];
  const views = Array.isArray(item.views) ? item.views : [];
  const extraEvents = events.slice(1);
  const extraViews = events.length ? views : views.slice(1);
  const leadEvent = events[0] || null;
  const leadView = !leadEvent ? views[0] || null : null;
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const kind = sourceKind(item.source?.platform);
  const designation = platformLabel(item.source?.platform);
  const traderId = Number(item.trader?.id);
  const stats =
    enrichment?.traders && Number.isSafeInteger(traderId) && traderId > 0
      ? enrichment.traders[traderId] || enrichment.traders[String(traderId)] || null
      : null;
  const [inspectOpen, setInspectOpen] = useState(false);

  return (
    <article
      className="flex min-w-0 flex-col overflow-hidden rounded-[22px] bg-[#1a1a1a] text-white shadow-[0_12px_40px_rgba(0,0,0,0.28)]"
      data-social-signal-card=""
      data-source-kind={kind}
      data-source-message-id={String(item.id || "")}
      data-trader-name={traderName}
    >
      <div className="flex flex-wrap items-center gap-1.5 px-3 pt-3" data-signal-top-row="">
        <div className="flex shrink-0 items-center gap-1.5" data-signal-lead-badges="">
          {age ? (
            <span className={PILL} data-signal-age="">
              {age}
            </span>
          ) : null}
          <span className={cn(PILL, "normal-case")} data-source-designation={designation} title={designation}>
            {kind === "telegram" ? <TelegramIcon className="size-3.5" /> : kind === "x" ? <XLogo className="size-3" /> : null}
            {designation}
          </span>
          {leadEvent ? (
            <TradeBadges
              inline
              direction={leadEvent.direction}
              asset={leadEvent.asset}
              viewOnly
              enriching={false}
            />
          ) : null}
          {leadView ? (
            <TradeBadges inline direction={leadView.direction} asset={leadView.asset} viewOnly enriching={false} />
          ) : null}
        </div>
        {leadEvent ? (
          <TradeBadges
            inline
            metricsOnly
            direction={leadEvent.direction}
            asset={leadEvent.asset}
            event={leadEvent}
            mark={markForEvent(leadEvent, enrichment)}
            enriching={enriching}
            assetRank={rankForAsset(leadEvent.assetId || leadEvent.asset?.id, leadEvent.traderId || traderId, enrichment)}
          />
        ) : null}
      </div>

      {extraEvents.length > 0 || extraViews.length > 0 ? (
        <div className="flex flex-col gap-1.5 px-3 pt-2">
          {extraEvents.map((event) => (
            <TradeBadges
              key={`e-${event.id ?? `${event.asset?.symbol}-${event.type}`}`}
              direction={event.direction}
              asset={event.asset}
              event={event}
              mark={markForEvent(event, enrichment)}
              enriching={enriching}
              assetRank={rankForAsset(event.assetId || event.asset?.id, event.traderId || traderId, enrichment)}
            />
          ))}
          {extraViews.map((view) => (
            <TradeBadges
              key={`v-${view.id ?? `${view.asset?.symbol}-${view.direction}`}`}
              direction={view.direction}
              asset={view.asset}
              viewOnly
              enriching={false}
            />
          ))}
        </div>
      ) : null}

      <div className="px-3 py-3">
        <div
          className="flex w-full items-center justify-center rounded-xl border border-[#2c2c2c] bg-[#101010] px-3 py-3"
          data-signal-text=""
        >
          <p className="text-center text-[13px] leading-relaxed text-[#e8e8e8] whitespace-pre-wrap break-words">
            {text}
          </p>
        </div>
      </div>

      <div className="mt-auto flex items-start gap-3 bg-[#0d0d0d] px-4 py-3.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          onClick={(event) => {
            if (!item.trader?.id) return;
            onBeforeInspect(event.currentTarget);
            setInspectOpen(true);
          }}
          disabled={!item.trader?.id}
        >
          <div className="size-10 shrink-0 overflow-hidden rounded-full bg-[#2a2a2a]">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                {String(traderName).slice(0, 2)}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-white">{traderName}</p>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {handle ? <p className="truncate text-[12px] text-[#9a9a9a]">{handle}</p> : null}
              <div className="contents text-[11px] text-[#b5b5b5]" data-trader-stats="">
              {stats?.rank != null ? (
                <span data-trader-rank="">
                  Prov. 30D #
                  <NumberTicker value={stats.rank} format={(n) => String(Math.round(n))} startOnView={false} duration={0.5} />
                </span>
              ) : null}
              {stats?.sharpeRatio != null ? (
                <span data-trader-sharpe="">
                  Sharpe{" "}
                  <NumberTicker value={stats.sharpeRatio} format={(n) => formatPlain(n, 2)} startOnView={false} duration={0.5} />
                </span>
              ) : null}
              {stats?.medianReturnPercentage != null ? (
                <span data-trader-median="">
                  Med{" "}
                  <NumberTicker
                    value={stats.medianReturnPercentage}
                    format={formatSignedPercent}
                    suffix="%"
                    startOnView={false}
                    duration={0.5}
                  />
                </span>
              ) : null}
              {stats?.winRatePercentage != null ? (
                <span data-trader-win="">
                  Win{" "}
                  <NumberTicker
                    value={stats.winRatePercentage}
                    format={(n) => formatPlain(n, 0)}
                    suffix="%"
                    startOnView={false}
                    duration={0.5}
                  />
                </span>
              ) : null}
              </div>
            </div>
          </div>
        </button>
        <InspectTraderDialog
          open={inspectOpen}
          onOpenChange={(open) => {
            setInspectOpen(open);
            if (!open) onAfterInspect();
          }}
          traderId={item.trader?.id}
          fallbackName={traderName}
        />
      </div>
    </article>
  );
}
