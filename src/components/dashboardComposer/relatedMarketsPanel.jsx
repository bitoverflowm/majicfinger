"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, GitBranch, Loader2, RefreshCw } from "lucide-react";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useIntegrationConnect } from "@/components/dashboardComposer/integrationConnectDialog";
import { formatCents } from "@/components/dashboardComposer/recipes/polymarketMarketSearch";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  LYCHEE_DEFAULT_KALSHI_ICON,
  LYCHEE_DEFAULT_POLYMARKET_ICON,
} from "@/lib/markets/marketOutcomeIcons";
import {
  buildOnDashboardAliasSet,
  dedupeRelatedMarkets,
  fetchRelatedMarketsForVenue,
  groupRelatedMarkets,
  isRelatedMarketOnDashboard,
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
  "text-[10px] font-medium uppercase tracking-wide text-muted-foreground";
const MUTED = "text-[10px] leading-snug text-muted-foreground";

function marketRowKey(market) {
  return `${market?.venue || ""}:${market?.id || market?.ticker || market?.slug || ""}`;
}

function asPrice01(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n < 0 || n > 1) return null;
  return n;
}

function relatedYesNo(market) {
  const yes =
    asPrice01(market?.yesPrice) ??
    asPrice01(Array.isArray(market?.prices) ? market.prices[0] : null) ??
    asPrice01(market?.lastPrice) ??
    asPrice01(market?.yesBid) ??
    null;
  const no =
    asPrice01(market?.noPrice) ??
    asPrice01(Array.isArray(market?.prices) ? market.prices[1] : null) ??
    (yes != null ? Math.max(0, Math.min(1, 1 - yes)) : null);
  return { yes, no };
}

function RelatedMarketIcon({ market }) {
  const [broken, setBroken] = useState(false);
  const venue = String(market?.venue || "").toLowerCase();
  const kalshi = venue === "kalshi";
  const src = String(market?.icon || market?.imageUrl || "").trim();
  const fallback = kalshi ? LYCHEE_DEFAULT_KALSHI_ICON : LYCHEE_DEFAULT_POLYMARKET_ICON;
  const letter = String(market?.title || market?.ticker || market?.slug || "?").trim().charAt(0).toUpperCase();
  const show = !broken && (src || fallback);
  const wordmark = /\/kalshi\.png$|\/landing\/logos\/kalshi|\/polymarket\.png$/i.test(src || fallback);

  if (!show) {
    return (
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md text-[12px] font-semibold",
          kalshi ? "bg-[#28CC95] text-slate-950" : "bg-[#2E5CFF]/15 text-[#2E5CFF]",
        )}
        aria-hidden
      >
        {letter}
      </span>
    );
  }

  if (wordmark || (!src && fallback)) {
    return (
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md p-1.5",
          kalshi ? "bg-[#28CC95]" : "bg-[#2E5CFF]",
        )}
        aria-hidden
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src || fallback}
          alt=""
          loading="lazy"
          onError={() => setBroken(true)}
          className="size-full object-contain"
        />
      </span>
    );
  }

  return (
    <span className="relative size-8 shrink-0 overflow-hidden rounded-md bg-muted" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="absolute inset-0 size-full object-cover"
      />
    </span>
  );
}

function YesNoPrices({ market }) {
  const { yes, no } = relatedYesNo(market);
  if (yes == null && no == null) return null;
  return (
    <div className="grid shrink-0 gap-0.5 text-right tabular-nums leading-none">
      <div className="flex items-baseline justify-end gap-1">
        <span className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">Yes</span>
        <span className="text-[12px] font-semibold text-foreground">{formatCents(yes)}</span>
      </div>
      <div className="flex items-baseline justify-end gap-1">
        <span className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">No</span>
        <span className="text-[11px] font-medium text-muted-foreground">{formatCents(no)}</span>
      </div>
    </div>
  );
}

/** Human-readable type chip — skip ALLCAPS series tickers like KXNFLGAME. */
function relatedTypeLabel(market) {
  const scope = String(market?.competitionScope || "").trim();
  if (scope) return scope;
  const sports = String(market?.sportsMarketType || "").trim();
  if (sports) {
    const line = market?.line;
    if (line != null && String(line).trim() !== "") return `${sports} · ${line}`;
    return sports;
  }
  const label = String(market?.label || "").trim();
  if (!label) return "";
  // "KXNFLGAME · Game" → "Game"; leave Polymarket-style labels alone.
  const stripped = label.replace(/^[A-Z][A-Z0-9]{2,}(?:\s*·\s*)/, "").trim();
  return stripped || label;
}

function MarketRow({ market, onSelect, selecting, onDashboard }) {
  const typeLabel = relatedTypeLabel(market);
  const title = String(market?.title || market?.ticker || market?.slug || market?.id || "").trim();
  const eventTitle = String(market?.eventTitle || "").trim();
  const yesSubtitle = String(market?.yesSubtitle || market?.groupItemTitle || "").trim();
  const infoBits = [];
  if (typeLabel) infoBits.push(typeLabel);
  if (yesSubtitle && yesSubtitle !== title && yesSubtitle.toLowerCase() !== typeLabel.toLowerCase()) {
    infoBits.push(yesSubtitle);
  }
  if (eventTitle && eventTitle !== title && !infoBits.includes(eventTitle)) {
    infoBits.push(eventTitle);
  }
  const infoLine = infoBits.join(" · ");
  const identityHint =
    market?.venue === "kalshi"
      ? String(market?.ticker || "")
      : String(market?.slug || market?.id || "");
  const clickable = typeof onSelect === "function";
  const tipParts = [title];
  if (identityHint) tipParts.push(identityHint);
  if (onDashboard) tipParts.push("Already on this tab");
  return (
    <li className="min-w-0">
      <button
        type="button"
        disabled={!clickable || selecting}
        onClick={() => onSelect?.(market)}
        title={tipParts.join("\n")}
        aria-label={onDashboard ? `${title} (already on this tab)` : undefined}
        className={cn(
          "w-full min-w-0 rounded-md border px-2 py-1.5 text-left transition",
          onDashboard
            ? "border-border/40 bg-muted/25"
            : "border-border/50 bg-background/90",
          clickable && !selecting
            ? "hover:border-border hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            : "",
          selecting ? "opacity-70" : "",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <RelatedMarketIcon market={market} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-start gap-1.5">
              <div className="line-clamp-2 min-w-0 flex-1 text-[12px] font-semibold leading-snug text-foreground">
                {title}
              </div>
              {onDashboard ? (
                <span
                  className="mt-0.5 shrink-0 text-[9px] font-medium uppercase tracking-wide text-muted-foreground"
                  aria-hidden
                >
                  On tab
                </span>
              ) : null}
            </div>
            {infoLine ? (
              <div className={cn(MUTED, "mt-0.5 truncate")} title={infoLine}>
                {infoLine}
              </div>
            ) : null}
          </div>
          {selecting ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <YesNoPrices market={market} />
          )}
        </div>
      </button>
    </li>
  );
}

function MarketUl({ markets, onSelectMarket, selectingKey, onDashboardAliases }) {
  const list = dedupeRelatedMarkets(Array.isArray(markets) ? markets : []);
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
            onDashboard={isRelatedMarketOnDashboard(market, onDashboardAliases)}
          />
        );
      })}
    </ul>
  );
}

function FamilySection({ family, defaultOpen, onSelectMarket, selectingKey, onDashboardAliases }) {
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
              <span className={cn(MUTED, "mt-0.5 block truncate")} title={subtitle}>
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
                onDashboardAliases={onDashboardAliases}
              />
            ))}
          </div>
        ) : (
          <MarketUl
            markets={markets}
            onSelectMarket={onSelectMarket}
            selectingKey={selectingKey}
            onDashboardAliases={onDashboardAliases}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function PeriodSubgroup({ subgroup, onSelectMarket, selectingKey, onDashboardAliases }) {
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
          onDashboardAliases={onDashboardAliases}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

function RelatedList({
  title,
  markets,
  empty,
  totalHint,
  venue,
  gameId,
  onSelectMarket,
  selectingKey,
  onDashboardAliases,
}) {
  const list = useMemo(() => dedupeRelatedMarkets(Array.isArray(markets) ? markets : []), [markets]);
  const families = useMemo(
    () => groupRelatedMarkets(list, { venue, gameId }),
    [list, venue, gameId],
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
                onDashboardAliases={onDashboardAliases}
              />
            ))}
          </div>
        ) : (
          <MarketUl
            markets={list}
            onSelectMarket={onSelectMarket}
            selectingKey={selectingKey}
            onDashboardAliases={onDashboardAliases}
          />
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

/** Same pulse bars as holder / market terminal / sheet previews — not a spinner label. */
function SkeletonRows({ count = 3 }) {
  return (
    <ul className="grid min-w-0 gap-1" aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <li
          key={index}
          className="flex min-w-0 items-center gap-2 rounded-md border border-border/50 bg-background/90 px-2 py-1.5"
          style={{ animationDelay: `${index * 70}ms` }}
        >
          <Skeleton className="size-8 shrink-0 rounded-md" style={{ animationDelay: `${index * 70}ms` }} />
          <div className="min-w-0 flex-1">
            <Skeleton className="h-3 w-[78%] max-w-[12rem]" style={{ animationDelay: `${index * 70}ms` }} />
            <Skeleton className="mt-1.5 h-2.5 w-[46%] max-w-[8rem]" style={{ animationDelay: `${index * 90}ms` }} />
          </div>
          <div className="grid shrink-0 gap-1">
            <Skeleton className="ml-auto h-2.5 w-10" style={{ animationDelay: `${index * 80}ms` }} />
            <Skeleton className="ml-auto h-2.5 w-8" style={{ animationDelay: `${index * 95}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function SeedRelatedCard({ venue, row, onRetrySeed, onSelectMarket, selectingKey, onDashboardAliases }) {
  const seed = row?.seed;
  const title = seedHeading(seed);
  const eventHint = String(seed?.eventTitle || seed?.seriesTicker || seed?.sportsMarketType || "").trim();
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
    <article className="min-w-0 rounded-lg border border-border/60 bg-muted/10 px-2.5 py-2.5">
      <header className="mb-2.5 min-w-0" title={identity || title}>
        <div className="line-clamp-2 text-[12px] font-semibold leading-snug text-foreground">
          {title}
        </div>
        {eventHint && eventHint !== title ? (
          <div className={cn(MUTED, "mt-0.5 truncate")}>{eventHint}</div>
        ) : null}
      </header>
      {showSkeleton ? (
        <div className="grid min-w-0 gap-2.5" role="status" aria-label="Loading related markets">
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
          {row.meta?.siblingsFailed ? (
            <p className={cn(MUTED, "mb-2")}>Sibling events failed; showing parent event markets.</p>
          ) : null}
          <div className="grid min-w-0 gap-2.5">
            <div className="grid min-w-0 gap-1">
              <RelatedList
                title="Same occurrence"
                markets={row.sameOccurrence}
                totalHint={row.meta?.sameOccurrenceTotal}
                venue={venue}
                gameId={row.meta?.gameId}
                onSelectMarket={onSelectMarket}
                selectingKey={selectingKey}
                onDashboardAliases={onDashboardAliases}
                empty={
                  venue === "kalshi"
                    ? "No sibling Kalshi markets for this event yet."
                    : "No sibling Polymarket markets for this event yet."
                }
              />
              {partial && venue === "polymarket" && row.meta?.parentOnly ? (
                <SkeletonRows count={2} />
              ) : null}
            </div>
            {waitingBroader && !(Array.isArray(row?.broader) && row.broader.length) ? (
              <section className="grid min-w-0 gap-1" role="status" aria-label="Loading broader markets">
                <h3 className={SECTION_LABEL}>Broader</h3>
                <SkeletonRows count={2} />
              </section>
            ) : (
              <RelatedList
                title="Broader"
                markets={row.broader}
                totalHint={row.meta?.broaderTotal}
                venue={venue}
                onSelectMarket={onSelectMarket}
                selectingKey={selectingKey}
                onDashboardAliases={onDashboardAliases}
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

function VenuePane({
  venue,
  rows,
  emptyMessage,
  onRetrySeed,
  onSelectMarket,
  selectingKey,
  onDashboardAliases,
}) {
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
          onDashboardAliases={onDashboardAliases}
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
  const resultsByKeyRef = useRef(resultsByKey);
  resultsByKeyRef.current = resultsByKey;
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
    const retained = retainRelatedResultsForSeeds(resultsByKeyRef.current, visible);
    setResultsByKey(retained);
    setError("");
    setLoading(true);

    const abort = new AbortController();
    streamRelatedMarketsFromCanvas(canvasNow, {
      signal: abort.signal,
      // Reuse similar sets for seeds already covered (click/place of a listed sibling).
      priorByKey: retained,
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
  const onDashboardAliases = useMemo(() => buildOnDashboardAliasSet(seeds), [seeds]);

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
              ? `Related for ${seedCount} market${seedCount === 1 ? "" : "s"} on this tab.`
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
              onDashboardAliases={onDashboardAliases}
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
              onDashboardAliases={onDashboardAliases}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
