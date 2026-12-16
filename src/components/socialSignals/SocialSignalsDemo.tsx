"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { centaurAssetClasses } from "@/lib/centaur/config";
import { sourceText } from "@/lib/centaur/sourceText";
import { assetsFromFeedItem, relatedAssetCacheKey, resolveAssetClassName } from "@/lib/socialSignals/assets";
import { classBadgeClassName } from "@/lib/socialSignals/classBadge";
import { cn } from "@/lib/utils";
import { formatAge } from "@/components/warRoom/format";
import { SkeletonReveal } from "@/components/spectrumui/skeleton-reveal";
import { Badge } from "@/components/ui/badge";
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

export type SocialRelatedMarket = {
  venue: "polymarket" | "kalshi";
  question: string;
  eventTitle?: string;
  closeAt?: string | null;
  conditionId?: string | null;
  slug?: string | null;
  ticker?: string | null;
};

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

function eventVerb(type?: string | null) {
  switch (String(type || "").toLowerCase()) {
    case "open":
      return "open";
    case "close":
      return "close";
    case "increase":
      return "increase";
    case "decrease":
      return "decrease";
    default:
      return String(type || "trade").toLowerCase();
  }
}

function formatPrice(price?: number | null, quote?: string | null) {
  if (price == null || !Number.isFinite(Number(price))) return null;
  const formatted = new Intl.NumberFormat("en", { maximumFractionDigits: 8 }).format(Number(price));
  return quote ? `${formatted} ${quote}` : formatted;
}

function formatWindow(iso?: string | null) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return String(iso);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(t));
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

function RelatedSkeleton({ framed = false }: { framed?: boolean }) {
  return (
    <div
      className={cn("min-h-[12rem]", framed && "rounded-xl border border-border/70 bg-background/90 p-3")}
      data-related-skeleton=""
    >
      <div className={cn("h-3 w-28", SKELETON_BAR)} />
      <div className={cn("mt-3 h-3 w-16", SKELETON_BAR)} />
      <div className={cn("mt-2 h-16 rounded-lg", SKELETON_BAR)} />
      <div className={cn("mt-2 h-16 rounded-lg", SKELETON_BAR)} />
      <div className={cn("mt-3 h-3 w-14", SKELETON_BAR)} />
      <div className={cn("mt-2 h-16 rounded-lg", SKELETON_BAR)} />
    </div>
  );
}

function FeedRowSkeleton() {
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]">
      <SignalSkeleton />
      <RelatedSkeleton framed />
    </div>
  );
}

function FeedSkeletons() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 sm:px-5" aria-label="Loading social signals">
      {Array.from({ length: 4 }).map((_, i) => (
        <FeedRowSkeleton key={i} />
      ))}
    </div>
  );
}

function RelatedMarketsPane({
  assets,
  selectedKey,
  onSelectAsset,
  related,
  loading,
  onOpenMarket,
}: {
  assets: FeedAsset[];
  selectedKey: string;
  onSelectAsset: (key: string) => void;
  related: RelatedBundle | null;
  loading: boolean;
  onOpenMarket?: (market: SocialRelatedMarket) => void;
}) {
  const selected = assets.find((asset) => relatedAssetCacheKey(asset) === selectedKey) || assets[0] || null;
  const waiting = Boolean(assets.length && loading && !related);

  return (
    <aside
      className="min-w-0 rounded-xl border border-border/70 bg-background/90 p-3"
      data-related-markets=""
      data-related-asset={selected?.symbol || selected?.name || ""}
    >
      <SkeletonReveal loading={waiting} skeleton={<RelatedSkeleton />} className="min-h-[12rem]">
        {waiting ? (
          <RelatedSkeleton />
        ) : (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Related Markets</p>
            {assets.length > 1 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {assets.map((asset) => {
                  const key = relatedAssetCacheKey(asset);
                  const on = key === selectedKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onSelectAsset(key)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-medium transition",
                        on ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {asset.symbol || asset.name || "Asset"}
                    </button>
                  );
                })}
              </div>
            ) : selected ? (
              <p className="mt-1 text-[12px] text-muted-foreground">
                {selected.symbol || selected.name}
                {selected.className ? ` · ${selected.className}` : ""}
              </p>
            ) : null}

            {!assets.length ? (
              <p className="mt-3 text-[12px] text-muted-foreground">No assets on this post.</p>
            ) : null}

            {assets.length && !loading && !related ? (
              <p className="mt-3 text-[12px] text-muted-foreground">Related market lookup unavailable</p>
            ) : null}

            {related ? (
              <div className="mt-3 flex flex-col gap-3">
                {(["polymarket", "kalshi"] as const).map((venue) => {
                  const block = related[venue];
                  const label = venue === "polymarket" ? "Polymarket" : "Kalshi";
                  return (
                    <div key={venue}>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                      {block?.status === "unavailable" ? (
                        <p className="mt-1 text-[12px] text-muted-foreground">{label} unavailable</p>
                      ) : !block?.markets?.length ? (
                        <p className="mt-1 text-[12px] text-muted-foreground">No verified matches</p>
                      ) : (
                        <ul className="mt-1.5 flex flex-col gap-2">
                          {block.markets.map((market) => {
                            const windowLabel = formatWindow(market.closeAt);
                            const idLabel =
                              market.venue === "polymarket"
                                ? market.conditionId
                                : market.ticker;
                            return (
                              <li key={`${market.venue}-${idLabel}-${market.question}`} className="rounded-lg bg-muted/60 p-2">
                                <p className="text-[12px] leading-snug text-foreground">{market.question}</p>
                                <p className="mt-1 text-[10px] text-muted-foreground">
                                  {label}
                                  {windowLabel ? ` · ${windowLabel}` : ""}
                                  {idLabel ? ` · ${idLabel}` : ""}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => onOpenMarket?.(market)}
                                  className="mt-1.5 text-[11px] font-medium text-foreground underline-offset-2 hover:underline"
                                >
                                  Open in Lychee
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </SkeletonReveal>
    </aside>
  );
}

function AssetChip({
  symbol,
  detail,
  price,
  retrospective,
  assetClass,
}: {
  symbol: string;
  detail: string;
  price?: string | null;
  retrospective?: boolean;
  assetClass?: string | null;
}) {
  return (
    <li data-asset-chip="" data-asset-class={assetClass || ""}>
      <Badge
        variant="outline"
        className={cn("gap-1.5 px-2.5 py-1 text-[12px] font-medium", classBadgeClassName(assetClass))}
      >
        <span className="font-semibold tabular-nums">{symbol}</span>
        <span className="font-normal opacity-80">{detail}</span>
        {price ? <span className="tabular-nums opacity-90">{price}</span> : null}
        {retrospective ? (
          <span className="rounded bg-background/70 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide">
            Retrospective
          </span>
        ) : null}
      </Badge>
    </li>
  );
}

function classForAsset(asset?: FeedAsset | null) {
  return resolveAssetClassName(asset || {}) || asset?.className || null;
}

function SignalCard({
  item,
  onOpenMarket,
}: {
  item: FeedItem;
  onOpenMarket?: (market: SocialRelatedMarket) => void;
}) {
  const identity = item.source?.identity;
  const traderName = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const age = formatAge(item.writtenAt);
  const sourceUrl = item.source?.url || identity?.profileUrl || null;
  const events = Array.isArray(item.events) ? item.events : [];
  const views = Array.isArray(item.views) ? item.views : [];
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const kind = sourceKind(item.source?.platform);
  const designation = platformLabel(item.source?.platform);
  const assets = useMemo(() => assetsFromFeedItem(item) as FeedAsset[], [item]);
  const [selectedKey, setSelectedKey] = useState(() => (assets[0] ? relatedAssetCacheKey(assets[0]) : ""));
  const [relatedMap, setRelatedMap] = useState<Map<string, RelatedBundle>>(new Map());
  const [relatedLoading, setRelatedLoading] = useState(() =>
    assets.some((asset) => !bundleReusable(relatedClientCache.get(relatedAssetCacheKey(asset)))),
  );
  const rootRef = useRef<HTMLElement | null>(null);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (assets[0] && !assets.some((asset) => relatedAssetCacheKey(asset) === selectedKey)) {
      setSelectedKey(relatedAssetCacheKey(assets[0]));
    }
  }, [assets, selectedKey]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !assets.length) return undefined;
    let cancelled = false;
    const run = () => {
      if (fetchedRef.current) return;
      fetchedRef.current = true;
      setRelatedLoading(true);
      void loadVisibleRelatedAssets(assets)
        .then((map) => {
          if (!cancelled) setRelatedMap(map);
        })
        .finally(() => {
          if (!cancelled) setRelatedLoading(false);
        });
    };
    if (typeof IntersectionObserver === "undefined") {
      run();
      return () => {
        cancelled = true;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) run();
      },
      { rootMargin: "160px 0px", threshold: 0.01 },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [assets]);

  const related = selectedKey ? relatedMap.get(selectedKey) || relatedClientCache.get(selectedKey) || null : null;

  return (
    <article
      ref={rootRef}
      className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]"
      data-social-signal-card=""
      data-source-kind={kind}
    >
      <div
        className="relative flex h-fit min-w-0 flex-col gap-4 overflow-hidden rounded-xl border border-border bg-card p-5 text-foreground shadow-sm"
        data-tweet-card=""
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
              <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground">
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

        <p className="whitespace-pre-wrap text-[15px] leading-relaxed tracking-normal break-words text-foreground">{text}</p>

        {(events.length > 0 || views.length > 0) && (
          <ul className="flex flex-wrap gap-2" aria-label="Trading activity">
            {events.map((event) => {
              const price = formatPrice(event.price, event.quoteSymbol);
              const verb = eventVerb(event.type);
              return (
                <AssetChip
                  key={`e-${event.id ?? `${event.asset?.symbol}-${event.type}`}`}
                  symbol={event.asset?.symbol || event.asset?.name || "Asset"}
                  detail={[verb, event.direction].filter(Boolean).join(" · ")}
                  price={price}
                  retrospective={event.retrospective}
                  assetClass={classForAsset(event.asset)}
                />
              );
            })}
            {views.map((view) => (
              <AssetChip
                key={`v-${view.id ?? `${view.asset?.symbol}-${view.direction}`}`}
                symbol={view.asset?.symbol || view.asset?.name || "Asset"}
                detail={`View · ${view.direction || "—"}`}
                assetClass={classForAsset(view.asset)}
              />
            ))}
          </ul>
        )}

        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex text-[12px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Read original
          </a>
        ) : null}
      </div>

      <RelatedMarketsPane
        assets={assets}
        selectedKey={selectedKey}
        onSelectAsset={setSelectedKey}
        related={related}
        loading={relatedLoading}
        onOpenMarket={onOpenMarket}
      />
    </article>
  );
}

function AssetPicker({
  assetClass,
  selected,
  onSelect,
}: {
  assetClass: string | null;
  selected: ListedAsset | null;
  onSelect: (asset: ListedAsset | null) => void;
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

  const label = selected ? `${selected.symbol} · ${selected.name}` : "All assets";

  return (
    <div className="flex min-w-0 items-center gap-2 px-4 pb-3 sm:px-5">
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Asset</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex min-w-[12rem] max-w-full items-center justify-between gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-left text-[12px] font-medium text-foreground"
            data-asset-picker=""
            aria-label="Filter by asset"
          >
            <span className="truncate">{label}</span>
            <span className="text-muted-foreground">▾</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-0">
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
                    onSelect(null);
                    setOpen(false);
                  }}
                >
                  All assets
                </CommandItem>
                {results.map((asset) => (
                  <CommandItem
                    key={asset.id}
                    value={`${asset.id}-${asset.symbol}-${asset.name}`}
                    onSelect={() => {
                      onSelect(asset);
                      setOpen(false);
                    }}
                    data-asset-id={asset.id}
                    data-asset-class={asset.assetClass || ""}
                  >
                    <span className="truncate">
                      {asset.symbol} · {asset.name}
                    </span>
                    {asset.assetClass ? (
                      <Badge variant="outline" className={cn("ml-auto", classBadgeClassName(asset.assetClass))}>
                        {CLASS_LABELS[asset.assetClass] || asset.assetClass}
                      </Badge>
                    ) : null}
                  </CommandItem>
                ))}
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
      {selected ? (
        <button
          type="button"
          onClick={() => onSelect(null)}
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
}: {
  className?: string;
  onOpenRelatedMarket?: (market: SocialRelatedMarket) => void;
}) {
  const [filterId, setFilterId] = useState<FilterId>("all");
  const [selectedAsset, setSelectedAsset] = useState<ListedAsset | null>(null);
  const [feedCursor, setFeedCursor] = useState<string | null>(null);
  const [nextFeedCursor, setNextFeedCursor] = useState<string | null>(null);
  const [state, setState] = useState<FeedState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const feedSeq = useRef(0);

  const active = FILTERS.find((f) => f.id === filterId) || FILTERS[0];
  const feedLoading = state.status === "loading";

  const load = useCallback(
    async (assetClass: string | null, assetId: number | null, cursor: string | null, signal: AbortSignal) => {
    const seq = ++feedSeq.current;
    setState({ status: "loading" });
    try {
      const params = new URLSearchParams({ limit: "40" });
      if (assetClass) params.set("assetClass", assetClass);
      if (assetId) params.set("assetIds", String(assetId));
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(`/api/centaur/feed?${params}`, {
        signal,
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (signal.aborted || seq !== feedSeq.current) return;
      if (!response.ok || body?.success !== true) {
        setState({
          status: "error",
          code: body?.error?.code,
          message:
            body?.error?.message ||
            (response.status === 503
              ? "Centaur REST is not configured on this environment."
              : "Could not load social signals."),
        });
        return;
      }
      const items = Array.isArray(body?.data?.results) ? (body.data.results as FeedItem[]) : [];
      const upcoming = body?.data?.meta?.nextCursor ? String(body.data.meta.nextCursor) : null;
      setNextFeedCursor(upcoming);
      if (!items.length) {
        setState({ status: "empty", requestId: body?.requestId });
        return;
      }
      setState({ status: "ready", items, requestId: body?.requestId });
    } catch (error) {
      if (signal.aborted || seq !== feedSeq.current) return;
      setState({
        status: "error",
        message: error instanceof Error ? error.message : "Could not load social signals.",
      });
    }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(active.assetClass, selectedAsset?.id ?? null, feedCursor, controller.signal);
    return () => controller.abort();
  }, [active.assetClass, selectedAsset?.id, feedCursor, load, reloadKey]);

  const onSelectClass = (nextId: FilterId) => {
    setFilterId(nextId);
    setSelectedAsset(null);
    setFeedCursor(null);
    setNextFeedCursor(null);
  };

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
      <div className="px-5 py-10 text-[13px] text-muted-foreground sm:px-8">
        No new signals for this filter. Try All, or refresh in a moment.
      </div>
    ) : state.status === "ready" ? (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 sm:px-5">
        {state.items.map((item) => (
          <SignalCard
            key={item.id || `${item.writtenAt}-${item.trader?.id}`}
            item={item}
            onOpenMarket={onOpenRelatedMarket}
          />
        ))}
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
    ) : (
      <FeedSkeletons />
    );

  return (
    <div
      className={cn(
        "flex h-full min-h-[max(32rem,min(88svh,58rem))] w-full flex-col bg-[#f5f5f5] dark:bg-[#161616]",
        className,
      )}
      data-social-signals-demo=""
    >
      <div className="sticky top-0 z-10 border-b border-border/70 bg-[#f5f5f5]/95 backdrop-blur dark:bg-[#161616]/95">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Social Signals
            </p>
            <p className="mt-0.5 text-sm text-foreground/80">Centaur curated partner feed · new signals</p>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((n) => n + 1)}
            className="rounded-full bg-foreground px-3.5 py-1.5 text-[12px] font-medium text-background transition hover:bg-foreground/90"
          >
            Refresh
          </button>
        </div>
        <div
          role="tablist"
          aria-label="Asset class filters"
          className={cn(
            "flex min-w-0 gap-1.5 overflow-x-auto px-4 pb-2 sm:px-5",
            "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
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
        <AssetPicker
          key={filterId}
          assetClass={active.assetClass}
          selected={selectedAsset}
          onSelect={(asset) => {
            setSelectedAsset(asset);
            setFeedCursor(null);
            setNextFeedCursor(null);
          }}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-background/80">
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
