"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, LayoutGrid, List, Loader2, RefreshCw, Search } from "lucide-react";

import {
  CategoryChip,
  Chip,
  Segmented,
} from "@/components/terminals/holder/browse/holderMarketBrowser";
import { MarketBrowseCalendar } from "@/components/terminals/holder/browse/marketBrowseCalendar";
import { MarketBrowseCards } from "@/components/terminals/holder/browse/marketBrowseCards";
import { MarketBrowseTable } from "@/components/terminals/holder/browse/marketBrowseTable";
import { Switch } from "@/components/ui/switch";
import { VenueTag } from "@/components/warRoom/VenueTag";
import { dualVenueMarketKey } from "@/lib/markets/dualVenueExplore";
import {
  CATEGORIES,
  EXPLORE_FEEDS,
  EXPLORE_TOP_FEEDS,
  normalizeCategory,
  normalizeExploreFeed,
} from "@/lib/markets/exploreCategories";
import { isKalshiEmbeddingSearchEligible } from "@/lib/kalshiLive/kalshiLiveEmbeddingSearch";
import { isPolymarketPublicSearchEligible } from "@/lib/polymarketLive/polymarketPublicSearch";
import { cn } from "@/lib/utils";

const EMPTY_LIVE = { quotes: new Map(), traded: new Map() };
const EMPTY_MAP = new Map();
const SEARCH_DEBOUNCE_MS = 350;
/** Same rotating placeholder pattern as landing Jarvis nav search. */
const SEARCH_PLACEHOLDERS = [
  "Search a Kalshi market",
  "Search a Polymarket",
  "Find a Series",
  "Search a ticker",
];

function isDualSearchEligible(raw) {
  const q = String(raw || "").trim();
  return isPolymarketPublicSearchEligible(q) || isKalshiEmbeddingSearchEligible(q);
}

/**
 * Shared Lychee dual-venue market explore.
 * Combined Kalshi + Polymarket list with Markets Terminal feeds/categories and
 * card / list / calendar views. Reusable beyond the compare fast-track.
 *
 * @param {{
 *   onPick?: (market: object) => void;
 *   selectedId?: string;
 *   defaultView?: "cards" | "list" | "calendar";
 *   defaultFeed?: string;
 *   height?: number;
 *   className?: string;
 *   compact?: boolean;
 * }} props
 */
export function DualVenueMarketExplore({
  onPick,
  selectedId = "",
  defaultView = "cards",
  defaultFeed = "volume",
  height = 420,
  className,
  compact = false,
}) {
  const [feed, setFeed] = useState(() => normalizeExploreFeed(defaultFeed));
  const [category, setCategory] = useState("");
  const [view, setView] = useState(defaultView === "list" || defaultView === "calendar" ? defaultView : "cards");
  const [markets, setMarkets] = useState([]);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [query, setQuery] = useState("");
  const [searchMarkets, setSearchMarkets] = useState([]);
  const [searchCounts, setSearchCounts] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchHint, setSearchHint] = useState("");
  const [searchRetry, setSearchRetry] = useState(0);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [showPolymarket, setShowPolymarket] = useState(true);
  const [showKalshi, setShowKalshi] = useState(true);
  const searchSeq = useRef(0);

  useEffect(() => {
    if (query.trim() || searchFocused) return undefined;
    const id = window.setInterval(() => {
      setPlaceholderIndex((i) => (i + 1) % SEARCH_PLACEHOLDERS.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [query, searchFocused]);

  const load = useCallback(
    async (signal) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          feed: normalizeExploreFeed(feed),
          limit: "48",
        });
        const cat = normalizeCategory(category);
        if (cat) params.set("category", cat);
        const res = await fetch(`/api/integrations/markets/explore?${params}`, {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal,
        });
        const body = await res.json().catch(() => ({}));
        if (signal?.aborted) return;
        if (!res.ok) {
          throw new Error(typeof body?.error === "string" ? body.error : "Could not load markets");
        }
        setMarkets(Array.isArray(body?.markets) ? body.markets : []);
        setCounts(body?.counts && typeof body.counts === "object" ? body.counts : null);
        setResetKey((value) => value + 1);
      } catch (err) {
        if (signal?.aborted || err?.name === "AbortError") return;
        setMarkets([]);
        setCounts(null);
        setError(err instanceof Error ? err.message : "Could not load markets");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [category, feed],
  );

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      searchSeq.current += 1;
      setSearchMarkets([]);
      setSearchCounts(null);
      setSearchError("");
      setSearchHint("");
      setSearchLoading(false);
      return undefined;
    }
    if (!isDualSearchEligible(trimmed)) {
      searchSeq.current += 1;
      setSearchMarkets([]);
      setSearchCounts(null);
      setSearchError("");
      setSearchHint("Keep typing — Polymarket needs 2+ characters; Kalshi needs a 5+ letter word.");
      setSearchLoading(false);
      return undefined;
    }

    const ac = new AbortController();
    const mySeq = ++searchSeq.current;
    setSearchLoading(true);
    setSearchError("");
    setSearchHint("");
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed, limit: "48" });
        const res = await fetch(`/api/integrations/markets/explore-search?${params}`, {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal: ac.signal,
        });
        const body = await res.json().catch(() => ({}));
        if (mySeq !== searchSeq.current || ac.signal.aborted) return;
        if (!res.ok) {
          throw new Error(typeof body?.error === "string" ? body.error : "Search failed");
        }
        setSearchMarkets(Array.isArray(body?.markets) ? body.markets : []);
        setSearchCounts(body?.counts && typeof body.counts === "object" ? body.counts : null);
        setSearchHint(typeof body?.hint === "string" ? body.hint : "");
        setResetKey((value) => value + 1);
      } catch (err) {
        if (ac.signal.aborted || err?.name === "AbortError" || mySeq !== searchSeq.current) return;
        setSearchMarkets([]);
        setSearchCounts(null);
        setSearchError(err instanceof Error ? err.message : "Search failed");
      } finally {
        if (mySeq === searchSeq.current) setSearchLoading(false);
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [query, searchRetry]);

  const searching = Boolean(query.trim());
  const baseMarkets = searching ? searchMarkets : markets;
  const shown = useMemo(
    () =>
      baseMarkets.filter((market) => {
        if (market?.venue === "polymarket") return showPolymarket;
        if (market?.venue === "kalshi") return showKalshi;
        return showPolymarket || showKalshi;
      }),
    [baseMarkets, showKalshi, showPolymarket],
  );
  const shownCounts = useMemo(() => {
    let polymarket = 0;
    let kalshi = 0;
    for (const market of shown) {
      if (market?.venue === "polymarket") polymarket += 1;
      else if (market?.venue === "kalshi") kalshi += 1;
    }
    return { polymarket, kalshi };
  }, [shown]);
  const listLoading = searching ? searchLoading : loading;
  const listError = searching ? searchError : error;

  const togglePolymarket = (next) => {
    if (!next && !showKalshi) return;
    setShowPolymarket(Boolean(next));
  };

  const toggleKalshi = (next) => {
    if (!next && !showPolymarket) return;
    setShowKalshi(Boolean(next));
  };

  const feedGroups = useMemo(() => {
    const primary = [];
    const top = [];
    for (const row of EXPLORE_FEEDS) {
      if (EXPLORE_TOP_FEEDS.has(row.id)) top.push(row);
      else primary.push(row);
    }
    return [
      { label: null, feeds: primary },
      { label: "Top markets by", feeds: top },
    ];
  }, []);

  const selectedLabel = useMemo(() => {
    if (searching) return "Search results";
    if (category) {
      return CATEGORIES.find((row) => row.id === category)?.label || category;
    }
    return EXPLORE_FEEDS.find((row) => row.id === feed)?.label || "Markets";
  }, [category, feed, searching]);

  const pickFeed = (next) => {
    setFeed(normalizeExploreFeed(next));
    setCategory("");
  };

  const pickCategory = (id) => {
    const next = normalizeCategory(id);
    setCategory((prev) => (prev === next ? "" : next));
  };

  const handlePick = useCallback(
    (market) => {
      onPick?.(market);
    },
    [onPick],
  );

  const tableProps = {
    live: EMPTY_LIVE,
    arrivals: EMPTY_MAP,
    resolved: EMPTY_MAP,
    onPick: handlePick,
    onVisible: undefined,
    showQuote: !searching && feed === "competitive",
    height,
    selectedId,
  };

  const emptyText = listLoading
    ? searching
      ? "Searching Kalshi and Polymarket…"
      : "Loading Kalshi and Polymarket…"
    : listError
      ? listError
      : searching
        ? searchHint || "No markets, series, or events matched that search."
        : "No markets for this feed yet.";

  const feedChip = (row) => (
    <Chip key={row.id} selected={!category && feed === row.id} onClick={() => pickFeed(row.id)}>
      {row.label}
    </Chip>
  );

  return (
    <section className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {!compact ? (
        <div className="mb-2 flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-semibold text-foreground">Explore markets</p>
            <p className="text-[11px] text-muted-foreground">
              Kalshi and Polymarket in one list · search both venues or browse feeds
            </p>
          </div>
          <button
            type="button"
            aria-label="Refresh markets"
            onClick={() => void load()}
            className="inline-flex size-7 items-center justify-center rounded-md border border-border/70 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </button>
        </div>
      ) : null}

      <label className="relative block">
        <span className="sr-only">Search markets</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <div className="relative min-w-0">
          {!query.trim() && !searchFocused ? (
            <AnimatePresence mode="wait">
              <motion.span
                key={SEARCH_PLACEHOLDERS[placeholderIndex]}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="pointer-events-none absolute inset-y-0 left-9 right-3 flex items-center truncate text-[13px] text-muted-foreground"
              >
                {SEARCH_PLACEHOLDERS[placeholderIndex]}
              </motion.span>
            </AnimatePresence>
          ) : null}
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder=""
            className="relative z-10 h-9 w-full rounded-lg border border-border/70 bg-background py-2 pl-9 pr-9 text-[13px] text-foreground outline-none placeholder:text-transparent focus:border-foreground/30"
            autoComplete="off"
          />
        </div>
        {searchLoading ? (
          <Loader2 className="pointer-events-none absolute right-3 top-1/2 z-20 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
        ) : null}
      </label>

      <div
        role="tablist"
        aria-label="Markets to show"
        className={cn(
          "-mx-1 mt-3 flex items-end gap-1.5 overflow-x-auto px-1 pb-1",
          searching && "pointer-events-none opacity-50",
        )}
      >
        {feedGroups.map((group) =>
          group.label ? (
            <div key={group.label} role="group" aria-label={group.label} className="flex shrink-0 flex-col gap-1">
              <span className="px-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                {group.label}
              </span>
              <div className="flex items-center gap-1.5">{group.feeds.map(feedChip)}</div>
            </div>
          ) : (
            <div key="primary" className="flex items-center gap-1.5">
              {group.feeds.map(feedChip)}
            </div>
          ),
        )}
      </div>

      <div
        role="tablist"
        aria-label="Categories"
        className={cn(
          "-mx-1 mt-1.5 flex items-center gap-1 overflow-x-auto px-1 pb-1",
          searching && "pointer-events-none opacity-50",
        )}
      >
        <CategoryChip selected={!category} onClick={() => setCategory("")}>
          All
        </CategoryChip>
        {CATEGORIES.map((row) => (
          <CategoryChip
            key={row.id}
            selected={category === row.id}
            onClick={() => pickCategory(row.id)}
          >
            {row.label}
          </CategoryChip>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented
          label="View"
          value={view}
          onChange={setView}
          options={[
            { id: "cards", label: "Cards", icon: LayoutGrid, showLabel: true },
            { id: "list", label: "List", icon: List, showLabel: true },
            { id: "calendar", label: "Calendar", icon: CalendarDays, showLabel: true },
          ]}
        />
        <span className="text-[12px] tabular-nums text-muted-foreground">
          {listLoading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {selectedLabel}
              {shown.length ? ` · ${shown.length.toLocaleString()}` : ""}
            </span>
          ) : (
            `${selectedLabel} · ${shown.length.toLocaleString()}${
              shownCounts
                ? ` · ${shownCounts.polymarket || 0} Poly · ${shownCounts.kalshi || 0} Kalshi`
                : ""
            }`
          )}
        </span>
        <div className="ml-auto inline-flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <Switch
              size="sm"
              checked={showPolymarket}
              onCheckedChange={togglePolymarket}
              aria-label="Show Polymarket markets"
            />
            <VenueTag venue="polymarket" />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <Switch
              size="sm"
              checked={showKalshi}
              onCheckedChange={toggleKalshi}
              aria-label="Show Kalshi markets"
            />
            <VenueTag venue="kalshi" />
          </label>
        </div>
      </div>

      {listError && !shown.length ? (
        <p className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12.5px] text-amber-800 dark:text-amber-200">
          {listError}
          <button
            type="button"
            onClick={() => (searching ? setSearchRetry((n) => n + 1) : void load())}
            className="ml-auto font-medium underline-offset-4 hover:underline"
          >
            Try again
          </button>
        </p>
      ) : null}

      <div className="mt-3 min-h-0 flex-1 overflow-hidden rounded-xl border border-border/70 bg-background shadow-sm">
        {view === "calendar" ? (
          <MarketBrowseCalendar
            {...tableProps}
            markets={shown}
            closedFeed={!searching && feed === "closed"}
          />
        ) : view === "list" ? (
          <MarketBrowseTable
            {...tableProps}
            markets={shown}
            resetKey={`${searching ? "search" : feed}|${category}|${showPolymarket ? "p" : ""}|${showKalshi ? "k" : ""}|${resetKey}`}
            empty={emptyText}
          />
        ) : (
          <MarketBrowseCards
            {...tableProps}
            markets={shown}
            resetKey={`${searching ? "search" : feed}|${category}|${showPolymarket ? "p" : ""}|${showKalshi ? "k" : ""}|${resetKey}`}
            empty={emptyText}
          />
        )}
      </div>
    </section>
  );
}

export { dualVenueMarketKey };
