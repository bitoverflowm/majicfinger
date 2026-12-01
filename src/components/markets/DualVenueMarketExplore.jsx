"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, LayoutGrid, List, Loader2, RefreshCw } from "lucide-react";

import {
  CategoryChip,
  Chip,
  Segmented,
} from "@/components/terminals/holder/browse/holderMarketBrowser";
import { MarketBrowseCalendar } from "@/components/terminals/holder/browse/marketBrowseCalendar";
import { MarketBrowseCards } from "@/components/terminals/holder/browse/marketBrowseCards";
import { MarketBrowseTable } from "@/components/terminals/holder/browse/marketBrowseTable";
import { VenueTag } from "@/components/warRoom/VenueTag";
import { dualVenueMarketKey } from "@/lib/markets/dualVenueExplore";
import {
  CATEGORIES,
  EXPLORE_FEEDS,
  EXPLORE_TOP_FEEDS,
  normalizeCategory,
  normalizeExploreFeed,
} from "@/lib/markets/exploreCategories";
import { cn } from "@/lib/utils";

const EMPTY_LIVE = { quotes: new Map(), traded: new Map() };
const EMPTY_MAP = new Map();

/**
 * Shared Lychee dual-venue market explore.
 * One wedged Kalshi+Polymarket list with Markets Terminal feeds/categories and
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

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return markets;
    return markets.filter((market) => {
      const hay = `${market.question || ""} ${market.eventTitle || ""} ${market.venueMarketId || ""} ${
        market.slug || ""
      } ${(market.tags || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [markets, query]);

  const selectedLabel = useMemo(() => {
    if (category) {
      return CATEGORIES.find((row) => row.id === category)?.label || category;
    }
    return EXPLORE_FEEDS.find((row) => row.id === feed)?.label || "Markets";
  }, [category, feed]);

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
    showQuote: feed === "competitive",
    height,
    selectedId,
  };

  const emptyText = loading
    ? "Loading Kalshi and Polymarket…"
    : error
      ? error
      : query.trim()
        ? "No markets match that filter."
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
              Kalshi and Polymarket in one list · same feeds as Markets Terminal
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
        <span className="sr-only">Filter markets</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter this list…"
          className="h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground/30"
        />
      </label>

      <div
        role="tablist"
        aria-label="Markets to show"
        className="-mx-1 mt-3 flex items-end gap-1.5 overflow-x-auto px-1 pb-1"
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
        className="-mx-1 mt-1.5 flex items-center gap-1 overflow-x-auto px-1 pb-1"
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
          {loading ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {selectedLabel}
              {shown.length ? ` · ${shown.length.toLocaleString()}` : ""}
            </span>
          ) : (
            `${selectedLabel} · ${shown.length.toLocaleString()}${
              counts
                ? ` · ${counts.polymarket || 0} Poly · ${counts.kalshi || 0} Kalshi`
                : ""
            }`
          )}
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <VenueTag venue="polymarket" />
          <VenueTag venue="kalshi" />
          wedged
        </span>
      </div>

      {error && !shown.length ? (
        <p className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12.5px] text-amber-800 dark:text-amber-200">
          {error}
          <button
            type="button"
            onClick={() => void load()}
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
            closedFeed={feed === "closed"}
          />
        ) : view === "list" ? (
          <MarketBrowseTable
            {...tableProps}
            markets={shown}
            resetKey={`${feed}|${category}|${resetKey}`}
            empty={emptyText}
          />
        ) : (
          <MarketBrowseCards
            {...tableProps}
            markets={shown}
            resetKey={`${feed}|${category}|${resetKey}`}
            empty={emptyText}
          />
        )}
      </div>
    </section>
  );
}

export { dualVenueMarketKey };
