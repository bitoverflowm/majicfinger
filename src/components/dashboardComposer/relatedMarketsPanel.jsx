"use client";

import { useEffect, useMemo, useState } from "react";
import { GitBranch, Loader2, RefreshCw } from "lucide-react";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { fetchRelatedMarketsFromCanvas } from "@/lib/relatedMarkets";

const SECTION_LABEL =
  "font-mono text-[10px] font-medium uppercase tracking-wide text-muted-foreground";
const MUTED = "text-[10px] leading-snug text-muted-foreground";

function MarketRow({ market }) {
  const label = String(market?.label || "").trim();
  const title = String(market?.title || market?.ticker || market?.slug || market?.id || "").trim();
  const sub =
    market?.venue === "kalshi"
      ? String(market?.ticker || "")
      : String(market?.slug || market?.id || "");
  return (
    <li className="min-w-0 rounded border border-border/60 bg-background/80 px-2 py-1.5">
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
    </li>
  );
}

function RelatedList({ title, markets, empty }) {
  const list = Array.isArray(markets) ? markets : [];
  return (
    <section className="grid min-w-0 gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className={SECTION_LABEL}>{title}</h3>
        <span className={MUTED}>{list.length}</span>
      </div>
      {list.length ? (
        <ul className="grid min-w-0 gap-1">
          {list.map((market) => (
            <MarketRow
              key={`${market.venue}:${market.id || market.ticker || market.slug}`}
              market={market}
            />
          ))}
        </ul>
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

function SeedRelatedCard({ venue, row }) {
  const seed = row?.seed;
  const title = seedHeading(seed);
  const identity =
    venue === "kalshi"
      ? String(seed?.kalshiTicker || seed?.eventTicker || "")
      : String(seed?.slug || seed?.conditionId || seed?.polymarketId || "");

  return (
    <article className="min-w-0 rounded-md border border-border/70 bg-muted/10 px-2 py-2">
      <header className="mb-2 min-w-0">
        <div className="truncate text-[11px] font-semibold leading-tight text-foreground" title={title}>
          {title}
        </div>
        {identity ? (
          <div className={cn(MUTED, "mt-0.5 truncate font-mono")} title={identity}>
            {identity}
          </div>
        ) : null}
      </header>
      {row.error ? <p className="mb-2 text-[10px] text-amber-700 dark:text-amber-400">{row.error}</p> : null}
      {row.meta?.unresolvedParent ? (
        <p className={cn(MUTED, "mb-2")}>
          Could not resolve a parent Polymarket event from this market’s slug or id.
        </p>
      ) : null}
      <div className="grid min-w-0 gap-2.5">
        <RelatedList
          title="Same occurrence"
          markets={row.sameOccurrence}
          empty={
            venue === "kalshi"
              ? "No sibling Kalshi markets for this event yet."
              : "No sibling Polymarket markets for this event yet."
          }
        />
        <RelatedList
          title="Broader"
          markets={row.broader}
          empty={
            venue === "kalshi"
              ? "No other open events in this series."
              : "No other open events in this series."
          }
        />
      </div>
    </article>
  );
}

function VenuePane({ venue, rows, loading, emptyMessage }) {
  const list = Array.isArray(rows) ? rows : [];
  if (loading && !list.length) {
    return (
      <div className="flex items-center gap-2 py-6 text-[11px] text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Loading related markets…
      </div>
    );
  }
  if (!list.length) {
    return <p className={cn(MUTED, "py-4")}>{emptyMessage}</p>;
  }
  return (
    <div className="grid min-w-0 gap-3">
      {list.map((row) => (
        <SeedRelatedCard key={row.key || row.seed?.blockId || seedHeading(row.seed)} venue={venue} row={row} />
      ))}
    </div>
  );
}

/**
 * Canvas chrome Related markets — Kalshi / Polymarket tabs.
 * One sameOccurrence + broader block per distinct market visible on the current tab.
 * @param {{ className?: string, embedded?: boolean }} props
 */
export function RelatedMarketsPanel({ className, embedded = false }) {
  const canvas = useWorkspaceCanvas();
  const [venueTab, setVenueTab] = useState("kalshi");
  const [loading, setLoading] = useState(false);
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const selectionKey = useMemo(() => {
    const blocks = Array.isArray(canvas?.blocks) ? canvas.blocks : [];
    const ids = blocks
      .map((block) => {
        const pull = block?.pull || {};
        return [
          block?.id,
          pull.ticker,
          pull.conditionId,
          pull.eventTicker,
          pull.slug,
          block?.enrichment?.operation,
        ].join(":");
      })
      .join("|");
    return `${canvas?.selectedId || ""}::${ids}`;
  }, [canvas?.blocks, canvas?.selectedId]);

  useEffect(() => {
    if (!canvas) {
      setPayload(null);
      setError("Open a dashboard with market sheets to load related markets.");
      return undefined;
    }
    const abort = new AbortController();
    setLoading(true);
    setError("");
    fetchRelatedMarketsFromCanvas(canvas, { signal: abort.signal })
      .then((result) => {
        if (abort.signal.aborted) return;
        setPayload(result);
        const selected = (canvas.blocks || []).find((b) => b?.id === canvas.selectedId);
        const family = String(selected?.pull?.venue || selected?.integrationId || "").toLowerCase();
        const polyCount = result.byVenue?.polymarket?.length || 0;
        const kalshiCount = result.byVenue?.kalshi?.length || 0;
        if (family.includes("poly") && polyCount) setVenueTab("polymarket");
        else if (family.includes("kalshi") && kalshiCount) setVenueTab("kalshi");
        else if (!kalshiCount && polyCount) setVenueTab("polymarket");
        else if (kalshiCount) setVenueTab("kalshi");
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [canvas, selectionKey, reloadNonce]);

  const kalshiRows = payload?.byVenue?.kalshi || [];
  const polyRows = payload?.byVenue?.polymarket || [];
  const seedCount = payload?.seeds?.length || 0;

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
            <p className={MUTED}>Per visible market on this tab — venue APIs only.</p>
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
              loading={loading}
              emptyMessage="No Kalshi markets on this tab."
            />
          </TabsContent>
          <TabsContent value="polymarket" className="m-0">
            <VenuePane
              venue="polymarket"
              rows={polyRows}
              loading={loading}
              emptyMessage="No Polymarket markets on this tab."
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
