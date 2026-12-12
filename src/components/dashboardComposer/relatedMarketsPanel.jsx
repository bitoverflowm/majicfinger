"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, GitBranch, Loader2, RefreshCw } from "lucide-react";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useIntegrationConnect } from "@/components/dashboardComposer/integrationConnectDialog";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  fetchRelatedMarketsForVenue,
  groupRelatedMarkets,
  listVisibleRelatedMarketSeeds,
  mergeRelatedPanelRow,
  relatedMarketSeedKey,
  relatedSeedSetKey,
  retainRelatedResultsForSeeds,
  streamRelatedMarketsFromCanvas,
} from "@/lib/relatedMarkets";
import { isPolymarketTimeoutError } from "@/lib/relatedMarkets/polymarketRelated";
import { relatedMarketToConnectPick } from "@/lib/relatedMarkets/relatedMarketToConnectPick";

const SECTION_LABEL =
  "font-mono text-[10px] font-medium uppercase tracking-wide text-muted-foreground";
const MUTED = "text-[10px] leading-snug text-muted-foreground";

function marketRowKey(market) {
  return `${market?.venue || ""}:${market?.id || market?.ticker || market?.slug || ""}`;
}

function MarketRow({ market, onSelect, selecting }) {
  const label = String(market?.label || "").trim();
  const title = String(market?.title || market?.ticker || market?.slug || market?.id || "").trim();
  const sub =
    market?.venue === "kalshi"
      ? String(market?.ticker || "")
      : String(market?.slug || market?.id || "");
  const clickable = typeof onSelect === "function";
  return (
    <li className="min-w-0">
      <button
        type="button"
        disabled={!clickable || selecting}
        onClick={() => onSelect?.(market)}
        className={cn(
          "w-full min-w-0 rounded border border-border/60 bg-background/80 px-2 py-1.5 text-left transition",
          clickable && !selecting
            ? "hover:border-border hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            : "",
          selecting ? "opacity-70" : "",
        )}
      >
        <div className="flex min-w-0 items-start justify-between gap-1.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-medium leading-tight text-foreground" title={title}>
              {title}
            </div>
            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {label ? (
                <span className="rounded bg-muted/70 px-1 py-px text-[9px] font-medium text-foreground/80">
                  {label}
                </span>
              ) : null}
              {sub ? (
                <span className={cn(MUTED, "min-w-0 truncate font-mono")} title={sub}>
                  {sub}
                </span>
              ) : null}
            </div>
          </div>
          {selecting ? (
            <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          ) : null}
        </div>
      </button>
    </li>
  );
}

function MarketUl({ markets, onSelectMarket, selectingKey }) {
  const list = Array.isArray(markets) ? markets : [];
  if (!list.length) return null;
  return (
    <ul className="grid min-w-0 gap-1">
      {list.map((market) => {
        const key = marketRowKey(market);
        return (
          <MarketRow
            key={key}
            market={market}
            onSelect={onSelectMarket}
            selecting={selectingKey === key}
          />
        );
      })}
    </ul>
  );
}

function FamilySection({ family, defaultOpen, onSelectMarket, selectingKey }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const subgroups = Array.isArray(family?.subgroups) ? family.subgroups : [];
  const markets = Array.isArray(family?.markets) ? family.markets : [];
  const subtitle = String(family?.subtitle || "").trim();

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="min-w-0 rounded border border-border/50 bg-background/40"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full min-w-0 items-center justify-between gap-2 px-2 py-1.5 text-left hover:bg-muted/40"
        >
          <span className="min-w-0">
            <span className="block truncate text-[11px] font-semibold leading-tight text-foreground">
              {family?.title || "Markets"}
            </span>
            {subtitle ? (
              <span className={cn(MUTED, "mt-0.5 block truncate font-mono")} title={subtitle}>
                {subtitle}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <span className={MUTED}>{family?.count ?? 0}</span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 text-muted-foreground transition-transform duration-200",
                open ? "rotate-180" : "",
              )}
              aria-hidden
            />
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border/40 px-1.5 pb-1.5 pt-1">
        {subgroups.length ? (
          <div className="grid min-w-0 gap-1">
            {subgroups.map((sub) => (
              <PeriodSubgroup
                key={sub.id || sub.title}
                subgroup={sub}
                onSelectMarket={onSelectMarket}
                selectingKey={selectingKey}
              />
            ))}
          </div>
        ) : (
          <MarketUl markets={markets} onSelectMarket={onSelectMarket} selectingKey={selectingKey} />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function PeriodSubgroup({ subgroup, onSelectMarket, selectingKey }) {
  const count = subgroup?.count ?? (Array.isArray(subgroup?.markets) ? subgroup.markets.length : 0);
  const [open, setOpen] = useState(count <= 12);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 rounded border border-border/40">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full min-w-0 items-center justify-between gap-2 px-2 py-1 text-left hover:bg-muted/30"
        >
          <span className="truncate text-[10px] font-medium text-foreground/90">
            {subgroup?.title || "All"}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <span className={MUTED}>{count}</span>
            <ChevronDown
              className={cn(
                "h-3 w-3 text-muted-foreground transition-transform duration-200",
                open ? "rotate-180" : "",
              )}
              aria-hidden
            />
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="px-1 pb-1 pt-0.5">
        <MarketUl
          markets={subgroup?.markets}
          onSelectMarket={onSelectMarket}
          selectingKey={selectingKey}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

function RelatedList({ title, markets, empty, totalHint, venue, gameId, onSelectMarket, selectingKey }) {
  const list = Array.isArray(markets) ? markets : [];
  const families = useMemo(
    () => groupRelatedMarkets(markets, { venue, gameId }),
    [markets, venue, gameId],
  );
  const useGroups = families.length > 0 && (families.length > 1 || (families[0]?.count ?? 0) > 1);

  return (
    <section className="grid min-w-0 gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className={SECTION_LABEL}>{title}</h3>
        <span className={MUTED}>
          {list.length}
          {totalHint && totalHint > list.length ? ` / ${totalHint}` : ""}
        </span>
      </div>
      {list.length ? (
        useGroups ? (
          <div className="grid min-w-0 gap-1">
            {families.map((family, index) => (
              <FamilySection
                key={family.id || family.title}
                family={family}
                defaultOpen={index === 0 || (family.count ?? 0) <= 6}
                onSelectMarket={onSelectMarket}
                selectingKey={selectingKey}
              />
            ))}
          </div>
        ) : (
          <MarketUl markets={list} onSelectMarket={onSelectMarket} selectingKey={selectingKey} />
        )
      ) : (
        <p className={MUTED}>{empty}</p>
      )}
    </section>
  );
}

function seedHeading(seed) {
  return String(
    seed?.title || seed?.kalshiTicker || seed?.slug || seed?.conditionId || seed?.polymarketId || "Market",
  ).trim();
}

function SkeletonRows({ count = 3 }) {
  return (
    <ul className="grid min-w-0 gap-1" aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <li
          key={index}
          className="min-w-0 rounded border border-border/40 bg-muted/30 px-2 py-1.5"
        >
          <div className="h-3 w-3/4 max-w-[12rem] animate-pulse rounded bg-muted-foreground/15" />
          <div className="mt-1.5 h-2.5 w-1/2 max-w-[8rem] animate-pulse rounded bg-muted-foreground/10" />
        </li>
      ))}
    </ul>
  );
}

function SeedRelatedCard({ venue, row, onRetrySeed, onSelectMarket, selectingKey }) {
  const seed = row?.seed;
  const title = seedHeading(seed);
  const identity =
    venue === "kalshi"
      ? String(seed?.kalshiTicker || seed?.eventTicker || "")
      : String(seed?.slug || seed?.eventId || seed?.conditionId || seed?.polymarketId || "");
  const pending = row?.status === "pending" || row?.status === "loading";
  const partial = row?.status === "partial";
  const retry = row?.status === "retry" || row?.retryable;
  const hasMarkets =
    (Array.isArray(row?.sameOccurrence) && row.sameOccurrence.length > 0) ||
    (Array.isArray(row?.broader) && row.broader.length > 0);
  const showSkeleton = (pending || partial) && !hasMarkets;
  const waitingBroader =
    partial &&
    Array.isArray(row?.sameOccurrence) &&
    row.sameOccurrence.length > 0 &&
    !(Array.isArray(row?.broader) && row.broader.length > 0);

  return (
    <article className="min-w-0 rounded-md border border-border/70 bg-muted/10 px-2 py-2">
      <header className="mb-2 flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold leading-tight text-foreground" title={title}>
            {title}
          </div>
          {identity ? (
            <div className={cn(MUTED, "mt-0.5 truncate font-mono")} title={identity}>
              {identity}
            </div>
          ) : null}
        </div>
        {pending || partial ? (
          <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
        ) : null}
      </header>
      {showSkeleton ? (
        <div className="grid min-w-0 gap-2.5">
          <section className="grid min-w-0 gap-1">
            <h3 className={SECTION_LABEL}>Same occurrence</h3>
            <SkeletonRows count={3} />
          </section>
          <section className="grid min-w-0 gap-1">
            <h3 className={SECTION_LABEL}>Broader</h3>
            <SkeletonRows count={2} />
          </section>
        </div>
      ) : (
        <>
          {retry ? (
            <div className="mb-2 flex min-w-0 items-start justify-between gap-2">
              <p className="text-[10px] leading-snug text-amber-700 dark:text-amber-400">
                Polymarket timed out for this market. Other venues on this tab are unchanged.
              </p>
              {typeof onRetrySeed === "function" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 shrink-0 px-1.5 text-[10px]"
                  onClick={() => onRetrySeed(seed)}
                >
                  Retry
                </Button>
              ) : null}
            </div>
          ) : null}
          {row.error && !retry ? (
            <p className="mb-2 text-[10px] text-amber-700 dark:text-amber-400">{row.error}</p>
          ) : null}
          {row.meta?.unresolvedParent ? (
            <p className={cn(MUTED, "mb-2")}>
              Could not resolve a parent Polymarket event from this market’s saved event id or Gamma slug.
            </p>
          ) : null}
          {partial && hasMarkets && venue === "polymarket" && row.meta?.parentOnly ? (
            <p className={cn(MUTED, "mb-2")}>Parent markets loaded — checking sibling events…</p>
          ) : null}
          {waitingBroader && venue === "kalshi" ? (
            <p className={cn(MUTED, "mb-2")}>Same occurrence loaded — checking broader series…</p>
          ) : null}
          {row.meta?.siblingsFailed ? (
            <p className={cn(MUTED, "mb-2")}>Sibling events failed; showing parent event markets.</p>
          ) : null}
          <div className="grid min-w-0 gap-2.5">
            <RelatedList
              title="Same occurrence"
              markets={row.sameOccurrence}
              totalHint={row.meta?.sameOccurrenceTotal}
              venue={venue}
              gameId={row.meta?.gameId}
              onSelectMarket={onSelectMarket}
              selectingKey={selectingKey}
              empty={
                venue === "kalshi"
                  ? "No sibling Kalshi markets for this event yet."
                  : "No sibling Polymarket markets for this event yet."
              }
            />
            {waitingBroader && !(Array.isArray(row?.broader) && row.broader.length) ? (
              <section className="grid min-w-0 gap-1">
                <h3 className={SECTION_LABEL}>Broader</h3>
                <SkeletonRows count={2} />
              </section>
            ) : (
              <RelatedList
                title="Broader"
                markets={row.broader}
                venue={venue}
                onSelectMarket={onSelectMarket}
                selectingKey={selectingKey}
                empty={
                  venue === "kalshi"
                    ? "No other open events in this series."
                    : "No other open events in this series."
                }
              />
            )}
          </div>
        </>
      )}
    </article>
  );
}

function VenuePane({ venue, rows, emptyMessage, onRetrySeed, onSelectMarket, selectingKey }) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    return <p className={cn(MUTED, "py-4")}>{emptyMessage}</p>;
  }
  return (
    <div className="grid min-w-0 gap-3">
      {list.map((row) => (
        <SeedRelatedCard
          key={row.key || row.seed?.blockId || seedHeading(row.seed)}
          venue={venue}
          row={row}
          onRetrySeed={onRetrySeed}
          onSelectMarket={onSelectMarket}
          selectingKey={selectingKey}
        />
      ))}
    </div>
  );
}

/**
 * Canvas chrome Related markets — Kalshi / Polymarket tabs.
 * Streams per-seed results as venue fetches complete.
 * @param {{ className?: string, embedded?: boolean }} props
 */
export function RelatedMarketsPanel({ className, embedded = false }) {
  const canvas = useWorkspaceCanvas();
  const connect = useIntegrationConnect();
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  const [venueTab, setVenueTab] = useState("kalshi");
  const [loading, setLoading] = useState(false);
  const [seeds, setSeeds] = useState([]);
  const [resultsByKey, setResultsByKey] = useState(() => new Map());
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectingKey, setSelectingKey] = useState("");
  const selectAbortRef = useRef(null);

  const relatedBlocks = canvas?.blocks;
  const relatedSelectedId = canvas?.selectedId;
  // Fingerprint seed identity only — ignore canvas context churn (realtime ticks, enrichment, etc.).
  const seedSetKey = useMemo(() => {
    return relatedSeedSetKey(listVisibleRelatedMarketSeeds({ blocks: relatedBlocks, selectedId: relatedSelectedId }));
  }, [relatedBlocks, relatedSelectedId]);

  const selectedVenueHint = useMemo(() => {
    const selected = (canvas?.blocks || []).find((b) => b?.id === canvas?.selectedId);
    return String(selected?.pull?.venue || selected?.integrationId || "").toLowerCase();
  }, [canvas?.blocks, canvas?.selectedId]);

  useEffect(() => {
    const polyCount = seeds.filter((s) => s.venue === "polymarket").length;
    const kalshiCount = seeds.filter((s) => s.venue === "kalshi").length;
    if (selectedVenueHint.includes("poly") && polyCount) setVenueTab("polymarket");
    else if (selectedVenueHint.includes("kalshi") && kalshiCount) setVenueTab("kalshi");
    else if (!kalshiCount && polyCount) setVenueTab("polymarket");
    else if (kalshiCount) setVenueTab("kalshi");
  }, [selectedVenueHint, seeds]);

  useEffect(() => {
    const canvasNow = canvasRef.current;
    if (!canvasNow) {
      setSeeds([]);
      setResultsByKey(new Map());
      setError("Open a dashboard with market sheets to load related markets.");
      return undefined;
    }

    const visible = listVisibleRelatedMarketSeeds(canvasNow);
    setSeeds(visible);
    // Keep already-shown rows for seeds that still exist; only new keys start pending.
    setResultsByKey((prev) => retainRelatedResultsForSeeds(prev, visible));
    setError("");
    setLoading(true);

    const abort = new AbortController();
    streamRelatedMarketsFromCanvas(canvasNow, {
      signal: abort.signal,
      onSeeds: (nextSeeds) => {
        if (abort.signal.aborted) return;
        setSeeds(nextSeeds);
      },
      onResult: (row) => {
        if (abort.signal.aborted || !row?.key) return;
        setResultsByKey((prev) => {
          const next = new Map(prev);
          next.set(row.key, mergeRelatedPanelRow(prev.get(row.key), row));
          return next;
        });
      },
    })
      .catch((err) => {
        if (abort.signal.aborted) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });

    return () => abort.abort();
    // seedSetKey (not canvas) — refetch only when visible market identities change or user refreshes.
  }, [seedSetKey, reloadNonce]);

  const orderedResults = useMemo(() => {
    return seeds.map((seed) => {
      const key = relatedMarketSeedKey(seed);
      return (
        resultsByKey.get(key) || {
          key,
          seed,
          sameOccurrence: [],
          broader: [],
          meta: { venue: seed.venue },
          status: "pending",
        }
      );
    });
  }, [seeds, resultsByKey]);

  const kalshiRows = orderedResults.filter((row) => row.seed?.venue === "kalshi");
  const polyRows = orderedResults.filter((row) => row.seed?.venue === "polymarket");
  const seedCount = seeds.length;
  const readyCount = orderedResults.filter(
    (row) => row.status === "ready" || row.status === "error" || row.status === "retry",
  ).length;

  const selectRelatedMarket = async (market) => {
    if (!market || selectingKey) return;
    const key = marketRowKey(market);
    selectAbortRef.current?.abort();
    const abort = new AbortController();
    selectAbortRef.current = abort;
    setSelectingKey(key);
    try {
      // Same-venue Connect only (Kalshi→kalshiLive, Poly→polymarket) — not MatchStep/fast-track.
      const seed = await relatedMarketToConnectPick(market, { signal: abort.signal });
      if (abort.signal.aborted) return;
      if (!seed?.integrationId || !seed?.pick) {
        const { toast } = await import("sonner");
        toast.error("Could not open that market in Connect.");
        return;
      }
      if (typeof connect?.openBuildWithMarket !== "function") {
        const { toast } = await import("sonner");
        toast.error("Connect is unavailable on this screen.");
        return;
      }
      connect.openBuildWithMarket(seed);
    } catch (err) {
      if (abort.signal.aborted || err?.name === "AbortError") return;
      const { toast } = await import("sonner");
      toast.error(err instanceof Error ? err.message : "Could not open that market.");
    } finally {
      if (selectAbortRef.current === abort) {
        selectAbortRef.current = null;
        setSelectingKey("");
      }
    }
  };

  const retryPolymarketSeed = async (seed) => {
    if (!seed || seed.venue !== "polymarket") return;
    const key = relatedMarketSeedKey(seed);
    if (!key) return;
    setResultsByKey((prev) => {
      const next = new Map(prev);
      next.set(
        key,
        mergeRelatedPanelRow(prev.get(key), {
          key,
          seed,
          sameOccurrence: [],
          broader: [],
          meta: { venue: "polymarket" },
          status: "loading",
          error: "",
          retryable: false,
        }),
      );
      return next;
    });
    try {
      const fetched = await fetchRelatedMarketsForVenue({
        ...seed,
        onPartial: (partial) => {
          setResultsByKey((prev) => {
            const next = new Map(prev);
            next.set(
              key,
              mergeRelatedPanelRow(prev.get(key), {
                key,
                seed,
                sameOccurrence: partial.sameOccurrence || [],
                broader: partial.broader || [],
                meta: partial.meta || { venue: "polymarket" },
                status: "partial",
              }),
            );
            return next;
          });
        },
      });
      setResultsByKey((prev) => {
        const next = new Map(prev);
        next.set(key, {
          key,
          seed,
          sameOccurrence: fetched.sameOccurrence || [],
          broader: fetched.broader || [],
          meta: fetched.meta || { venue: "polymarket" },
          status: "ready",
        });
        return next;
      });
    } catch (err) {
      const timeout = isPolymarketTimeoutError(err);
      setResultsByKey((prev) => {
        const next = new Map(prev);
        next.set(
          key,
          mergeRelatedPanelRow(prev.get(key), {
            key,
            seed,
            sameOccurrence: [],
            broader: [],
            meta: { venue: "polymarket" },
            status: timeout ? "retry" : "error",
            error: err instanceof Error ? err.message : String(err),
            retryable: timeout,
          }),
        );
        return next;
      });
    }
  };

  return (
    <div
      className={cn(
        "flex h-full min-h-0 w-full min-w-0 flex-col gap-2 overflow-hidden",
        embedded ? "px-1.5 py-2" : "p-2",
        className,
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-0.5">
        {embedded ? (
          <p className={cn(MUTED, "min-w-0 flex-1")}>
            {seedCount
              ? loading
                ? `Loading ${readyCount}/${seedCount}…`
                : `Related for ${seedCount} market${seedCount === 1 ? "" : "s"} on this tab.`
              : "Same occurrence and broader for each market on this tab."}
          </p>
        ) : (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
              <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden />
              Related markets
            </div>
            <p className={MUTED}>Per visible market on this tab — streams in as fetches finish.</p>
          </div>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          onClick={() => setReloadNonce((n) => n + 1)}
          aria-label="Refresh related markets"
          disabled={loading}
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {error ? <p className="px-0.5 text-[10px] text-amber-700 dark:text-amber-400">{error}</p> : null}

      <Tabs value={venueTab} onValueChange={setVenueTab} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TabsList className="h-7 w-full shrink-0 justify-start gap-0.5 rounded bg-slate-100 p-px dark:bg-slate-800">
          <TabsTrigger value="kalshi" className="h-6 flex-1 px-2 text-[10px]">
            Kalshi{kalshiRows.length ? ` · ${kalshiRows.length}` : ""}
          </TabsTrigger>
          <TabsTrigger value="polymarket" className="h-6 flex-1 px-2 text-[10px]">
            Polymarket{polyRows.length ? ` · ${polyRows.length}` : ""}
          </TabsTrigger>
        </TabsList>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden pt-2">
          <TabsContent value="kalshi" className="m-0">
            <VenuePane
              venue="kalshi"
              rows={kalshiRows}
              emptyMessage="No Kalshi markets on this tab."
              onSelectMarket={selectRelatedMarket}
              selectingKey={selectingKey}
            />
          </TabsContent>
          <TabsContent value="polymarket" className="m-0">
            <VenuePane
              venue="polymarket"
              rows={polyRows}
              emptyMessage="No Polymarket markets on this tab."
              onRetrySeed={retryPolymarketSeed}
              onSelectMarket={selectRelatedMarket}
              selectingKey={selectingKey}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
