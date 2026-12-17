"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";

import { centaurAssetClasses } from "@/lib/centaur/config";
import { sourceText } from "@/lib/centaur/sourceText";
import { assetsFromFeedItem, relatedAssetCacheKey } from "@/lib/socialSignals/assets";
import { classBadgeClassName } from "@/lib/socialSignals/classBadge";
import { cn } from "@/lib/utils";
import { formatAge } from "@/components/warRoom/format";
import { SkeletonReveal } from "@/components/spectrumui/skeleton-reveal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InspectTraderDialog } from "@/components/socialSignals/InspectTraderDialog";
import {
  TradeSignalBadgeRow,
  usePositionMarks,
} from "@/components/socialSignals/TradeSignalBadges";
import {
  RelatedMarketCard,
  type SocialRelatedMarket,
} from "@/components/socialSignals/RelatedMarketCards";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const CLASS_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Stocks",
  indices: "Indices",
  commodities: "Commodities",
  fx: "FX",
};

const FILTERS = [
  { id: "all", label: "All classes", assetClass: null as string | null },
  ...centaurAssetClasses().map((assetClass) => ({
    id: assetClass,
    label: CLASS_LABELS[assetClass] || assetClass,
    assetClass,
  })),
];

type FilterId = string;

type ListedAsset = {
  id: number;
  symbol: string;
  name: string;
  assetClass?: string | null;
};

const SKELETON_BAR = "rounded bg-neutral-300 dark:bg-neutral-600";

const assetPickerCache = new Map<string, { results: ListedAsset[]; nextCursor: string | null }>();

function assetPickerCacheKey(assetClass: string | null, search: string, cursor: string | null) {
  return `${assetClass || ""}|${search.trim().toLowerCase()}|${cursor || ""}`;
}

async function fetchListedAssets({
  assetClass,
  search,
  cursor,
  signal,
}: {
  assetClass: string | null;
  search: string;
  cursor?: string | null;
  signal?: AbortSignal;
}) {
  const key = assetPickerCacheKey(assetClass, search, cursor || null);
  const cached = assetPickerCache.get(key);
  if (cached) return cached;
  const params = new URLSearchParams({ limit: "20" });
  if (assetClass) params.set("assetClass", assetClass);
  if (search.trim()) params.set("search", search.trim());
  if (cursor) params.set("cursor", cursor);
  const response = await fetch(`/api/centaur/assets?${params}`, { signal, cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success !== true) {
    throw new Error(body?.error?.message || "Could not load assets.");
  }
  const results = (Array.isArray(body?.data?.results) ? body.data.results : [])
    .map((row: ListedAsset) => ({
      id: Number(row.id),
      symbol: String(row.symbol || "").trim(),
      name: String(row.name || "").trim(),
      assetClass: row.assetClass || null,
    }))
    .filter((row: ListedAsset) => Number.isSafeInteger(row.id) && row.id > 0);
  const nextCursor = body?.data?.meta?.nextCursor ? String(body.data.meta.nextCursor) : null;
  const value = { results, nextCursor };
  assetPickerCache.set(key, value);
  return value;
}

type FeedAsset = {
  id?: number;
  name?: string;
  symbol?: string;
  slug?: string | null;
  logoUrl?: string | null;
  assetClass?: string | null;
  resolvedAssetClass?: string | null;
  className?: string | null;
};
type FeedEvent = {
  id?: number;
  type?: string;
  direction?: string;
  price?: number | null;
  quoteSymbol?: string | null;
  retrospective?: boolean;
  positionId?: number;
  traderId?: number;
  assetId?: number;
  asset?: FeedAsset | null;
};
type FeedView = {
  id?: number;
  direction?: string;
  assetId?: number;
  asset?: FeedAsset | null;
};
type FeedItem = {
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

export type { SocialRelatedMarket };

type VenueResult = {
  venue: string;
  status: "ok" | "unavailable";
  markets: SocialRelatedMarket[];
  error?: string | null;
};

type RelatedBundle = {
  cacheKey: string;
  asset: FeedAsset;
  polymarket: VenueResult;
  kalshi: VenueResult;
};

type FeedState =
  | { status: "loading" }
  | { status: "ready"; items: FeedItem[]; requestId?: string | null }
  | { status: "empty"; requestId?: string | null }
  | { status: "error"; message: string; code?: string };

const relatedClientCache = new Map<string, RelatedBundle>();
const relatedInflight = new Map<string, Promise<RelatedBundle | null>>();

type SourceKind = "twitter" | "telegram" | "other";

function sourceKind(platform?: string | null): SourceKind {
  const p = String(platform || "")
    .trim()
    .toUpperCase();
  if (p === "X" || p === "TWITTER") return "twitter";
  if (p === "TELEGRAM") return "telegram";
  return "other";
}

function platformLabel(platform?: string | null) {
  const kind = sourceKind(platform);
  if (kind === "twitter") return "Twitter";
  if (kind === "telegram") return "Telegram";
  const raw = String(platform || "").trim();
  return raw || "Source";
}

function bundleReusable(row: RelatedBundle | undefined) {
  if (!row) return false;
  return row.polymarket?.status === "ok" || row.kalshi?.status === "ok";
}

async function loadRelatedForAssets(assets: FeedAsset[]): Promise<Map<string, RelatedBundle>> {
  const needed: FeedAsset[] = [];
  const pending: Promise<unknown>[] = [];
  for (const asset of assets) {
    const key = relatedAssetCacheKey(asset);
    if (bundleReusable(relatedClientCache.get(key))) continue;
    const inflight = relatedInflight.get(key);
    if (inflight) {
      pending.push(inflight);
      continue;
    }
    needed.push(asset);
  }
  if (needed.length) {
    const batch = (async () => {
      const res = await fetch("/api/social-signals/related-markets", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ assets: needed }),
      });
      const body = await res.json().catch(() => ({}));
      const results = Array.isArray(body?.results) ? (body.results as RelatedBundle[]) : [];
      for (let i = 0; i < needed.length; i += 1) {
        const row = results[i];
        if (!row) continue;
        const requestKey = relatedAssetCacheKey(needed[i]);
        if (bundleReusable(row)) relatedClientCache.set(requestKey, row);
        if (row.cacheKey && bundleReusable(row)) relatedClientCache.set(row.cacheKey, row);
      }
    })();
    for (const asset of needed) {
      const key = relatedAssetCacheKey(asset);
      const job = batch.then(() => relatedClientCache.get(key) || null);
      relatedInflight.set(key, job);
      pending.push(job.finally(() => relatedInflight.delete(key)));
    }
  }
  await Promise.all(pending);
  const out = new Map<string, RelatedBundle>();
  for (const asset of assets) {
    const key = relatedAssetCacheKey(asset);
    const hit = relatedClientCache.get(key);
    if (hit) out.set(key, hit);
  }
  return out;
}

const relatedBatchQueue: FeedAsset[] = [];
let relatedBatchTimer: ReturnType<typeof setTimeout> | null = null;
const relatedBatchWaiters: Array<() => void> = [];

function enqueueRelatedAssets(assets: FeedAsset[]) {
  relatedBatchQueue.push(...assets);
  if (relatedBatchTimer) return;
  relatedBatchTimer = setTimeout(() => {
    relatedBatchTimer = null;
    const batch = relatedBatchQueue.splice(0, relatedBatchQueue.length);
    const waiters = relatedBatchWaiters.splice(0, relatedBatchWaiters.length);
    void loadRelatedForAssets(batch).finally(() => {
      for (const done of waiters) done();
    });
  }, 40);
}

function loadVisibleRelatedAssets(assets: FeedAsset[]) {
  return new Promise<Map<string, RelatedBundle>>((resolve) => {
    enqueueRelatedAssets(assets);
    relatedBatchWaiters.push(() => {
      void loadRelatedForAssets(assets).then(resolve);
    });
  });
}

function TwitterIcon({ className }: { className?: string }) {
  return (
    <svg
      stroke="currentColor"
      fill="currentColor"
      strokeWidth="0"
      viewBox="0 0 24 24"
      height="1em"
      width="1em"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
    >
      <path fill="none" d="M0 0h24v24H0z" />
      <path d="M22.162 5.656a8.384 8.384 0 0 1-2.402.658A4.196 4.196 0 0 0 21.6 4c-.82.488-1.719.83-2.656 1.015a4.182 4.182 0 0 0-7.126 3.814 11.874 11.874 0 0 1-8.62-4.37 4.168 4.168 0 0 0-.566 2.103c0 1.45.738 2.731 1.86 3.481a4.168 4.168 0 0 1-1.894-.523v.052a4.185 4.185 0 0 0 3.355 4.101 4.21 4.21 0 0 1-1.89.072A4.185 4.185 0 0 0 7.97 16.65a8.394 8.394 0 0 1-6.191 1.732 11.83 11.83 0 0 0 6.41 1.88c7.693 0 11.9-6.373 11.9-11.9 0-.18-.005-.362-.013-.54a8.496 8.496 0 0 0 2.087-2.165z" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <path
        fill="var(--card)"
        d="M5.4 11.7 16.9 7.3c.5-.2 1 .1.8.9l-2 9.2c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9Z"
      />
    </svg>
  );
}

function SourceGlyph({ kind, className }: { kind: SourceKind; className?: string }) {
  if (kind === "telegram") return <TelegramIcon className={className} />;
  if (kind === "twitter") return <TwitterIcon className={className} />;
  return (
    <span className={cn("text-[10px] font-semibold uppercase tracking-wide", className)} aria-hidden>
      •
    </span>
  );
}

function SignalSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm" data-signal-skeleton="">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className={cn("size-12 shrink-0 rounded-full", SKELETON_BAR)} />
          <div className="min-w-0 space-y-2">
            <div className={cn("h-3.5 w-28", SKELETON_BAR)} />
            <div className={cn("h-3 w-20", SKELETON_BAR)} />
          </div>
        </div>
        <div className={cn("h-5 w-16", SKELETON_BAR)} />
      </div>
      <div className="mt-4 space-y-2">
        <div className={cn("h-3.5 w-full", SKELETON_BAR)} />
        <div className={cn("h-3.5 w-5/6", SKELETON_BAR)} />
        <div className={cn("h-3.5 w-2/3", SKELETON_BAR)} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <div className={cn("h-7 w-28 rounded-full", SKELETON_BAR)} />
        <div className={cn("h-7 w-24 rounded-full", SKELETON_BAR)} />
      </div>
    </div>
  );
}

function FeedSkeletons() {
  return (
    <div className="grid w-full min-w-0 gap-3 px-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:px-4" aria-label="Loading social signals">
      <div className="flex min-w-0 flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <SignalSkeleton key={i} />
        ))}
      </div>
      <div className="hidden min-w-0 rounded-xl border border-border bg-card p-4 md:block">
        <div className={cn("h-4 w-40", SKELETON_BAR)} />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className={cn("h-40 rounded-lg", SKELETON_BAR)} />
          <div className={cn("h-40 rounded-lg", SKELETON_BAR)} />
        </div>
      </div>
    </div>
  );
}

function messageId(item: FeedItem) {
  return String(item.id || "").trim();
}

function assetIdOf(asset: FeedAsset | null | undefined) {
  const id = Number(asset?.id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}


function venueMarkets(related: RelatedBundle | null, venue: "polymarket" | "kalshi") {
  const block = related?.[venue];
  if (!block || block.status === "unavailable") return [];
  return Array.isArray(block.markets) ? block.markets : [];
}

function RelatedMarketsPanel({
  item,
  asset,
  assets,
  related,
  loading,
  onSelectAsset,
  onExploreMarket,
  onResearchHolder,
  onCompareKalshi,
}: {
  item: FeedItem | null;
  asset: FeedAsset | null;
  assets: FeedAsset[];
  related: RelatedBundle | null;
  loading: boolean;
  onSelectAsset: (assetId: number) => void;
  onExploreMarket?: (market: SocialRelatedMarket) => void;
  onResearchHolder?: (market: SocialRelatedMarket) => void;
  onCompareKalshi?: (market: SocialRelatedMarket) => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const identity = item?.source?.identity;
  const traderName = item?.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const symbol = String(asset?.symbol || asset?.name || "asset").trim() || "asset";
  const poly = venueMarkets(related, "polymarket");
  const kalshi = venueMarkets(related, "kalshi");
  const featured = [poly[0], kalshi[0]].filter(Boolean) as SocialRelatedMarket[];
  const rest = [...poly.slice(1), ...kalshi.slice(1)];
  const waiting = Boolean(asset && loading && !related);
  const lookupFailed = Boolean(asset && !loading && !related);
  const polymarketFailed = related?.polymarket?.status === "unavailable";
  const none =
    Boolean(asset) &&
    !waiting &&
    !lookupFailed &&
    !featured.length &&
    !rest.length &&
    related?.polymarket?.status !== "unavailable";

  useEffect(() => {
    setMoreOpen(false);
  }, [item?.id, asset?.id]);

  return (
    <section
      className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card"
      data-related-panel=""
      data-related-asset={assetIdOf(asset) || ""}
      data-selected-trader={traderName}
    >
      <div className="border-b border-border/70 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Selected signal</p>
        <h2 className="mt-1 text-lg font-semibold text-foreground">Related markets</h2>
        <p className="mt-0.5 text-sm text-foreground/80">
          {item ? `${traderName} · ${symbol}` : "Select a signal"}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          Related markets for this asset. A related contract is not the same underlying, and a short call does not imply a Yes or No side.
        </p>
        {assets.length > 1 ? (
          <div className="mt-3 flex flex-wrap gap-1.5" data-panel-asset-switch="">
            {assets.map((row) => {
              const id = assetIdOf(row);
              if (!id) return null;
              const on = id === assetIdOf(asset);
              return (
                <button
                  key={id}
                  type="button"
                  data-panel-asset={row.symbol || id}
                  aria-pressed={on}
                  onClick={() => onSelectAsset(id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[12px] font-medium",
                    on ? "bg-violet-500 text-white" : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                >
                  {row.symbol || row.name || "Asset"}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!item ? (
          <p className="text-sm text-muted-foreground">Select a signal to see related markets.</p>
        ) : !asset ? (
          <p className="text-sm text-muted-foreground">No assets on this post.</p>
        ) : waiting ? (
          <p className="text-sm text-muted-foreground" data-related-loading="">
            Loading related markets…
          </p>
        ) : lookupFailed ? (
          <p className="text-sm text-muted-foreground">Related market lookup unavailable. The signal stays selected.</p>
        ) : none ? (
          <p className="text-sm text-foreground" data-no-related-markets="">
            No related markets for {symbol}.
          </p>
        ) : (
          <div className="space-y-3">
            {polymarketFailed && !poly.length ? (
              <p className="text-[12px] text-muted-foreground">Polymarket unavailable</p>
            ) : null}
            {featured.length ? (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2" data-featured-markets="">
                {featured.map((market) => (
                  <RelatedMarketCard
                    key={`${market.venue}-${market.conditionId || market.ticker || market.question}`}
                    market={market}
                    compact
                    onExploreMarket={onExploreMarket}
                    onResearchHolder={onResearchHolder}
                    onCompareKalshi={onCompareKalshi}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-foreground" data-no-related-markets="">
                No related markets for {symbol}.
              </p>
            )}
            {rest.length ? (
              <div>
                <button
                  type="button"
                  className="text-[12px] font-medium text-foreground"
                  data-more-related=""
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((value) => !value)}
                >
                  {moreOpen ? "Hide related markets" : "More related markets"}
                </button>
                {moreOpen ? (
                  <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2" data-more-related-list="">
                    {rest.map((market) => (
                      <RelatedMarketCard
                        key={`${market.venue}-${market.conditionId || market.ticker || market.question}`}
                        market={market}
                        compact
                        onExploreMarket={onExploreMarket}
                        onResearchHolder={onResearchHolder}
                        onCompareKalshi={onCompareKalshi}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function SignalCard({
  item,
  selected,
  selectedAssetId,
  onSelect,
  onSelectAsset,
  onBeforeInspect,
  onAfterInspect,
  mobilePanel,
}: {
  item: FeedItem;
  selected: boolean;
  selectedAssetId: number | null;
  onSelect: () => void;
  onSelectAsset: (assetId: number) => void;
  onBeforeInspect: (opener: HTMLElement) => void;
  onAfterInspect: () => void;
  mobilePanel?: ReactNode;
}) {
  const identity = item.source?.identity;
  const traderName = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const age = formatAge(item.writtenAt);
  const sourceUrl = item.source?.url || identity?.profileUrl || null;
  const events = Array.isArray(item.events) ? item.events : [];
  const views = Array.isArray(item.views) ? item.views : [];
  const positionIds = events
    .map((event) => Number(event.positionId))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  const traderIds = [Number(item.trader?.id), ...events.map((event) => Number(event.traderId))].filter(
    (id) => Number.isSafeInteger(id) && id > 0,
  );
  const positionMarks = usePositionMarks(positionIds, traderIds);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const kind = sourceKind(item.source?.platform);
  const designation = platformLabel(item.source?.platform);
  const longText = text.length > 140;
  const preview = expanded || !longText ? text : `${text.slice(0, 140).trimEnd()}…`;

  return (
    <article
      className="min-w-0"
      data-social-signal-card=""
      data-source-kind={kind}
      data-source-message-id={messageId(item)}
      data-selected-post={selected ? "true" : "false"}
      data-trader-name={traderName}
    >
      <div
        className={cn(
          "relative flex min-w-0 cursor-pointer flex-col gap-2 overflow-hidden rounded-xl border bg-card p-3 text-foreground shadow-sm",
          selected ? "border-violet-500" : "border-border",
        )}
        data-tweet-card=""
        onClick={onSelect}
      >
        <div className="flex flex-row items-start justify-between tracking-normal">
          <div className="flex min-w-0 items-center space-x-3">
            <div className="size-12 shrink-0 overflow-hidden rounded-full border border-border/50 bg-muted">
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatar} alt="" className="size-full object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {String(traderName).slice(0, 2)}
                </span>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate font-medium text-foreground">{traderName}</span>
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                {handle ? <span className="truncate">{handle}</span> : null}
                {handle && age ? <span aria-hidden>·</span> : null}
                {age ? <span className="whitespace-nowrap">{age}</span> : null}
              </div>
            </div>
          </div>
          <div
            className="flex shrink-0 items-center gap-1.5 text-muted-foreground"
            data-source-designation={designation}
            title={designation}
          >
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-foreground"
                onClick={(event) => event.stopPropagation()}
              >
                <span className="sr-only">{`Open original ${designation} post`}</span>
                <span className="text-[11px] font-medium">{designation}</span>
                <SourceGlyph kind={kind} className="size-5 transition-all ease-in-out hover:scale-105" />
              </a>
            ) : (
              <>
                <span className="text-[11px] font-medium">{designation}</span>
                <SourceGlyph kind={kind} className="size-5" />
              </>
            )}
          </div>
        </div>

        <p className="whitespace-pre-wrap text-[13px] leading-relaxed tracking-normal break-words text-foreground">{preview}</p>
        {longText ? (
          <button
            type="button"
            className="w-fit text-[12px] font-medium text-muted-foreground hover:text-foreground"
            onClick={(event) => {
              event.stopPropagation();
              setExpanded((value) => !value);
            }}
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        ) : null}

        {(events.length > 0 || views.length > 0) && (
          <ul className="flex flex-col gap-1.5" aria-label="Trading activity">
            {events.map((event) => {
              const mark = event.positionId ? positionMarks.get(event.positionId) : null;
              const entryPrice = mark?.openPrice ?? (String(event.type || "").toLowerCase() === "open" ? event.price : null);
              const entryQuote = mark?.quoteSymbol || event.quoteSymbol;
              const livePnl = mark?.currentReturnPercentage;
              const windowPnl = mark?.windowReturn;
              const pnlPercent = livePnl ?? windowPnl?.returnPercentage ?? null;
              const pnlWindow = livePnl == null && windowPnl?.window ? windowPnl.window : null;
              return (
                <TradeSignalBadgeRow
                  key={`e-${event.id ?? `${event.asset?.symbol}-${event.type}`}`}
                  direction={event.direction}
                  asset={event.asset}
                  entryPrice={entryPrice}
                  entryQuote={entryQuote}
                  pnlPercent={pnlPercent}
                  pnlWindow={pnlWindow}
                  retrospective={event.retrospective}
                  selected={selected && assetIdOf(event.asset) === selectedAssetId}
                  onSelect={() => {
                    const id = assetIdOf(event.asset) || Number(event.assetId);
                    if (Number.isSafeInteger(id) && id > 0) onSelectAsset(id);
                    else onSelect();
                  }}
                />
              );
            })}
            {views.map((view) => (
              <TradeSignalBadgeRow
                key={`v-${view.id ?? `${view.asset?.symbol}-${view.direction}`}`}
                direction={view.direction}
                asset={view.asset}
                selected={selected && assetIdOf(view.asset) === selectedAssetId}
                onSelect={() => {
                  const id = assetIdOf(view.asset) || Number(view.assetId);
                  if (Number.isSafeInteger(id) && id > 0) onSelectAsset(id);
                  else onSelect();
                }}
              />
            ))}
          </ul>
        )}

        {item.trader?.id ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-fit border border-zinc-400 bg-white px-3 text-[12px] font-semibold text-zinc-950 shadow-sm hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-500 dark:bg-zinc-900 dark:text-zinc-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            onClick={(event) => {
              event.stopPropagation();
              onBeforeInspect(event.currentTarget);
              setInspectOpen(true);
            }}
          >
            Inspect trader
          </Button>
        ) : null}
        <InspectTraderDialog
          open={inspectOpen}
          onOpenChange={(open) => {
            setInspectOpen(open);
            if (!open) onAfterInspect();
          }}
          traderId={item.trader?.id}
          fallbackName={traderName}
        />

        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            data-original-post=""
            className="inline-flex text-[12px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            Original post
          </a>
        ) : null}
      </div>
      {mobilePanel}
    </article>
  );
}

function assetSelectionLabel(selected: ListedAsset[]) {
  if (!selected.length) return "All assets";
  if (selected.length === 1) return `${selected[0].symbol} · ${selected[0].name}`;
  return `${selected.length} assets`;
}

function AssetPicker({
  assetClass,
  selected,
  onChange,
}: {
  assetClass: string | null;
  selected: ListedAsset[];
  onChange: (assets: ListedAsset[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<ListedAsset[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    void fetchListedAssets({
      assetClass,
      search: debounced,
      signal: controller.signal,
    })
      .then((page) => {
        if (seq !== requestSeq.current) return;
        setResults(page.results);
        setNextCursor(page.nextCursor);
      })
      .catch((err) => {
        if (controller.signal.aborted || seq !== requestSeq.current) return;
        setResults([]);
        setNextCursor(null);
        setError(err instanceof Error ? err.message : "Could not load assets.");
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false);
      });
    return () => controller.abort();
  }, [open, assetClass, debounced]);

  const loadMore = () => {
    if (!nextCursor || loading) return;
    const seq = requestSeq.current;
    setLoading(true);
    void fetchListedAssets({ assetClass, search: debounced, cursor: nextCursor })
      .then((page) => {
        if (seq !== requestSeq.current) return;
        setResults((prev) => {
          const seen = new Set(prev.map((row) => row.id));
          return [...prev, ...page.results.filter((row) => !seen.has(row.id))];
        });
        setNextCursor(page.nextCursor);
      })
      .catch((err) => {
        if (seq !== requestSeq.current) return;
        setError(err instanceof Error ? err.message : "Could not load more assets.");
      })
      .finally(() => {
        if (seq === requestSeq.current) setLoading(false);
      });
  };

  const selectedIds = new Set(selected.map((asset) => asset.id));
  const label = assetSelectionLabel(selected);

  const toggleAsset = (asset: ListedAsset) => {
    if (selectedIds.has(asset.id)) {
      onChange(selected.filter((row) => row.id !== asset.id));
      return;
    }
    onChange([...selected, asset]);
  };

  return (
    <div className="flex min-w-0 items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex min-w-[12rem] max-w-[16rem] items-center justify-between gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-left text-[12px] font-medium text-foreground"
            data-asset-picker=""
            data-selected-asset-ids={selected.map((asset) => asset.id).join(",")}
            aria-label="Filter by asset"
            aria-haspopup="listbox"
            aria-expanded={open}
          >
            <span className="truncate">{label}</span>
            <span className="text-muted-foreground">▾</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="center" className="w-80 p-0">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder={assetClass ? `Search ${CLASS_LABELS[assetClass] || assetClass}…` : "Search assets…"}
              value={query}
              onValueChange={setQuery}
            />
            <CommandList>
              <CommandEmpty>{loading ? "Loading assets…" : error || "No assets found."}</CommandEmpty>
              <CommandGroup>
                <CommandItem
                  value="all-assets"
                  onSelect={() => {
                    onChange([]);
                  }}
                  data-asset-clear=""
                >
                  <span className="w-4 shrink-0 text-center text-[11px]">{selected.length ? "" : "✓"}</span>
                  All assets
                </CommandItem>
                {results.map((asset) => {
                  const on = selectedIds.has(asset.id);
                  return (
                    <CommandItem
                      key={asset.id}
                      value={`${asset.id}-${asset.symbol}-${asset.name}`}
                      onSelect={() => toggleAsset(asset)}
                      data-asset-id={asset.id}
                      data-asset-class={asset.assetClass || ""}
                      data-asset-selected={on ? "true" : "false"}
                      aria-selected={on}
                    >
                      <span className="w-4 shrink-0 text-center text-[11px]">{on ? "✓" : ""}</span>
                      <span className="truncate">
                        {asset.symbol} · {asset.name}
                      </span>
                      {asset.assetClass ? (
                        <Badge variant="outline" className={cn("ml-auto", classBadgeClassName(asset.assetClass))}>
                          {CLASS_LABELS[asset.assetClass] || asset.assetClass}
                        </Badge>
                      ) : null}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              {nextCursor ? (
                <button
                  type="button"
                  onClick={loadMore}
                  className="w-full px-3 py-2 text-left text-[12px] font-medium text-muted-foreground hover:text-foreground"
                >
                  {loading ? "Loading…" : "Load more"}
                </button>
              ) : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {selected.length ? (
        <button
          type="button"
          onClick={() => onChange([])}
          className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          Clear
        </button>
      ) : null}
    </div>
  );
}

/**
 * Landing `#demo` Social Signals surface — Centaur curated partner feed POC.
 */
export function SocialSignalsDemo({
  className,
  onOpenRelatedMarket,
  onResearchHolder,
  onCompareKalshi,
}: {
  className?: string;
  onOpenRelatedMarket?: (market: SocialRelatedMarket) => void;
  onResearchHolder?: (market: SocialRelatedMarket) => void;
  onCompareKalshi?: (market: SocialRelatedMarket) => void;
}) {
  const [filterId, setFilterId] = useState<FilterId>("all");
  const [selectedAssets, setSelectedAssets] = useState<ListedAsset[]>([]);
  const [feedCursor, setFeedCursor] = useState<string | null>(null);
  const [nextFeedCursor, setNextFeedCursor] = useState<string | null>(null);
  const [state, setState] = useState<FeedState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
  const [relatedMap, setRelatedMap] = useState<Map<string, RelatedBundle>>(new Map());
  const [relatedLoading, setRelatedLoading] = useState(false);
  const feedSeq = useRef(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const restoreRef = useRef<{
    windowY: number;
    listTop: number;
    focus: HTMLElement | null;
  } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const active = FILTERS.find((f) => f.id === filterId) || FILTERS[0];
  const feedLoading = state.status === "loading";

  const load = useCallback(
    async (
      assetClass: string | null,
      assetIds: number[],
      cursor: string | null,
      signal: AbortSignal,
      keepVisible: boolean,
    ) => {
      const seq = ++feedSeq.current;
      if (keepVisible) {
        setRefreshing(true);
        setRefreshError(null);
      } else {
        setState({ status: "loading" });
        setRefreshError(null);
      }
      const fail = (message: string, code?: string) => {
        if (keepVisible && (stateRef.current.status === "ready" || stateRef.current.status === "empty")) {
          setRefreshError(message);
          return;
        }
        setState({ status: "error", code, message });
      };
      try {
        const params = new URLSearchParams({ limit: "40" });
        if (assetClass) params.set("assetClass", assetClass);
        if (assetIds.length) params.set("assetIds", assetIds.join(","));
        if (cursor) params.set("cursor", cursor);
        const response = await fetch(`/api/centaur/feed?${params}`, {
          signal,
          cache: "no-store",
        });
        const body = await response.json().catch(() => null);
        if (signal.aborted || seq !== feedSeq.current) return;
        if (!response.ok || body?.success !== true) {
          fail(
            body?.error?.message ||
              (response.status === 503
                ? "Centaur REST is not configured on this environment."
                : "Could not load social signals."),
            body?.error?.code,
          );
          return;
        }
        const items = Array.isArray(body?.data?.results) ? (body.data.results as FeedItem[]) : [];
        const upcoming = body?.data?.meta?.nextCursor ? String(body.data.meta.nextCursor) : null;
        setNextFeedCursor(upcoming);
        setRefreshError(null);
        if (!items.length) {
          setState({ status: "empty", requestId: body?.requestId });
          return;
        }
        setState({ status: "ready", items, requestId: body?.requestId });
      } catch (error) {
        if (signal.aborted || seq !== feedSeq.current) return;
        fail(error instanceof Error ? error.message : "Could not load social signals.");
      } finally {
        if (seq === feedSeq.current) setRefreshing(false);
      }
    },
    [],
  );

  const selectedAssetKey = selectedAssets.map((asset) => asset.id).join(",");

  useEffect(() => {
    const controller = new AbortController();
    const assetIds = selectedAssetKey
      ? selectedAssetKey.split(",").map((value) => Number(value)).filter((value) => Number.isSafeInteger(value) && value > 0)
      : [];
    const keepVisible = stateRef.current.status === "ready" || stateRef.current.status === "empty";
    void load(active.assetClass, assetIds, feedCursor, controller.signal, keepVisible);
    return () => controller.abort();
  }, [active.assetClass, selectedAssetKey, feedCursor, load, reloadKey]);

  const items = state.status === "ready" ? state.items : [];

  useEffect(() => {
    if (state.status !== "ready") return;
    const still = items.find((item) => messageId(item) && messageId(item) === selectedMessageId) || null;
    const nextItem = still || items[0] || null;
    const nextId = nextItem ? messageId(nextItem) : null;
    if (nextId !== selectedMessageId) setSelectedMessageId(nextId);
    const assets = nextItem ? (assetsFromFeedItem(nextItem) as FeedAsset[]) : [];
    const assetStill = assets.find((asset) => assetIdOf(asset) === selectedAssetId) || null;
    const nextAssetId = assetIdOf(assetStill || assets[0] || null);
    if (nextAssetId !== selectedAssetId) setSelectedAssetId(nextAssetId);
  }, [state.status, items, selectedMessageId, selectedAssetId]);

  const selectedItem = items.find((item) => messageId(item) === selectedMessageId) || null;
  const selectedAssetsOnPost = useMemo(
    () => (selectedItem ? (assetsFromFeedItem(selectedItem) as FeedAsset[]) : []),
    [selectedItem],
  );
  const selectedAsset =
    selectedAssetsOnPost.find((asset) => assetIdOf(asset) === selectedAssetId) || selectedAssetsOnPost[0] || null;
  const selectedRelatedKey = selectedAsset ? relatedAssetCacheKey(selectedAsset) : "";

  useEffect(() => {
    if (!selectedAsset) return undefined;
    let cancelled = false;
    const key = relatedAssetCacheKey(selectedAsset);
    const cached = relatedClientCache.get(key);
    if (bundleReusable(cached)) {
      setRelatedMap((prev) => {
        if (prev.get(key) === cached) return prev;
        const next = new Map(prev);
        next.set(key, cached as RelatedBundle);
        return next;
      });
      setRelatedLoading(false);
      return undefined;
    }
    setRelatedLoading(true);
    void loadVisibleRelatedAssets([selectedAsset])
      .then((map) => {
        if (cancelled) return;
        setRelatedMap((prev) => {
          const next = new Map(prev);
          for (const [assetKey, bundle] of map) next.set(assetKey, bundle);
          return next;
        });
      })
      .finally(() => {
        if (!cancelled) setRelatedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedAsset, selectedRelatedKey]);

  const selectPost = (item: FeedItem, assetId?: number | null) => {
    const id = messageId(item);
    if (id) setSelectedMessageId(id);
    const assets = assetsFromFeedItem(item) as FeedAsset[];
    const chosen =
      (assetId ? assets.find((asset) => assetIdOf(asset) === assetId) : null) ||
      (messageId(item) === selectedMessageId
        ? assets.find((asset) => assetIdOf(asset) === selectedAssetId)
        : null) ||
      assets[0] ||
      null;
    setSelectedAssetId(assetIdOf(chosen));
  };

  const beforeInspect = (opener: HTMLElement) => {
    restoreRef.current = {
      windowY: window.scrollY,
      listTop: listRef.current?.scrollTop || 0,
      focus: opener,
    };
  };

  const afterInspect = () => {
    const saved = restoreRef.current;
    requestAnimationFrame(() => {
      if (!saved) return;
      window.scrollTo(0, saved.windowY);
      if (listRef.current) listRef.current.scrollTop = saved.listTop;
      saved.focus?.focus();
    });
  };

  const onSelectClass = (nextId: FilterId) => {
    setFilterId(nextId);
    setSelectedAssets([]);
    setFeedCursor(null);
    setNextFeedCursor(null);
  };

  const onSelectAssets = (assets: ListedAsset[]) => {
    setSelectedAssets(assets);
    setFeedCursor(null);
    setNextFeedCursor(null);
  };

  const related = selectedRelatedKey
    ? relatedMap.get(selectedRelatedKey) || relatedClientCache.get(selectedRelatedKey) || null
    : null;

  const panel = (
    <RelatedMarketsPanel
      item={selectedItem}
      asset={selectedAsset}
      assets={selectedAssetsOnPost}
      related={related}
      loading={relatedLoading}
      onSelectAsset={(assetId) => {
        if (selectedItem) selectPost(selectedItem, assetId);
      }}
      onExploreMarket={onOpenRelatedMarket}
      onResearchHolder={onResearchHolder}
      onCompareKalshi={onCompareKalshi}
    />
  );

  const revealed =
    state.status === "error" ? (
      <div className="flex flex-col items-start gap-3 px-5 py-10 sm:px-8">
        <p className="text-sm font-medium text-foreground">Signals unavailable</p>
        <p className="max-w-lg text-[13px] leading-relaxed text-muted-foreground">{state.message}</p>
        {state.code === "NOT_CONFIGURED" ? (
          <p className="max-w-lg text-[12px] text-muted-foreground">
            Add <code className="rounded bg-muted px-1 py-0.5 text-[11px]">CENTAUR_REST_DEV</code> to
            the server environment, then refresh.
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => setReloadKey((n) => n + 1)}
          className="rounded-full border border-border bg-background px-3.5 py-1.5 text-[12px] font-medium text-foreground transition hover:bg-muted"
        >
          Try again
        </button>
      </div>
    ) : state.status === "empty" ? (
      <div className="px-5 py-10 text-[13px] text-muted-foreground sm:px-8" data-social-empty="">
        No new signals for this filter. Try All, or refresh in a moment.
      </div>
    ) : state.status === "ready" ? (
      <div className="grid min-w-0 gap-3 px-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:px-4" data-social-workspace="">
        <div ref={listRef} className="flex min-w-0 flex-col gap-3 md:max-h-[min(70svh,42rem)] md:overflow-y-auto" data-signal-feed="">
          {state.items.map((item) => {
            const id = messageId(item);
            const selected = Boolean(id && id === selectedMessageId);
            return (
              <SignalCard
                key={id || `${item.writtenAt}-${item.trader?.id}`}
                item={item}
                selected={selected}
                selectedAssetId={selectedAssetId}
                onSelect={() => selectPost(item)}
                onSelectAsset={(assetId) => selectPost(item, assetId)}
                onBeforeInspect={beforeInspect}
                onAfterInspect={afterInspect}
                mobilePanel={selected ? <div className="mt-3 min-w-0 md:hidden">{panel}</div> : null}
              />
            );
          })}
          {nextFeedCursor ? (
            <button
              type="button"
              onClick={() => setFeedCursor(nextFeedCursor)}
              className="mx-auto rounded-full border border-border bg-background px-4 py-1.5 text-[12px] font-medium text-foreground"
            >
              Load more
            </button>
          ) : null}
        </div>
        <div className="hidden min-w-0 md:block md:sticky md:top-0">{panel}</div>
      </div>
    ) : (
      <FeedSkeletons />
    );

  return (
    <div
      className={cn(
        "flex h-full min-h-[max(32rem,min(88svh,58rem))] w-full min-w-0 flex-col overflow-x-hidden bg-[#f5f5f5] dark:bg-[#161616]",
        className,
      )}
      data-social-signals-demo=""
      data-selected-message={selectedMessageId || ""}
      data-selected-asset-id={selectedAssetId || ""}
    >
      <div className="sticky top-0 z-10 border-b border-border/70 bg-[#f5f5f5]/95 backdrop-blur dark:bg-[#161616]/95">
        <div className="flex items-start justify-between gap-3 px-4 pt-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-foreground">Social Signals · Powered by Centaur</p>
            <p className="mt-0.5 text-sm text-foreground/80">verified trades and positioning from notable traders on X and Telegram</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 shrink-0"
            onClick={() => setReloadKey((n) => n + 1)}
            aria-label="Refresh"
            data-social-refresh=""
          >
            <RefreshCw className={cn("size-3.5", refreshing ? "animate-spin" : "")} />
            Refresh
          </Button>
        </div>
        <div
          className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5"
          data-social-filter-row=""
        >
          <div
            role="tablist"
            aria-label="Asset class filters"
            className="flex min-w-0 flex-wrap items-center gap-1.5"
          >
            {FILTERS.map((filter) => {
              const selected = filter.id === filterId;
              return (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSelectClass(filter.id)}
                  className="shrink-0"
                  data-class-badge={filter.id}
                >
                  <Badge
                    variant="outline"
                    className={cn(
                      "px-3 py-1 text-[12px] font-medium",
                      classBadgeClassName(filter.assetClass || "all", selected),
                    )}
                  >
                    {filter.label}
                  </Badge>
                </button>
              );
            })}
          </div>
          <span className="hidden text-muted-foreground sm:inline" aria-hidden>
            →
          </span>
          <AssetPicker
            key={filterId}
            assetClass={active.assetClass}
            selected={selectedAssets}
            onChange={onSelectAssets}
          />
        </div>
        {refreshError ? (
          <div className="flex items-center gap-3 px-4 pb-3 sm:px-5" data-refresh-error="">
            <p className="text-[12px] text-foreground">{refreshError}</p>
            <button
              type="button"
              className="rounded-full border border-border px-3 py-1 text-[12px] font-medium"
              onClick={() => setReloadKey((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-background/80">
        <SkeletonReveal
          loading={feedLoading}
          skeleton={<FeedSkeletons />}
          className="min-h-[24rem]"
        >
          {feedLoading ? <FeedSkeletons /> : revealed}
        </SkeletonReveal>
      </div>
    </div>
  );
}
