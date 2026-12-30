"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { isKalshiEmbeddingSearchEligible } from "@/lib/kalshiLive/kalshiLiveEmbeddingSearch";
import {
  aggregateKalshiMarketTiming,
  formatKalshiMarketDateRange,
  formatKalshiMarketStatusLabel,
  isKalshiMarketLiveStatus,
  isTickerLikeSegment,
  normalizeSeriesMarketsForPicker,
} from "@/lib/kalshiLive/marketTickerSearch";
import { KALSHI_LIVE_QUERY_ATTRIBUTE_COLUMNS } from "@/lib/kalshiLive/liveMarketAttributeQuery";
import { inferSeriesTickerFromEvent } from "@/lib/kalshiLive/eventCandlesticksCompose";
import { cn } from "@/lib/utils";
import { nodeContains } from "@/lib/domNode";
import { SearchFeatureTip } from "@/components/dashboardComposer/buildFeatureTips";

const STATUS_OPTIONS = [
  ["initialized", "Initialized"],
  ["inactive", "Inactive"],
  ["active", "Active"],
  ["closed", "Closed"],
  ["determined", "Determined"],
  ["disputed", "Disputed"],
  ["amended", "Amended"],
  ["finalized", "Finalized"],
];

const MARKET_TYPE_OPTIONS = [
  ["binary", "Binary"],
  ["scalar", "Scalar"],
];

const RESULT_OPTIONS = [
  ["yes", "Yes"],
  ["no", "No"],
  ["scalar", "Scalar"],
  ["", "Unresolved"],
];

const SETTLEMENT_BOUNDS_OPTIONS = [
  ["default", "Default"],
  ["floor", "Floor"],
];

const STRIKE_OPTIONS = [
  ["greater", "Greater"],
  ["greater_or_equal", "Greater or equal"],
  ["less", "Less"],
  ["less_or_equal", "Less or equal"],
  ["between", "Between"],
  ["functional", "Functional"],
  ["custom", "Custom"],
  ["structured", "Structured"],
];

/** Response columns plus the request filters that are not fields on the market. */
export function kalshiLiveMarketAttributeColumns(columns) {
  const shaped = (columns || [])
    .filter((column) => column.id !== "ticker")
    .map((column) => {
      if (column.id === "status") return { ...column, enumOptions: STATUS_OPTIONS };
      if (column.id === "market_type") return { ...column, enumOptions: MARKET_TYPE_OPTIONS };
      if (column.id === "result") return { ...column, enumOptions: RESULT_OPTIONS };
      if (column.id === "settlement_bounds_type") return { ...column, enumOptions: SETTLEMENT_BOUNDS_OPTIONS };
      if (column.id === "strike_type") return { ...column, enumOptions: STRIKE_OPTIONS };
      if (column.type === "date") return { ...column, dateEpoch: "iso" };
      return column;
    });
  const ticker = (columns || []).find((column) => column.id === "ticker") || { id: "ticker", type: "text" };
  const containing = {
    ...ticker,
    title: "Market ticker containing",
    description: "Use the below to find tickers that match a pattern you are interested in.",
    panel: "market-ticker",
    panelTitle: "Market ticker",
  };
  const query = KALSHI_LIVE_QUERY_ATTRIBUTE_COLUMNS.flatMap((column) =>
    column.id === "tickers" ? [{ ...column, panel: "market-ticker", panelTitle: "Market ticker" }, containing] : [column],
  );
  const ordered = [...query, ...shaped];
  const dates = ordered.filter((column) => column.type === "date");
  const rest = ordered.filter((column) => column.type !== "date");
  const leadIds = ["tickers", "ticker", "volume_fp", "volume_24h_fp", "yes_sub_title", "no_sub_title"];
  const lead = leadIds.map((id) => rest.find((column) => column.id === id)).filter(Boolean);
  const leadSet = new Set(leadIds);
  return [...dates, ...lead, ...rest.filter((column) => !leadSet.has(column.id))];
}

const MAX_MARKETS = 100;
const SEARCH_PLACEHOLDER =
  "Add one or more tickers here, e.g. KXHIGHNY-25JAN01-T77; multiple tickers separated by commas: TICKER1, TICKER2";

function tagLabel(pick) {
  const count = Array.isArray(pick.rows) ? pick.rows.length : 0;
  if (pick.kind === "series" || pick.kind === "event") {
    const noun = pick.kind === "series" ? "Series" : "Event";
    return count ? `${noun} · ${pick.ticker} · ${count}` : `${noun} · ${pick.ticker}`;
  }
  return pick.label || pick.ticker;
}

function SuggestionMetaRow({ status, openTime, closeTime, className }) {
  const live = isKalshiMarketLiveStatus(status);
  const statusLabel = formatKalshiMarketStatusLabel(status);
  const dateRange = formatKalshiMarketDateRange(openTime, closeTime);
  if (!statusLabel && !dateRange) return null;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-right text-[10px] leading-tight text-muted-foreground",
        className,
      )}
    >
      {statusLabel ? (
        <span className="inline-flex items-center gap-1.5">
          {live ? (
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-green-500" aria-hidden />
          ) : (
            <span className="h-2 w-2 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" aria-hidden />
          )}
          <span className={cn(live ? "text-emerald-700 dark:text-emerald-300" : "")}>{statusLabel}</span>
        </span>
      ) : null}
      {dateRange ? <span className="whitespace-nowrap tabular-nums">{dateRange}</span> : null}
    </span>
  );
}

function mergeSearchSuggestions(marketHits, seriesHits, trimmed) {
  const next = [...seriesHits, ...marketHits];
  const upper = trimmed.toUpperCase();
  const tickerLike = isTickerLikeSegment(trimmed);
  next.sort((a, b) => {
    const aExact = a.kind === "market" && a.ticker === upper ? 0 : 1;
    const bExact = b.kind === "market" && b.ticker === upper ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    if (a.kind !== b.kind) {
      if (tickerLike) return a.kind === "market" ? -1 : 1;
      const rank = (kind) => (kind === "market" ? 2 : kind === "event" ? 1 : 0);
      return rank(a.kind) - rank(b.kind);
    }
    return 0;
  });
  const seenMarkets = new Set();
  const seenScope = new Set();
  const deduped = [];
  for (const item of next) {
    if (item.kind === "market") {
      if (seenMarkets.has(item.ticker)) continue;
      seenMarkets.add(item.ticker);
    } else {
      const key = `${item.kind}:${item.ticker}`;
      if (seenScope.has(key)) continue;
      seenScope.add(key);
    }
    deduped.push(item);
  }
  return deduped;
}

function scopeKindLabel(kind) {
  return kind === "event" ? "event" : "series";
}

/** Markets already on the suggestion, or every market in that series or event. */
async function loadScopeMarkets(suggestion) {
  const known = Array.isArray(suggestion?.markets) ? suggestion.markets : [];
  if (known.length) return known;
  const eventTicker = suggestion?.kind === "event" ? String(suggestion.ticker || "").trim() : "";
  const seriesTicker =
    suggestion?.kind === "series"
      ? String(suggestion.ticker || "").trim()
      : String(suggestion?.seriesTicker || "").trim();
  if (!eventTicker && !seriesTicker) return [];
  const rows = [];
  let cursor = "";
  for (let page = 0; page < 5 && rows.length < 1000; page += 1) {
    const params = new URLSearchParams({
      discovery: "1",
      limit: "200",
      mve_filter: "exclude",
    });
    if (eventTicker) params.set("event_ticker", eventTicker);
    else params.set("series_ticker", seriesTicker);
    if (cursor) params.set("cursor", cursor);
    const res = await fetch(`/api/integrations/kalshi-live/markets?${params}`, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "Could not load markets");
    const markets = Array.isArray(data?.markets) ? data.markets : [];
    rows.push(...markets);
    cursor = String(data?.cursor || "").trim();
    if (!cursor || !markets.length) break;
  }
  return normalizeSeriesMarketsForPicker(rows);
}

function marketHitFromSuggestion(item) {
  const ticker = String(item?.ticker || "").trim().toUpperCase();
  if (!ticker) return null;
  return {
    kind: "market",
    ticker,
    title: String(item?.title || ticker).trim() || ticker,
    subtitle: String(item?.subtitle || "").trim() || undefined,
    status: String(item?.status || "").trim() || undefined,
    openTime: String(item?.openTime || "").trim() || undefined,
    closeTime: String(item?.closeTime || "").trim() || undefined,
  };
}

/** The series a market search hit belongs to. Short words never reach the embedding search, so this is how they find a series. */
function seriesHitFromMarketSuggestion(item) {
  const ticker = inferSeriesTickerFromEvent(String(item?.eventTicker || item?.ticker || ""));
  if (!ticker) return null;
  return {
    kind: "series",
    ticker,
    title: String(item?.title || ticker).trim() || ticker,
    markets: [],
  };
}

const inputClassName =
  "flex h-9 w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-xs text-foreground shadow-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * Kalshi Live market search. Focusing the field expands it over the preview so
 * suggestions match the legacy ticker search. A series opens the market picker.
 */
export function KalshiLiveMarketPicker({ picks, onAdd, onRemove, intent = "markets", required = false, tipSide = "right" }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [box, setBox] = useState(null);
  const [seriesModal, setSeriesModal] = useState(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const anchorRef = useRef(null);
  const portalInputRef = useRef(null);
  const listRef = useRef(null);
  const suggestionsRef = useRef(suggestions);
  suggestionsRef.current = suggestions;
  const scrollTopRef = useRef(0);
  const pageRef = useRef({ term: "", cursor: "", hasMore: false, loading: false });
  const seq = useRef(0);
  const abortRef = useRef(null);
  const scopeRequest = useRef(0);
  const picked = new Set((picks || []).map((pick) => pick.id));
  const atCap = (picks || []).length >= MAX_MARKETS;
  const seriesPickerRemaining = Math.max(0, MAX_MARKETS - (picks || []).length);
  const seriesSelectedCount = seriesModal ? seriesModal.selected.size : 0;

  const measure = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dialog = el.closest("[role='dialog']");
    const dialogBottom = dialog ? dialog.getBoundingClientRect().bottom : window.innerHeight;
    const listTop = rect.bottom + 4;
    const listMax = Math.max(180, Math.min(dialogBottom, window.innerHeight) - listTop - 16);
    const frame = el.closest("[data-search-frame]")?.getBoundingClientRect();
    if (frame) {
      const inset = 24;
      const width = Math.max(rect.width, Math.min(720, frame.width - inset * 2));
      const centered = rect.left + rect.width / 2 - width / 2;
      const left = Math.max(frame.left + inset, Math.min(centered, frame.right - inset - width));
      setBox({ top: rect.top, left, width, listMax });
      return;
    }
    const limitRight = dialog ? dialog.getBoundingClientRect().right - 20 : window.innerWidth - 20;
    const width = Math.min(720, Math.max(rect.width, limitRight - rect.left));
    setBox({ top: rect.top, left: rect.left, width, listMax });
  }, []);

  useEffect(() => {
    if (!expanded) return undefined;
    const root = anchorRef.current?.closest("[role='dialog']");
    const locked = [];
    const lock = (node) => {
      if (!(node instanceof HTMLElement)) return;
      locked.push([node, node.style.overflow]);
      node.style.overflow = "hidden";
    };
    if (root) {
      for (const node of root.querySelectorAll("*")) {
        if (!(node instanceof HTMLElement)) continue;
        const style = window.getComputedStyle(node);
        if (/(auto|scroll)/.test(style.overflowY) || /(auto|scroll)/.test(style.overflowX)) lock(node);
      }
    }
    const blockBackgroundScroll = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        event.preventDefault();
        return;
      }
      if (target.closest("[data-kalshi-series-picker]")) return;
      const panel = target.closest("[data-kalshi-search-panel]");
      if (!panel) {
        event.preventDefault();
        return;
      }
      if (target.closest("[data-kalshi-search-results]")) return;
      event.preventDefault();
    };
    document.addEventListener("wheel", blockBackgroundScroll, { capture: true, passive: false });
    document.addEventListener("touchmove", blockBackgroundScroll, { capture: true, passive: false });
    return () => {
      for (const [node, previous] of locked) node.style.overflow = previous;
      document.removeEventListener("wheel", blockBackgroundScroll, { capture: true });
      document.removeEventListener("touchmove", blockBackgroundScroll, { capture: true });
    };
  }, [expanded]);

  useEffect(() => {
    const list = listRef.current;
    if (!expanded || !list) return undefined;
    const onWheel = (event) => {
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * list.clientHeight : event.deltaY;
      const max = Math.max(0, list.scrollHeight - list.clientHeight);
      const next = Math.max(0, Math.min(max, list.scrollTop + delta));
      if (next !== list.scrollTop) list.scrollTop = next;
      event.preventDefault();
      event.stopPropagation();
    };
    list.addEventListener("wheel", onWheel, { passive: false });
    return () => list.removeEventListener("wheel", onWheel);
  }, [expanded, suggestions, box?.listMax]);

  useLayoutEffect(() => {
    if (!expanded) return undefined;
    measure();
    const frame = window.requestAnimationFrame(() => portalInputRef.current?.focus());
    const onReflow = (event) => {
      const list = listRef.current;
      const target = event?.target;
      // resize targets Window; capture scroll can too. Node.contains(Window) throws.
      if (list && (target === list || nodeContains(list, target))) return;
      measure();
    };
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    };
  }, [expanded, measure]);

  useEffect(() => {
    const term = query.trim();
    const mySeq = ++seq.current;
    abortRef.current?.abort();
    scrollTopRef.current = 0;
    pageRef.current = { term, cursor: "", hasMore: false, loading: false };
    if (term.length < 2) {
      setSuggestions([]);
      setLoading(false);
      setLoadingMore(false);
      setError("");
      return undefined;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setLoadingMore(false);
      setError("");
      try {
        const marketHits = [];
        const seriesHits = [];
        const marketSeriesHits = [];
        const wantsSeries = intent === "series" || intent === "forecast";
        let nextCursor = "";
        let hasMore = false;
        const tasks = [
          fetch(`/api/integrations/kalshi-live/search/suggestions?${new URLSearchParams({ q: term, mode: "market_search", limit: "20" })}`, {
            headers: { Accept: "application/json" },
            credentials: "same-origin",
            signal: ac.signal,
          }).then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok || ac.signal.aborted) return;
            const list = Array.isArray(data?.suggestions) ? data.suggestions : [];
            for (const item of list) {
              const hit = marketHitFromSuggestion(item);
              if (hit) marketHits.push(hit);
              const series = wantsSeries ? seriesHitFromMarketSuggestion(item) : null;
              if (series) marketSeriesHits.push(series);
            }
            nextCursor = String(data?.cursor || "").trim();
            hasMore = !!data?.hasMore && !!nextCursor;
          }),
        ];
        if (isKalshiEmbeddingSearchEligible(term)) {
          tasks.push(
            fetch(`/api/integrations/kalshi-live/search/embedding-suggestions?${new URLSearchParams({ q: term })}`, {
              headers: { Accept: "application/json" },
              credentials: "same-origin",
              signal: ac.signal,
            }).then(async (res) => {
              const data = await res.json().catch(() => ({}));
              if (!res.ok || ac.signal.aborted) return;
              const list = Array.isArray(data?.suggestions) ? data.suggestions : [];
              for (const item of list) {
                const seriesTicker = String(item?.ticker || "").trim().toUpperCase();
                const eventTicker = String(item?.eventTicker || "").trim().toUpperCase();
                if (!seriesTicker && !eventTicker) continue;
                const markets = normalizeSeriesMarketsForPicker(item?.markets);
                const eventMarkets = eventTicker
                  ? markets.filter((market) => String(market.eventTicker || "").toUpperCase() === eventTicker)
                  : [];
                const eventTitle = String(item?.raw?.event_title || "").trim();
                if (eventTicker) {
                  seriesHits.push({
                    kind: "event",
                    ticker: eventTicker,
                    seriesTicker,
                    title: eventTitle || String(item?.title || eventTicker).trim(),
                    subtitle: [seriesTicker && seriesTicker !== eventTicker ? seriesTicker : "", String(item?.subtitle || "").trim()]
                      .filter(Boolean)
                      .join(" · ") || undefined,
                    markets: eventMarkets.length ? eventMarkets : markets,
                  });
                }
                if (seriesTicker && seriesTicker !== eventTicker) {
                  seriesHits.push({
                    kind: "series",
                    ticker: seriesTicker,
                    title: String(item?.title || item?.ticker || "Series").trim(),
                    subtitle: String(item?.subtitle || "").trim() || undefined,
                    markets: eventTicker ? [] : markets,
                  });
                }
              }
            }),
          );
        }
        await Promise.allSettled(tasks);
        if (mySeq !== seq.current || ac.signal.aborted) return;
        pageRef.current = { term, cursor: nextCursor, hasMore, loading: false };
        setSuggestions(mergeSearchSuggestions(marketHits, [...seriesHits, ...marketSeriesHits], term));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (mySeq !== seq.current) return;
        setSuggestions([]);
        setError(err instanceof Error ? err.message : "Search failed");
      } finally {
        if (mySeq === seq.current) setLoading(false);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [query, intent]);

  const loadMoreMarkets = useCallback(async () => {
    const page = pageRef.current;
    if (!page.hasMore || page.loading || !page.cursor || page.term.length < 2) return;
    if ((suggestionsRef.current || []).filter((item) => item.kind === "market").length >= 240) {
      page.hasMore = false;
      return;
    }
    page.loading = true;
    setLoadingMore(true);
    const term = page.term;
    try {
      let cursor = page.cursor;
      const collected = [];
      let hasMore = page.hasMore;
      for (let attempt = 0; attempt < 4 && cursor && hasMore; attempt += 1) {
        const params = new URLSearchParams({ q: term, limit: "20", cursor });
        const res = await fetch(`/api/integrations/kalshi-live/search/suggestions?${params}`, {
          headers: { Accept: "application/json" },
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({}));
        if (pageRef.current.term !== term) return;
        if (!res.ok) {
          hasMore = false;
          cursor = "";
          setError(typeof data?.error === "string" ? data.error : "Search failed");
          break;
        }
        const hits = (Array.isArray(data?.suggestions) ? data.suggestions : [])
          .map((item) => marketHitFromSuggestion(item))
          .filter(Boolean);
        collected.push(...hits);
        const nextCursor = String(data?.cursor || "").trim();
        hasMore = !!data?.hasMore && !!nextCursor && nextCursor !== cursor;
        cursor = hasMore ? nextCursor : "";
        if (collected.length) break;
      }
      if (pageRef.current.term !== term) return;
      pageRef.current = { term, cursor, hasMore, loading: false };
      if (collected.length) {
        const markets = [];
        const series = [];
        for (const item of suggestionsRef.current || []) {
          if (item.kind === "market") markets.push(item);
          else series.push(item);
        }
        setSuggestions(mergeSearchSuggestions([...markets, ...collected], series, term));
      }
    } catch (err) {
      if (pageRef.current.term === term) {
        pageRef.current.loading = false;
        setError(err instanceof Error ? err.message : "Search failed");
      }
    } finally {
      if (pageRef.current.term === term) {
        pageRef.current.loading = false;
        setLoadingMore(false);
      }
    }
  }, []);

  function addMarket(market) {
    const ticker = String(market?.ticker || "").trim().toUpperCase();
    if (!ticker || picked.has(`market:${ticker}`) || atCap) return;
    onAdd?.({
      id: `market:${ticker}`,
      kind: "market",
      ticker,
      label: ticker,
      title: String(market?.title || ticker).trim() || ticker,
      subtitle: market?.subtitle,
      marketStatus: market?.status,
      openTime: market?.openTime,
      closeTime: market?.closeTime,
    });
  }

  function openScope(suggestion) {
    const scope = suggestion.kind === "event" ? "event" : "series";
    const known = Array.isArray(suggestion.markets) ? suggestion.markets : [];
    const request = ++scopeRequest.current;
    setSeriesModal({
      title: suggestion.title || suggestion.ticker || "Select markets",
      scope,
      markets: known,
      selected: new Set(),
      loading: known.length === 0,
      error: "",
    });
    if (known.length) return;
    loadScopeMarkets(suggestion)
      .then((markets) => {
        if (scopeRequest.current !== request) return;
        setSeriesModal((current) => (current ? { ...current, markets, loading: false, error: "" } : current));
      })
      .catch((err) => {
        if (scopeRequest.current !== request) return;
        setSeriesModal((current) =>
          current ? { ...current, loading: false, error: err instanceof Error ? err.message : "Could not load markets" } : current,
        );
      });
  }

  function addSeries(series) {
    const ticker = String(series?.ticker || "").trim().toUpperCase();
    if (!ticker || picked.has(`series:${ticker}`) || atCap) return;
    onAdd?.({
      id: `series:${ticker}`,
      kind: "series",
      ticker,
      label: series.title || ticker,
      title: series.title || ticker,
    });
  }

  function addEvent(event) {
    const ticker = String(event?.ticker || "").trim().toUpperCase();
    if (!ticker || picked.has(`event:${ticker}`) || atCap) return;
    onAdd?.({
      id: `event:${ticker}`,
      kind: "event",
      ticker,
      seriesTicker: String(event.seriesTicker || "").trim().toUpperCase() || inferSeriesTickerFromEvent(ticker),
      label: event.title || ticker,
      title: event.title || ticker,
    });
  }

  function chooseSuggestion(suggestion) {
    if (!suggestion || atCap) return;
    setExpanded(false);
    if (intent === "series") {
      if (suggestion.kind === "series") addSeries(suggestion);
      return;
    }
    if (intent === "events") {
      if (suggestion.kind === "event") addEvent(suggestion);
      return;
    }
    if (intent === "forecast") {
      if (suggestion.kind === "series") addSeries(suggestion);
      else if (suggestion.kind === "event") addEvent(suggestion);
      return;
    }
    if (suggestion.kind === "series" || suggestion.kind === "event") openScope(suggestion);
    else addMarket(suggestion);
  }

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (scrollTopRef.current) list.scrollTop = scrollTopRef.current;
    const page = pageRef.current;
    if (!expanded || loading || loadingMore || !page.hasMore) return;
    if (list.scrollHeight - list.scrollTop - list.clientHeight < 80) void loadMoreMarkets();
  }, [suggestions, expanded, loading, loadingMore, loadMoreMarkets]);

  const typed = query.trim();
  const showList = expanded && typed.length >= 2;
  const visiblePicks = (picks || []).slice(0, 8);
  const hiddenPicks = (picks || []).slice(8);

  const suggestionList = useMemo(() => {
    const visibleSuggestions = suggestions.filter((suggestion) => {
      if (intent === "series") return suggestion.kind === "series";
      if (intent === "events") return suggestion.kind === "event";
      if (intent === "forecast") return suggestion.kind === "event" || suggestion.kind === "series";
      return true;
    });
    if (!showList) return null;
    if (!loading && !visibleSuggestions.length) {
      return (
        <motion.p
          key="no-matches"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="mt-1 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-muted-foreground shadow-md"
        >
          No matches for &ldquo;{typed}&rdquo;
        </motion.p>
      );
    }
    if (!visibleSuggestions.length) return null;
    return (
      <motion.ul
        key="suggestions"
        ref={listRef}
        data-kalshi-search-results=""
        role="listbox"
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        onScroll={(event) => {
          const el = event.currentTarget;
          scrollTopRef.current = el.scrollTop;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) void loadMoreMarkets();
        }}
        style={{ maxHeight: box?.listMax || 320 }}
        className="mt-1 overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover py-1 shadow-md"
      >
        {visibleSuggestions.map((suggestion) => {
          const marketCount = Array.isArray(suggestion.markets) ? suggestion.markets.length : 0;
          const seriesTiming = suggestion.kind === "market" ? null : aggregateKalshiMarketTiming(suggestion.markets);
          const kindLabel = suggestion.kind === "market" ? "Market" : suggestion.kind === "event" ? "Event" : "Series";
          const kindBadgeClass =
            suggestion.kind === "market"
              ? "bg-emerald-500/15 text-emerald-900 ring-emerald-600/25 dark:bg-emerald-400/15 dark:text-emerald-100 dark:ring-emerald-400/35"
              : suggestion.kind === "event"
                ? "bg-sky-500/15 text-sky-900 ring-sky-600/25 dark:bg-sky-400/15 dark:text-sky-100 dark:ring-sky-400/35"
                : "bg-violet-500/15 text-violet-900 ring-violet-600/25 dark:bg-violet-400/15 dark:text-violet-100 dark:ring-violet-400/35";
          const added = suggestion.kind === "market" && picked.has(`market:${suggestion.ticker}`);
          return (
            <li key={`${suggestion.kind}:${suggestion.ticker}:${marketCount}`} role="option">
              <button
                type="button"
                disabled={atCap || added}
                className="flex w-full items-start gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseSuggestion(suggestion)}
              >
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="line-clamp-2 block font-medium text-foreground">{suggestion.title || suggestion.ticker}</span>
                  {suggestion.subtitle ? (
                    <span className="line-clamp-1 block text-xs text-muted-foreground">{suggestion.subtitle}</span>
                  ) : null}
                  <span className="block text-xs text-muted-foreground">
                    <span className={cn("rounded px-1.5 py-0.5 font-mono text-[0.65rem] font-medium tracking-wide ring-1", kindBadgeClass)}>
                      {kindLabel}
                    </span>
                    {suggestion.ticker ? ` · ${suggestion.ticker}` : ""}
                    {suggestion.kind === "series" && marketCount ? ` · ${marketCount} markets` : ""}
                    {added ? " · Added" : ""}
                  </span>
                </span>
                {suggestion.kind === "market" ? (
                  <SuggestionMetaRow status={suggestion.status} openTime={suggestion.openTime} closeTime={suggestion.closeTime} />
                ) : seriesTiming ? (
                  <SuggestionMetaRow status={seriesTiming.status} openTime={seriesTiming.openTime} closeTime={seriesTiming.closeTime} />
                ) : null}
              </button>
            </li>
          );
        })}
        {loadingMore ? (
          <li className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Loading more markets
          </li>
        ) : null}
      </motion.ul>
    );
  }, [intent, showList, loading, loadingMore, suggestions, typed, picked, atCap, box?.listMax, loadMoreMarkets]);

  const searchField = (portal) => (
    <div data-search-field="">
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 z-[1] flex h-4 w-4 -translate-y-1/2 items-center justify-center text-muted-foreground">
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
        </span>
        <input
          ref={portal ? portalInputRef : undefined}
          type="text"
          value={query}
          disabled={atCap}
          placeholder={
            intent === "forecast"
              ? "Search for an event or a series"
              : intent === "events"
                ? "Search for an event"
                : intent === "series"
                  ? "Search for a series"
                  : SEARCH_PLACEHOLDER
          }
          aria-label={
            intent === "forecast"
              ? "Search for an event or a series"
              : intent === "events"
                ? "Search for an event"
                : intent === "series"
                  ? "Search for a series"
                  : "Search Kalshi markets"
          }
          aria-required={intent === "forecast" || required ? true : undefined}
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
            setError("");
            if (!expanded) setExpanded(true);
          }}
          onFocus={() => setExpanded(true)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              setExpanded(false);
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              if (intent === "forecast" || (intent === "events" && required)) {
                const match = suggestions.find((item) =>
                  intent === "events" ? item.kind === "event" : item.kind === "event" || item.kind === "series",
                );
                if (expanded && match) {
                  chooseSuggestion(match);
                  return;
                }
                const token = query.trim().toUpperCase();
                if (!token) return;
                if (intent === "events" || token.includes("-")) {
                  addEvent({ ticker: token, title: token, seriesTicker: inferSeriesTickerFromEvent(token) });
                } else addSeries({ ticker: token, title: token });
                setQuery("");
                setExpanded(false);
                return;
              }
              const first = suggestions[0];
              if (expanded && first) chooseSuggestion(first);
            }
          }}
          className={cn(inputClassName, portal && "pr-8", atCap && "opacity-70")}
        />
        {portal ? (
          <button
            type="button"
            aria-label="Close search"
            className="absolute right-2 top-1/2 z-[1] -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setExpanded(false)}
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
      <AnimatePresence>{portal ? suggestionList : null}</AnimatePresence>
    </div>
  );

  return (
    <TooltipProvider delayDuration={200}>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] font-semibold text-foreground">
            {intent === "forecast" ? "Search for an event or a series" : intent === "events" ? "Search for an event" : intent === "series" ? "Search for a series" : "Markets"}
            {intent === "forecast" || required ? <span className="text-destructive"> *</span> : null}
          </p>
          {(picks || []).length ? (
            <span className="text-[10px] text-muted-foreground">{picks.length} selected</span>
          ) : null}
        </div>
        <div ref={anchorRef} className={cn(expanded && "invisible")}>
          {searchField(false)}
        </div>
        <SearchFeatureTip
          anchorRef={anchorRef}
          kind={intent === "events" ? "event" : intent === "series" ? "series" : intent === "forecast" ? "forecast" : "market"}
          required={intent === "forecast" || required}
          side={tipSide}
          open={!expanded}
        />
        {expanded && box && typeof document !== "undefined"
          ? createPortal(
              <>
                <button
                  type="button"
                  aria-label={intent === "events" ? "Close event search" : intent === "series" ? "Close series search" : "Close market search"}
                  className="pointer-events-auto fixed inset-0 z-[600] cursor-default bg-black/25"
                  onMouseDown={() => setExpanded(false)}
                />
                <div
                  data-kalshi-search-panel=""
                  className="pointer-events-auto fixed z-[610]"
                  style={{ top: box.top, left: box.left, width: box.width }}
                >
                  {searchField(true)}
                </div>
              </>,
              document.body,
            )
          : null}
        {intent === "series" || intent === "events" ? null : (
          <p className="text-[10px] leading-snug text-muted-foreground">
            If you don&apos;t know your ticker, search anything and suggestions will populate.
          </p>
        )}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        {picks?.length ? (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {visiblePicks.map((pick) => (
              <PickChip key={pick.id} pick={pick} onRemove={onRemove} />
            ))}
            {hiddenPicks.length ? (
              <Popover open={overflowOpen} onOpenChange={setOverflowOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center rounded-full border border-emerald-600/25 bg-emerald-500/15 px-2 py-px text-[10px] font-semibold leading-4 text-emerald-900 hover:bg-emerald-500/25 dark:text-emerald-100"
                  >
                    +{hiddenPicks.length}
                  </button>
                </PopoverTrigger>
                <PopoverContent side="bottom" align="start" className="z-[620] max-h-80 w-80 overflow-y-auto p-2">
                  <p className="px-1 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {picks.length} {intent === "events" ? "events" : intent === "series" ? "series" : "markets"} selected
                  </p>
                  <ul className="space-y-0.5">
                    {picks.map((pick) => (
                      <li key={pick.id} className="flex items-start justify-between gap-2 rounded-md px-1.5 py-1.5 hover:bg-muted/60">
                        <PickDetails pick={pick} />
                        <button
                          type="button"
                          aria-label={`Remove ${tagLabel(pick)}`}
                          className="mt-0.5 shrink-0 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          onClick={() => onRemove?.(pick.id)}
                        >
                          <X className="h-3 w-3" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
            ) : null}
          </div>
        ) : null}

        <Dialog
          open={!!seriesModal}
          onOpenChange={(open) => {
            if (!open) setSeriesModal(null);
          }}
        >
          <DialogContent data-kalshi-series-picker="" overlayClassName="z-[700]" className="z-[700] max-h-[85vh] max-w-lg overflow-hidden sm:max-w-xl">
            <DialogHeader>
              <DialogTitle className="pr-6 text-base">{seriesModal?.title || "Select markets"}</DialogTitle>
              <DialogDescription>
                {seriesModal?.loading
                  ? `Loading markets in this ${scopeKindLabel(seriesModal?.scope)}.`
                  : `Select all or pick the markets you want. Each market gets its own sheet.`}
                {seriesModal?.markets?.length
                  ? ` ${seriesModal.markets.length} market${seriesModal.markets.length === 1 ? "" : "s"} in this ${scopeKindLabel(seriesModal.scope)}.`
                  : ""}
              </DialogDescription>
            </DialogHeader>
            {(seriesModal?.markets || []).length > 0 ? (
              <div className="-mt-1 flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full px-3 text-xs font-normal"
                  onClick={() => {
                    setSeriesModal((prev) => {
                      if (!prev) return prev;
                      const allSelected =
                        prev.markets.length > 0 &&
                        (prev.selected.size >= seriesPickerRemaining || prev.markets.every((market) => prev.selected.has(market.ticker)));
                      if (allSelected || seriesPickerRemaining <= 0) return { ...prev, selected: new Set() };
                      const selected = new Set();
                      for (const market of prev.markets) {
                        if (selected.size >= seriesPickerRemaining) break;
                        selected.add(market.ticker);
                      }
                      return { ...prev, selected };
                    });
                  }}
                >
                  {seriesModal &&
                  seriesModal.markets.length > 0 &&
                  seriesModal.selected.size > 0 &&
                  (seriesModal.selected.size >= seriesPickerRemaining ||
                    seriesModal.markets.every((market) => seriesModal.selected.has(market.ticker)))
                    ? "Deselect all"
                    : "Select all"}
                </Button>
              </div>
            ) : null}
            <div className="max-h-[min(24rem,50vh)] space-y-1 overflow-auto pr-1">
              {seriesModal?.loading ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading markets
                </p>
              ) : seriesModal?.error ? (
                <p className="text-sm text-muted-foreground">{seriesModal.error}</p>
              ) : (seriesModal?.markets || []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No markets available for this {scopeKindLabel(seriesModal?.scope)}.</p>
              ) : (
                (seriesModal?.markets || []).map((market) => {
                  const checked = seriesModal?.selected.has(market.ticker);
                  const blocked = !checked && (seriesModal?.selected.size || 0) >= seriesPickerRemaining;
                  return (
                    <button
                      key={market.ticker}
                      type="button"
                      disabled={blocked}
                      className={cn(
                        "flex w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left transition-colors",
                        checked
                          ? "border-primary/40 bg-primary/5"
                          : blocked
                            ? "cursor-not-allowed border-border/40 bg-muted/20 opacity-60"
                            : "border-border/60 bg-background hover:bg-muted/30",
                      )}
                      onClick={() => {
                        setSeriesModal((prev) => {
                          if (!prev) return prev;
                          const selected = new Set(prev.selected);
                          if (selected.has(market.ticker)) selected.delete(market.ticker);
                          else if (selected.size < seriesPickerRemaining) selected.add(market.ticker);
                          return { ...prev, selected };
                        });
                      }}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border",
                          checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background",
                        )}
                      >
                        {checked ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                      </span>
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 text-xs font-medium text-foreground">{market.title || market.ticker}</span>
                          <SuggestionMetaRow status={market.status} openTime={market.openTime} closeTime={market.closeTime} />
                        </span>
                        <span className="block font-mono text-[10px] text-muted-foreground">{market.ticker}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="ghost" size="sm" onClick={() => setSeriesModal(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!seriesSelectedCount}
                onClick={() => {
                  if (!seriesModal) return;
                  for (const market of seriesModal.markets) {
                    if (seriesModal.selected.has(market.ticker)) addMarket(market);
                  }
                  setSeriesModal(null);
                }}
              >
                Add {seriesSelectedCount > 0 ? `${seriesSelectedCount} ` : ""}market
                {seriesSelectedCount === 1 ? "" : "s"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    </TooltipProvider>
  );
}

function PickDetails({ pick }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium leading-snug text-foreground">{pick.title || pick.label || pick.ticker}</p>
      <p className="font-mono text-[10px] text-muted-foreground">{pick.ticker}</p>
      {pick.error ? <p className="text-[10px] text-destructive">{pick.error}</p> : null}
      <SuggestionMetaRow status={pick.marketStatus} openTime={pick.openTime} closeTime={pick.closeTime} />
    </div>
  );
}

function PickChip({ pick, onRemove }) {
  const label = tagLabel(pick);
  const ticker = String(pick?.ticker || "").trim();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          data-kalshi-pick-chip=""
          data-kalshi-pick-ticker={ticker || undefined}
          data-kalshi-pick-status={pick.status || undefined}
          className={cn(
            "inline-flex max-w-full items-center gap-0.5 rounded-full border py-px pl-1.5 pr-0.5 text-[10px] font-medium leading-4",
            pick.status === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-emerald-600/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100",
          )}
        >
          {pick.status === "loading" ? <Loader2 className="h-2.5 w-2.5 shrink-0 animate-spin" aria-hidden /> : null}
          <span className="truncate font-mono">{label}</span>
          <button
            type="button"
            aria-label={`Remove ${label}`}
            className="rounded-full p-0.5 text-emerald-800/70 hover:bg-emerald-500/20 hover:text-emerald-950 dark:text-emerald-100/80"
            onClick={() => onRemove?.(pick.id)}
          >
            <X className="h-2.5 w-2.5" aria-hidden />
          </button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="z-[620] max-w-xs text-pretty">
        <PickDetails pick={pick} />
      </TooltipContent>
    </Tooltip>
  );
}
