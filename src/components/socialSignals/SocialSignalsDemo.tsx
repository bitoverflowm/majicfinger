"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Bitcoin,
  Gem,
  RefreshCw,
  TrendingUp,
  X,
} from "lucide-react";

import { centaurAssetClasses, centaurRestKeyEnvName } from "@/lib/centaur/config";
import { normalizeFeedResults } from "@/lib/centaur/postContext";
import { classBadgeClassName, classFilterTagClassName } from "@/lib/socialSignals/classBadge";
import { cn } from "@/lib/utils";
import { SkeletonReveal } from "@/components/spectrumui/skeleton-reveal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  SocialSignalCard,
  type FeedItem,
  type SignalEnrichment,
} from "@/components/socialSignals/SocialSignalCard";
import { type SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";
import { SocialSignalPopup } from "@/components/socialSignals/SocialSignalPopup";
import { useRegisterTerminalHost } from "@/lib/jarvis/terminals/useRegisterTerminalHost";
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

const CLASS_TAG_ICONS: Record<
  string,
  { Icon: typeof Bitcoin; tileClassName: string }
> = {
  crypto: { Icon: Bitcoin, tileClassName: "bg-amber-500 text-white" },
  stocks: { Icon: TrendingUp, tileClassName: "bg-sky-500 text-white" },
  indices: { Icon: BarChart3, tileClassName: "bg-violet-500 text-white" },
  commodities: { Icon: Gem, tileClassName: "bg-yellow-500 text-yellow-950" },
  fx: { Icon: ArrowLeftRight, tileClassName: "bg-teal-500 text-white" },
};

function ClassTagIcon({ assetClass }: { assetClass: string }) {
  const spec = CLASS_TAG_ICONS[assetClass];
  if (!spec) return null;
  const { Icon, tileClassName } = spec;
  return (
    <span
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded-full",
        tileClassName,
      )}
      aria-hidden
    >
      <Icon className="size-2.5" strokeWidth={2.4} />
    </span>
  );
}

type ListedAsset = {
  id: number;
  symbol: string;
  name: string;
  assetClass?: string | null;
};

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

export type { SocialRelatedMarket };

type FeedState =
  | { status: "loading" }
  | { status: "ready"; items: FeedItem[]; requestId?: string | null }
  | { status: "empty"; requestId?: string | null }
  | { status: "error"; message: string; code?: string };

function SignalSkeleton() {
  return (
    <div className="flex h-full min-w-0 flex-col" data-signal-skeleton="">
      <div className="flex h-[31.25rem] flex-col rounded-[18px] border border-[#e4ddd4] bg-white px-4 pb-3.5 pt-3.5 dark:border-[#2c2824] dark:bg-[#1c1916]">
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-6 w-16 rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
          <Skeleton className="h-6 w-8 rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
          <Skeleton className="ml-auto h-6 w-14 rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
          <Skeleton className="h-6 w-16 rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
        </div>
        <div className="flex flex-1 items-center pt-3">
          <div className="w-full space-y-2">
            <Skeleton className="h-3 w-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
            <Skeleton className="h-3 w-11/12 bg-[#e4ddd4] dark:bg-[#2a2622]" />
            <Skeleton className="h-3 w-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
            <Skeleton className="h-3 w-4/5 bg-[#e4ddd4] dark:bg-[#2a2622]" />
            <Skeleton className="h-3 w-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
            <Skeleton className="h-3 w-2/3 bg-[#e4ddd4] dark:bg-[#2a2622]" />
          </div>
        </div>
        <div className="h-4 shrink-0" aria-hidden />
        <div className="min-h-[3.25rem] space-y-2">
          <Skeleton className="h-3 w-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
          <Skeleton className="h-3 w-2/3 bg-[#e4ddd4] dark:bg-[#2a2622]" />
        </div>
      </div>
      <div className="mt-2.5 flex min-h-[2.75rem] items-center gap-2.5 px-0.5">
        <Skeleton className="size-8 rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]" />
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-24 bg-[#e4ddd4] dark:bg-[#2a2622]" />
          <Skeleton className="h-3 w-16 bg-[#e4ddd4] dark:bg-[#2a2622]" />
        </div>
      </div>
    </div>
  );
}

function FeedSkeletons() {
  return (
    <div
      className="grid w-full min-w-0 grid-cols-1 items-stretch gap-x-4 gap-y-10 px-3 py-4 md:grid-cols-2 lg:grid-cols-4 sm:px-4"
      aria-label="Loading social signals"
      data-signal-grid=""
    >
      {Array.from({ length: 8 }).map((_, i) => (
        <SignalSkeleton key={i} />
      ))}
    </div>
  );
}

function messageId(item: FeedItem) {
  return String(item.id || "").trim();
}

function collectEnrichmentIds(items: FeedItem[]) {
  const positionIds: number[] = [];
  const traderIds: number[] = [];
  const assetIds: number[] = [];
  const push = (list: number[], value: unknown) => {
    const id = Number(value);
    if (Number.isSafeInteger(id) && id > 0 && !list.includes(id)) list.push(id);
  };
  for (const item of items) {
    push(traderIds, item.trader?.id);
    for (const event of item.events || []) {
      push(positionIds, event.positionId);
      push(traderIds, event.traderId);
      push(assetIds, event.assetId || event.asset?.id);
    }
    for (const view of item.views || []) {
      push(traderIds, view.traderId);
      push(assetIds, view.assetId || view.asset?.id);
    }
  }
  return { positionIds, traderIds, assetIds };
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
            className="inline-flex min-w-[12rem] max-w-[16rem] items-center justify-between gap-2 rounded-full border border-[#ddd4c8] bg-white px-3 py-1.5 text-left text-[12px] font-medium text-[#1c1916] dark:border-[#34302b] dark:bg-[#161310] dark:text-[#f4efe8]"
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
 * Landing `#demo` Social Signals surface — Centaur curated partner feed.
 * Related-market lookup stays on the server for later views; this first view
 * lists the feed as a card grid.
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
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [selectedAssets, setSelectedAssets] = useState<ListedAsset[]>([]);
  const [feedCursor, setFeedCursor] = useState<string | null>(null);
  const [nextFeedCursor, setNextFeedCursor] = useState<string | null>(null);
  const [state, setState] = useState<FeedState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [enrichment, setEnrichment] = useState<SignalEnrichment | null>(null);
  const [enriching, setEnriching] = useState(false);
  const [popupItem, setPopupItem] = useState<FeedItem | null>(null);
  const feedSeq = useRef(0);
  const enrichSeq = useRef(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const restoreRef = useRef<{
    windowY: number;
    listTop: number;
    focus: HTMLElement | null;
  } | null>(null);
  const keepVisibleOnReload = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useRegisterTerminalHost("social-signals", {
    clientId: "browser",
    read: () => {
      const feed = stateRef.current;
      const items = feed.status === "ready" ? feed.items : [];
      const first = items[0];
      const trader = first?.trader?.name || first?.source?.identity?.displayName || first?.source?.identity?.handle || "";
      const text = String(first?.source?.text || "").replace(/\s+/g, " ").trim().slice(0, 180);
      return {
        selectedClasses,
        selectedAssetIds: selectedAssets.map((asset) => asset.id),
        selectedSignalId: popupItem ? String((popupItem as { id?: string }).id || "") : "",
        popupOpen: !!popupItem,
        feedCursor,
        nextFeedCursor,
        feedStatus: feed.status,
        feedLoaded: feed.status === "ready" || feed.status === "empty",
        missingSource: feed.status === "error" ? feed.message || "Social Signals feed failed to load." : "",
        visibleSignal: first
          ? {
              id: String(first.id || ""),
              trader,
              text,
            }
          : null,
      };
    },
    write: (next: {
      selectedClasses?: string[];
      selectedAssetIds?: number[];
      reload?: boolean;
      selectedSignalId?: string;
      popupOpen?: boolean;
      feedCursor?: string | null;
      loadMore?: boolean;
    }) => {
      if (Array.isArray(next.selectedClasses)) setSelectedClasses(next.selectedClasses);
      if (Array.isArray(next.selectedAssetIds)) {
        setSelectedAssets(next.selectedAssetIds.map((id) => ({ id: Number(id) } as ListedAsset)));
        setFeedCursor(null);
        setNextFeedCursor(null);
      }
      if (next.reload) {
        keepVisibleOnReload.current = true;
        setReloadKey((n) => n + 1);
      }
      if (next.feedCursor) setFeedCursor(String(next.feedCursor));
      else if (next.loadMore && nextFeedCursor) setFeedCursor(nextFeedCursor);
      if (next.popupOpen === false) setPopupItem(null);
      const current = stateRef.current;
      if (next.selectedSignalId && current.status === "ready") {
        const hit = current.items.find((item) => String((item as { id?: string }).id || "") === next.selectedSignalId);
        if (hit) setPopupItem(hit);
      }
    },
  });

  const selectedClassKey = selectedClasses.join(",");
  const pickerAssetClass = selectedClasses.length === 1 ? selectedClasses[0] : null;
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
        setEnrichment(null);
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
        const items = normalizeFeedResults(body?.data?.results) as FeedItem[];
        const upcoming = body?.data?.meta?.nextCursor ? String(body.data.meta.nextCursor) : null;
        setNextFeedCursor(upcoming);
        setRefreshError(null);
        if (!items.length) {
          setState({ status: "empty", requestId: body?.requestId });
          setEnrichment(null);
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
    const keepVisible =
      keepVisibleOnReload.current && (stateRef.current.status === "ready" || stateRef.current.status === "empty");
    keepVisibleOnReload.current = false;
    void load(selectedClassKey || null, assetIds, feedCursor, controller.signal, keepVisible);
    return () => controller.abort();
  }, [selectedClassKey, selectedAssetKey, feedCursor, load, reloadKey]);

  useEffect(() => {
    if (state.status !== "ready") {
      setEnriching(false);
      return undefined;
    }
    const ids = collectEnrichmentIds(state.items);
    const seq = ++enrichSeq.current;
    const controller = new AbortController();
    setEnriching(true);
    void fetch("/api/social-signals/enrich", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(ids),
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (controller.signal.aborted || seq !== enrichSeq.current) return;
        if (!response.ok || body?.success !== true) {
          setEnrichment({ positions: {}, traders: {}, assets: {} });
          return;
        }
        setEnrichment({
          positions: body.data?.positions || {},
          traders: body.data?.traders || {},
          assets: body.data?.assets || {},
        });
      })
      .catch(() => {
        if (controller.signal.aborted || seq !== enrichSeq.current) return;
        setEnrichment({ positions: {}, traders: {}, assets: {} });
      })
      .finally(() => {
        if (seq === enrichSeq.current) setEnriching(false);
      });
    return () => controller.abort();
  }, [state]);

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

  const resetFeedForClassChange = () => {
    setSelectedAssets([]);
    setFeedCursor(null);
    setNextFeedCursor(null);
  };

  const onSelectAllClasses = () => {
    if (!selectedClasses.length) return;
    setSelectedClasses([]);
    resetFeedForClassChange();
  };

  const onToggleClass = (assetClass: string) => {
    setSelectedClasses((prev) =>
      prev.includes(assetClass) ? prev.filter((value) => value !== assetClass) : [...prev, assetClass],
    );
    resetFeedForClassChange();
  };

  const onRemoveClass = (assetClass: string) => {
    setSelectedClasses((prev) => prev.filter((value) => value !== assetClass));
    resetFeedForClassChange();
  };

  const onSelectAssets = (assets: ListedAsset[]) => {
    setSelectedAssets(assets);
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
            Add{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{centaurRestKeyEnvName()}</code> to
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
      <div
        ref={listRef}
        className="grid min-w-0 grid-cols-1 items-stretch gap-x-4 gap-y-10 px-3 py-4 md:grid-cols-2 lg:grid-cols-4 sm:px-4"
        data-signal-feed=""
        data-signal-grid=""
        data-social-workspace=""
      >
        {state.items.map((item) => (
          <SocialSignalCard
            key={messageId(item) || `${item.writtenAt}-${item.trader?.id}`}
            item={item}
            enrichment={enrichment}
            enriching={enriching}
            onBeforeInspect={beforeInspect}
            onAfterInspect={afterInspect}
            onOpenPopup={() => setPopupItem(item)}
          />
        ))}
        {nextFeedCursor ? (
          <button
            type="button"
            onClick={() => setFeedCursor(nextFeedCursor)}
            className="col-span-full mx-auto rounded-full border border-border bg-background px-4 py-1.5 text-[12px] font-medium text-foreground"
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
        "flex h-full min-h-[max(32rem,min(88svh,58rem))] w-full min-w-0 flex-col overflow-x-hidden bg-[#f7f4ef] text-[#1c1916] dark:bg-[#0b0b0b] dark:text-[#f4efe8]",
        className,
      )}
      data-social-signals-demo=""
    >
      <div className="sticky top-0 z-10 border-b border-[#e4ddd4] bg-[#f7f4ef]/95 backdrop-blur dark:border-[#2c2824] dark:bg-[#0b0b0b]/95">
        <div className="flex items-start justify-between gap-3 px-4 pt-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-[#1c1916] dark:text-[#f4efe8]">Social Signals</p>
            <p className="mt-0.5 text-sm text-[#6f675e] dark:text-[#b7b0a6]">Verified trades and positioning from notable traders on X and Telegram</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 shrink-0 border-[#ddd4c8] bg-white text-[#1c1916] hover:bg-[#efe8df] hover:text-[#1c1916] dark:border-[#34302b] dark:bg-[#161310] dark:text-[#f4efe8] dark:hover:bg-[#221e1a] dark:hover:text-[#f4efe8]"
            onClick={() => {
              keepVisibleOnReload.current = true;
              setReloadKey((n) => n + 1);
            }}
            aria-label="Refresh"
            data-social-refresh=""
          >
            <RefreshCw className={cn("size-3.5", refreshing ? "animate-spin" : "")} />
          </Button>
        </div>
        <div
          className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5"
          data-social-filter-row=""
        >
          <div
            role="group"
            aria-label="Asset class filters"
            className="flex min-w-0 flex-wrap items-center gap-1.5"
          >
            {FILTERS.map((filter) => {
              const isAll = filter.id === "all";
              const selected = isAll ? selectedClasses.length === 0 : selectedClasses.includes(filter.id);
              return (
                <Badge
                  key={filter.id}
                  variant="outline"
                  className={cn(
                    "shrink-0 gap-1.5 px-3 py-1 text-[12px] font-medium",
                    filter.assetClass ? "pl-1.5" : "",
                    selected && filter.assetClass ? "pr-1.5" : "",
                    classFilterTagClassName(filter.assetClass || "all", selected),
                  )}
                  data-class-badge={filter.id}
                  data-class-selected={selected ? "true" : "false"}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => (isAll ? onSelectAllClasses() : onToggleClass(filter.id))}
                    className="inline-flex items-center gap-1.5"
                  >
                    {filter.assetClass ? <ClassTagIcon assetClass={filter.assetClass} /> : null}
                    {filter.label}
                  </button>
                  {selected && filter.assetClass ? (
                    <button
                      type="button"
                      aria-label={`Remove ${filter.label}`}
                      data-class-remove={filter.id}
                      onClick={() => onRemoveClass(filter.id)}
                      className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full bg-[#0F0F0F] text-white dark:bg-[#F5F5F4] dark:text-[#0B0A09]"
                    >
                      <X className="size-2.5" strokeWidth={2.6} />
                    </button>
                  ) : null}
                </Badge>
              );
            })}
          </div>
          <span className="hidden text-muted-foreground sm:inline" aria-hidden>
            →
          </span>
          <AssetPicker
            key={selectedClassKey || "all"}
            assetClass={pickerAssetClass}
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
              onClick={() => {
                keepVisibleOnReload.current = true;
                setReloadKey((n) => n + 1);
              }}
            >
              Retry
            </button>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-[#f7f4ef] dark:bg-[#0b0b0b]">
        <SkeletonReveal
          loading={feedLoading}
          skeleton={<FeedSkeletons />}
          className="min-h-[24rem]"
        >
          {feedLoading ? <FeedSkeletons /> : revealed}
        </SkeletonReveal>
      </div>
      {popupItem ? (
        <SocialSignalPopup
          item={popupItem}
          enrichment={enrichment}
          onClose={() => setPopupItem(null)}
          onExploreMarket={onOpenRelatedMarket}
          onResearchHolder={onResearchHolder}
          onCompare={onCompareKalshi}
        />
      ) : null}
    </div>
  );
}
