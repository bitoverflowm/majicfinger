"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, RefreshCw, Search, X } from "lucide-react";

import { KalshiLiveEmbeddingSearch } from "@/components/connectData/KalshiLiveEmbeddingSearch";
import { PolymarketLiveSearch } from "@/components/connectData/polymarketLive/PolymarketLiveSearch";
import { KALSHI_LIVE_MARKET_JOINS } from "@/components/dashboardComposer/integrationBuildCatalog";
import {
  LiveJoinList,
  MatchPills,
  normalizeCrossVenueMatch,
} from "@/components/dashboardComposer/kalshiVsPolymarketEnrich";
import { polymarketLiveMarketJoins, polymarketPickFromSuggestion } from "@/components/dashboardComposer/polymarketLiveBuild";
import { CodeComparison } from "@/components/magicui/code-comparison";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMyStateV2 } from "@/context/stateContextV2";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import { startKalshiPolymarketCompareDashboard } from "@/lib/kalshiPolymarketCompareDashboard";
import { CATEGORIES, EXPLORE_FEEDS, normalizeExploreFeed } from "@/lib/markets/exploreCategories";
import { formatPolymarketVolume } from "@/lib/polymarketLive/polymarketPublicSearch";
import {
  polymarketRealtimeMarketFromSuggestion,
  polymarketRealtimeMarketKey,
} from "@/lib/polymarketLive/polymarketRealtimeCompose";
import {
  compareResolutionRulesViaApi,
  fetchKalshiMarketRules,
  fetchPolymarketMarketRules,
} from "@/lib/predictionMarkets/compareResolutionRules";
import { findPolymarketLiveMatchesForKalshi } from "@/lib/predictionMarkets/matchKalshiToPolymarketLive";
import { findKalshiLiveMatchesForPolymarket } from "@/lib/predictionMarkets/matchPolymarketToKalshiLive";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "explore", label: "Explore" },
  { id: "match", label: "Match" },
  { id: "rules", label: "Rules" },
  { id: "pull", label: "Pull" },
  { id: "place", label: "Place" },
];

const DISCLAIMER = "Our engine can make mistakes — always check resolution rules before trading.";
const KALSHI_GREEN = "#28CC95";
const POLYMARKET_BLUE = "#2E5CFF";

const DEFAULT_POLY_JOINS = ["getTradesByMarket", "getOrderbooks", "getTokenPriceHistory"];
const DEFAULT_KALSHI_JOINS = ["trades", "orderbook", "candlesticks"];

function formatCents(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}¢`;
}

function formatKalshiVol(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function polyOutcomes(market) {
  const fromPairs = Array.isArray(market?.outcomePairs)
    ? market.outcomePairs
        .map((row) => ({
          tokenId: String(row?.tokenId || "").trim(),
          outcome: String(row?.outcome || "").trim() || "Outcome",
          lastPrice: row?.lastPrice != null && Number.isFinite(Number(row.lastPrice)) ? Number(row.lastPrice) : null,
        }))
        .filter((row) => row.tokenId)
    : [];
  if (fromPairs.length) return fromPairs;

  const rawOutcomes = Array.isArray(market?.outcomes) ? market.outcomes : [];
  const objectOutcomes = rawOutcomes
    .map((row) => {
      if (!row || typeof row !== "object") return null;
      const tokenId = String(row.tokenId || "").trim();
      if (!tokenId) return null;
      return {
        tokenId,
        outcome: String(row.outcome || "").trim() || "Outcome",
        lastPrice: row.lastPrice != null && Number.isFinite(Number(row.lastPrice)) ? Number(row.lastPrice) : null,
      };
    })
    .filter(Boolean);
  if (objectOutcomes.length) return objectOutcomes;

  const tokens = Array.isArray(market?.tokenIds)
    ? market.tokenIds.map(String)
    : Array.isArray(market?.clobTokenIds)
      ? market.clobTokenIds.map(String)
      : [];
  const labels = rawOutcomes.map((row) => String(row || "").trim()).filter(Boolean);
  return tokens.map((tokenId, index) => ({
    tokenId,
    outcome: labels[index] || (index === 0 ? "Yes" : index === 1 ? "No" : `Outcome ${index + 1}`),
    lastPrice: null,
  }));
}

function asPolyDemoMarket(market) {
  if (!market) return null;
  const outcomes = polyOutcomes(market);
  const id = String(market.id || market.conditionId || market.condition_id || market.slug || "").trim();
  const title = String(market.title || market.question || market.slug || id).trim();
  if (!id || !title || !outcomes.length) return null;
  return {
    id,
    slug: String(market.slug || "") || undefined,
    conditionId: String(market.conditionId || market.condition_id || id),
    title,
    volume24h:
      market.volume24h != null && Number.isFinite(Number(market.volume24h))
        ? Number(market.volume24h)
        : market.volume != null && Number.isFinite(Number(market.volume))
          ? Number(market.volume)
          : null,
    imageUrl: String(market.imageUrl || market.image || "") || undefined,
    outcomes,
    outcomePairs: outcomes,
    tokenIds: outcomes.map((row) => row.tokenId),
    description: String(market.description || market.rules || "").trim() || undefined,
    eventTitle: String(market.eventTitle || "").trim() || undefined,
    tags: Array.isArray(market.tags) ? market.tags.map(String) : undefined,
    category: String(market.category || "").trim() || undefined,
    endDate: market.endDate || market.closeTime || undefined,
  };
}

function chipClass(on) {
  return cn(
    "inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors",
    on
      ? "border-foreground/20 bg-foreground text-background"
      : "border-border/70 bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground",
  );
}

function StepRail({ step, onJump }) {
  const index = STEPS.findIndex((row) => row.id === step);
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Compare steps">
      {STEPS.map((row, i) => {
        const done = i < index;
        const current = row.id === step;
        return (
          <li key={row.id} className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={i > index}
              onClick={() => onJump?.(row.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                current
                  ? "bg-foreground text-background"
                  : done
                    ? "bg-muted text-foreground hover:bg-muted/80"
                    : "text-muted-foreground",
                i > index && "cursor-default opacity-50",
              )}
            >
              <span
                className={cn(
                  "inline-flex size-4 items-center justify-center rounded-full text-[10px]",
                  current ? "bg-background/20" : done ? "bg-foreground/10" : "bg-muted",
                )}
              >
                {done ? <Check className="size-2.5" /> : i + 1}
              </span>
              {row.label}
            </button>
            {i < STEPS.length - 1 ? <span className="text-muted-foreground/50">/</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function DualExplorePane({
  feed,
  category,
  onFeed,
  onCategory,
  polyMarkets,
  kalshiMarkets,
  polyLoading,
  kalshiLoading,
  onRefresh,
  onSelectPoly,
  onSelectKalshi,
  selectedKey,
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Feed</p>
        {EXPLORE_FEEDS.map((row) => (
          <button
            key={row.id}
            type="button"
            className={chipClass(feed === row.id)}
            onClick={() => onFeed(row.id)}
          >
            {row.label}
          </button>
        ))}
        <button
          type="button"
          aria-label="Refresh markets"
          onClick={onRefresh}
          className="ml-auto inline-flex size-7 items-center justify-center rounded-md border border-border/70 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
        >
          <RefreshCw className={cn("size-3.5", (polyLoading || kalshiLoading) && "animate-spin")} />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tags</p>
        <button type="button" className={chipClass(!category)} onClick={() => onCategory("")}>
          All
        </button>
        {CATEGORIES.map((row) => (
          <button
            key={row.id}
            type="button"
            className={chipClass(category === row.id)}
            onClick={() => onCategory(row.id)}
          >
            {row.label}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
        <VenueColumn
          venue="polymarket"
          title="Polymarket"
          color={POLYMARKET_BLUE}
          loading={polyLoading}
          empty={!polyMarkets.length}
          search={
            <PolymarketLiveSearch
              entities={["market", "event"]}
              searchProfiles={false}
              searchTags={false}
              dismissAfterSelect
              onSelect={(suggestion) => {
                if (suggestion?.entity === "profile" || suggestion?.entity === "tag") return;
                const market = polymarketRealtimeMarketFromSuggestion(suggestion);
                if (market) {
                  onSelectPoly(market);
                  return;
                }
                const pick = polymarketPickFromSuggestion(suggestion);
                if (pick) onSelectPoly(pick);
              }}
            />
          }
        >
          {polyMarkets.map((market) => {
            const key = polymarketRealtimeMarketKey(market) || market.conditionId || market.id;
            const on = key && key === selectedKey;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPoly(market)}
                className={cn(
                  "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                  on
                    ? "border-[#2E5CFF]/50 bg-[#2E5CFF]/10"
                    : "border-border/70 bg-background hover:bg-muted/40",
                )}
              >
                <p className="line-clamp-2 text-[13px] font-medium text-foreground">{market.title}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {formatPolymarketVolume(market.volume24h)} · {market.outcomes?.length || 0} outcomes
                </p>
              </button>
            );
          })}
        </VenueColumn>

        <VenueColumn
          venue="kalshi"
          title="Kalshi"
          color={KALSHI_GREEN}
          loading={kalshiLoading}
          empty={!kalshiMarkets.length}
          search={
            <KalshiLiveEmbeddingSearch
              onSelect={async (suggestion) => {
                const nested = Array.isArray(suggestion?.markets) ? suggestion.markets : [];
                const firstMarket = nested.find((row) => String(row?.ticker || row?.market_ticker || "").trim());
                const ticker = String(
                  firstMarket?.ticker || firstMarket?.market_ticker || suggestion?.eventTicker || "",
                ).trim();
                if (!ticker) return;
                try {
                  const market = await fetchKalshiLiveMarket({ marketTicker: ticker });
                  onSelectKalshi({
                    ticker,
                    title: market.title || market.yes_sub_title || suggestion?.title || ticker,
                    eventTitle: market.event_title || suggestion?.title,
                    seriesTicker: market.series_ticker || suggestion?.ticker,
                    tags: market.tags,
                    status: market.status,
                    closeTime: market.close_time,
                    rules_primary: market.rules_primary,
                    lastPriceDollars: market.last_price_dollars ?? market.yes_bid_dollars,
                    volume24h: market.volume_24h,
                  });
                } catch {
                  onSelectKalshi({
                    ticker,
                    title: String(firstMarket?.yes_sub_title || firstMarket?.title || suggestion?.title || ticker),
                    seriesTicker: suggestion?.ticker,
                    eventTitle: suggestion?.title,
                  });
                }
              }}
            />
          }
        >
          {kalshiMarkets.map((market) => {
            const on = market.ticker && market.ticker === selectedKey;
            return (
              <button
                key={market.ticker}
                type="button"
                onClick={() => onSelectKalshi(market)}
                className={cn(
                  "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                  on
                    ? "border-[#28CC95]/50 bg-[#28CC95]/10"
                    : "border-border/70 bg-background hover:bg-muted/40",
                )}
              >
                <p className="line-clamp-2 text-[13px] font-medium text-foreground">{market.title}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">{market.ticker}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {formatCents(market.lastPriceDollars)} · {formatKalshiVol(market.volume24h)}
                </p>
              </button>
            );
          })}
        </VenueColumn>
      </div>
    </div>
  );
}

function VenueColumn({ title, color, loading, empty, search, children }) {
  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-muted/10">
      <header className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <p className="text-[12px] font-semibold" style={{ color }}>
          {title}
        </p>
        {loading ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : null}
      </header>
      <div className="border-b border-border/70 px-3 py-2">{search}</div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {loading && empty ? (
          <p className="text-[12px] text-muted-foreground">Loading markets…</p>
        ) : empty ? (
          <p className="text-[12px] text-muted-foreground">No markets for this feed yet. Try search above.</p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function MatchStep({
  sourceVenue,
  seed,
  polyOutcome,
  onPolyOutcome,
  selectedMatch,
  onSelectMatch,
  candidates,
  status,
  error,
  emptyMessage,
}) {
  const outcomes = sourceVenue === "polymarket" ? polyOutcomes(seed) : [];
  const needsOutcome = sourceVenue === "polymarket" && outcomes.length > 1;

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
      <section className="min-h-0 overflow-y-auto rounded-xl border border-border/70 p-4">
        <p
          className="text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: sourceVenue === "kalshi" ? KALSHI_GREEN : POLYMARKET_BLUE }}
        >
          {sourceVenue === "kalshi" ? "Kalshi selection" : "Polymarket selection"}
        </p>
        <h3 className="mt-1 text-base font-semibold text-foreground">
          {seed?.title || seed?.question || seed?.ticker || "Selected market"}
        </h3>
        {seed?.ticker ? (
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">{seed.ticker}</p>
        ) : seed?.slug || seed?.conditionId ? (
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            {seed.slug || seed.conditionId}
          </p>
        ) : null}
        <p className="mt-3 text-[12px] leading-relaxed text-amber-700 dark:text-amber-300">{DISCLAIMER}</p>

        {needsOutcome ? (
          <div className="mt-4 space-y-2">
            <p className="text-[12px] font-semibold text-foreground">Pick a specific outcome</p>
            <p className="text-[11px] text-muted-foreground">
              Maps cleaner to Kalshi’s usual single-outcome markets — avoid dual YES/NO framing.
            </p>
            <div className="space-y-1.5">
              {outcomes.map((row) => {
                const on = polyOutcome?.tokenId === row.tokenId;
                return (
                  <button
                    key={row.tokenId}
                    type="button"
                    onClick={() => onPolyOutcome(row)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors",
                      on
                        ? "border-[#2E5CFF]/50 bg-[#2E5CFF]/10"
                        : "border-border/70 bg-background hover:bg-muted/40",
                    )}
                  >
                    <span className="text-[13px] font-medium text-foreground">{row.outcome}</span>
                    <span className="text-[11px] text-muted-foreground">{formatCents(row.lastPrice)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {sourceVenue === "polymarket" && needsOutcome && !polyOutcome ? (
          <p className="mt-4 text-[12px] text-muted-foreground">Select an outcome to load Kalshi matches.</p>
        ) : null}
      </section>

      <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70">
        <div className="border-b border-border/70 px-3 py-2">
          <p className="text-[12px] font-semibold text-foreground">
            {sourceVenue === "kalshi" ? "Polymarket matches" : "Kalshi matches"}
          </p>
          <p className="text-[11px] text-muted-foreground">% match · resolution disclaimer applies</p>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {status === "loading" ? (
            <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              Finding matches…
            </div>
          ) : null}
          {error ? <p className="text-[11px] text-rose-600 dark:text-rose-300">{error}</p> : null}
          {status === "ready" && !candidates.length ? (
            <p className="text-[12px] text-muted-foreground">{emptyMessage || "No automatic matches."}</p>
          ) : null}
          {candidates.map((candidate) => {
            if (sourceVenue === "kalshi") {
              const market = candidate.market;
              const key = polymarketRealtimeMarketKey(market) || String(market?.conditionId || market?.slug || "");
              const on =
                selectedMatch?.venue === "polymarket" &&
                (selectedMatch.key === key || selectedMatch.conditionId === market?.conditionId);
              return (
                <label
                  key={key || candidate.score}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-lg border p-2 transition-colors",
                    on ? "border-[#2E5CFF]/50 bg-[#2E5CFF]/10" : "border-border/60 bg-background hover:bg-muted/30",
                  )}
                >
                  <input
                    type="radio"
                    name="fast-track-match"
                    className="mt-0.5 size-3.5 accent-[#2E5CFF]"
                    checked={on}
                    onChange={() => onSelectMatch?.(normalizeCrossVenueMatch("polymarket", { market }))}
                  />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-foreground">
                        {String(market.title || market.slug || "Market")}
                      </span>
                      <MatchPills score={candidate.score} tier={candidate.tier} />
                    </span>
                    {candidate.tier === "related" ? (
                      <span className="block text-[11px] text-amber-700 dark:text-amber-300">
                        Related only — compare resolution rules before placing.
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            }
            const market = candidate.market;
            const ticker = String(market.marketTicker || market.ticker || "").trim();
            const on = selectedMatch?.venue === "kalshi" && selectedMatch.ticker === ticker;
            return (
              <label
                key={ticker}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-lg border p-2 transition-colors",
                  on ? "border-[#28CC95]/50 bg-[#28CC95]/10" : "border-border/60 bg-background hover:bg-muted/30",
                )}
              >
                <input
                  type="radio"
                  name="fast-track-match"
                  className="mt-0.5 size-3.5 accent-[#28CC95]"
                  checked={on}
                  onChange={() => onSelectMatch?.(normalizeCrossVenueMatch("kalshi", market))}
                />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-foreground">{String(market.title || ticker)}</span>
                    <MatchPills score={candidate.score} tier={candidate.tier} />
                  </span>
                  <span className="block font-mono text-[10px] text-muted-foreground">{ticker}</span>
                </span>
              </label>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

function RulesStep({ loading, error, rulesPair, compareResult }) {
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      {loading ? (
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          Comparing resolution rules…
        </div>
      ) : null}
      {error ? <p className="text-[12px] text-rose-600 dark:text-rose-300">{error}</p> : null}
      {rulesPair ? (
        <CodeComparison
          beforeCode={rulesPair.kalshi?.rules || "No Kalshi rules text on this record."}
          afterCode={rulesPair.polymarket?.rules || "No Polymarket description / rules text on this record."}
          beforeLabel="Kalshi"
          afterLabel="Polymarket"
          filename="resolution-rules.txt"
        />
      ) : null}
      {compareResult ? (
        <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-3">
          <p className="text-[12px] font-semibold text-foreground">
            {compareResult.source === "gpt" ? "Language model highlights" : "Quick text skim"}
          </p>
          {compareResult.similarities?.length ? (
            <div>
              <p className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                Similarities
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] text-foreground">
                {compareResult.similarities.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {compareResult.differences?.length ? (
            <div>
              <p className="text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                Differences
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] text-foreground">
                {compareResult.differences.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {compareResult.note ? <p className="text-[12px] text-muted-foreground">{compareResult.note}</p> : null}
        </div>
      ) : null}
      <p className="text-[12px] leading-relaxed text-amber-700 dark:text-amber-300">{DISCLAIMER}</p>
    </div>
  );
}

function PullStep({ sourceVenue, joinIds, onToggle, onSelectAll }) {
  const targetVenue = sourceVenue === "kalshi" ? "polymarket" : "kalshi";
  const choices = targetVenue === "polymarket" ? polymarketLiveMarketJoins() : KALSHI_LIVE_MARKET_JOINS;
  const selected = joinIds instanceof Set ? joinIds : new Set();
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <div>
        <p className="text-[13px] font-semibold text-foreground">What to pull side-by-side</p>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Same composition options as enrich — trades, order books, candles / price history, and more.
          Surfaces land at ½ width with realtime on.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onSelectAll}
          className="inline-flex rounded-full border border-border/70 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/50"
        >
          {selected.size === choices.length ? "Deselect all" : "Select all"}
        </button>
      </div>
      <LiveJoinList
        choices={choices}
        selected={selected}
        onToggle={onToggle}
        windows={{}}
        withWindows={false}
      />
    </div>
  );
}

function PlaceStep({ pairSummary, joinCount, placing }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          Place on dashboard
        </p>
        <h3 className="text-balance text-xl font-semibold tracking-tight text-foreground">
          {pairSummary || "Live Kalshi vs Polymarket board"}
        </h3>
        <p className="mx-auto max-w-lg text-pretty text-[13px] leading-relaxed text-muted-foreground">
          Opens the compare workspace with both market cards, side-by-side tables/charts for your{" "}
          {joinCount} selected pull{joinCount === 1 ? "" : "s"}, merge overlay for trades, and
          Spectrum depth/order book where available. Polymarket websocket + Kalshi poll stay on.
        </p>
      </div>
      {placing ? (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Placing…
        </div>
      ) : null}
    </div>
  );
}

/**
 * Opinionated Kalshi vs Polymarket fast-track modal (same Dialog chrome as Integration).
 */
export function KalshiVsPolymarketFastTrackDialog({ open, onOpenChange }) {
  const ctx = useMyStateV2();
  const [step, setStep] = useState("explore");
  const [feed, setFeed] = useState("volume");
  const [category, setCategory] = useState("");
  const [polyMarkets, setPolyMarkets] = useState([]);
  const [kalshiMarkets, setKalshiMarkets] = useState([]);
  const [polyLoading, setPolyLoading] = useState(false);
  const [kalshiLoading, setKalshiLoading] = useState(false);
  const [sourceVenue, setSourceVenue] = useState(null);
  const [seed, setSeed] = useState(null);
  const [polyOutcome, setPolyOutcome] = useState(null);
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [matchStatus, setMatchStatus] = useState("idle");
  const [matchError, setMatchError] = useState("");
  const [emptyMessage, setEmptyMessage] = useState("");
  const [rulesPair, setRulesPair] = useState(null);
  const [compareResult, setCompareResult] = useState(null);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [rulesError, setRulesError] = useState("");
  const [joinIds, setJoinIds] = useState(() => new Set(DEFAULT_POLY_JOINS));
  const [placing, setPlacing] = useState(false);
  const matchSeq = useRef(0);
  const rulesSeq = useRef(0);

  const reset = useCallback(() => {
    setStep("explore");
    setFeed("volume");
    setCategory("");
    setSourceVenue(null);
    setSeed(null);
    setPolyOutcome(null);
    setSelectedMatch(null);
    setCandidates([]);
    setMatchStatus("idle");
    setMatchError("");
    setEmptyMessage("");
    setRulesPair(null);
    setCompareResult(null);
    setRulesLoading(false);
    setRulesError("");
    setJoinIds(new Set(DEFAULT_POLY_JOINS));
    setPlacing(false);
  }, []);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const loadFeatured = useCallback(async (signal) => {
    setPolyLoading(true);
    setKalshiLoading(true);
    const feedId = normalizeExploreFeed(feed);
    const cat = String(category || "").trim();
    try {
      const polyParams = new URLSearchParams({ limit: "12" });
      if (feedId && feedId !== "tradable") polyParams.set("feed", feedId);
      if (cat) polyParams.set("category", cat);
      const kalshiParams = new URLSearchParams({
        limit: "12",
        source: "discovery",
        v: "3",
      });
      if (feedId && feedId !== "tradable") kalshiParams.set("feed", feedId);
      if (cat) kalshiParams.set("category", cat);

      const [polyRes, kalshiRes] = await Promise.all([
        fetch(`/api/integrations/polymarket-live/markets/featured?${polyParams}`, {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal,
        }),
        fetch(`/api/integrations/kalshi-live/markets/featured?${kalshiParams}`, {
          credentials: "same-origin",
          headers: { Accept: "application/json" },
          signal,
        }),
      ]);
      const polyBody = await polyRes.json().catch(() => ({}));
      const kalshiBody = await kalshiRes.json().catch(() => ({}));
      const poly = (Array.isArray(polyBody?.markets) ? polyBody.markets : [])
        .map((row) => asPolyDemoMarket(row))
        .filter(Boolean);
      const kalshi = (Array.isArray(kalshiBody?.markets) ? kalshiBody.markets : [])
        .map((row) => {
          const ticker = String(row.ticker || "").trim().toUpperCase();
          const title = String(row.title || row.subtitle || ticker).trim();
          if (!ticker || !title) return null;
          return {
            ticker,
            title,
            lastPriceDollars: Number.isFinite(Number(row.lastPriceDollars))
              ? Number(row.lastPriceDollars)
              : null,
            volume24h: Number.isFinite(Number(row.volume24h)) ? Number(row.volume24h) : null,
            imageUrl: String(row.imageUrl || "") || undefined,
            eventTitle: String(row.eventTitle || "").trim() || undefined,
            seriesTicker: String(row.seriesTicker || "").trim() || undefined,
            tags: Array.isArray(row.tags)
              ? row.tags.map((tag) => String(tag || "").trim()).filter(Boolean)
              : undefined,
            status: String(row.status || "").trim() || undefined,
            closeTime: String(row.closeTime || "").trim() || undefined,
            rules_primary: String(row.rules_primary || row.rules || "").trim() || undefined,
          };
        })
        .filter(Boolean);
      if (!signal?.aborted) {
        setPolyMarkets(poly.slice(0, 12));
        setKalshiMarkets(kalshi.slice(0, 12));
      }
    } catch {
      if (!signal?.aborted) {
        setPolyMarkets([]);
        setKalshiMarkets([]);
      }
    } finally {
      if (!signal?.aborted) {
        setPolyLoading(false);
        setKalshiLoading(false);
      }
    }
  }, [category, feed]);

  useEffect(() => {
    if (!open || step !== "explore") return undefined;
    const ac = new AbortController();
    void loadFeatured(ac.signal);
    return () => ac.abort();
  }, [open, step, loadFeatured]);

  const runMatch = useCallback(
    async (venue, market, outcome) => {
      const seq = ++matchSeq.current;
      setMatchStatus("loading");
      setMatchError("");
      setEmptyMessage("");
      setCandidates([]);
      setSelectedMatch(null);
      try {
        if (venue === "kalshi") {
          const result = await findPolymarketLiveMatchesForKalshi({
            title: market.title || market.yes_sub_title,
            eventTitle: market.eventTitle || market.event_title,
            tags: market.tags,
            ticker: market.ticker,
            seriesTicker: market.seriesTicker || market.series_ticker,
          });
          if (seq !== matchSeq.current) return;
          setCandidates(result.candidates || []);
          setEmptyMessage(result.emptyMessage || "");
          if (result.preselected) {
            const normalized = normalizeCrossVenueMatch("polymarket", { market: result.preselected.market });
            if (normalized) setSelectedMatch(normalized);
          }
        } else {
          const outcomeLabel = outcome?.outcome || "";
          const result = await findKalshiLiveMatchesForPolymarket({
            title: outcomeLabel
              ? `${market.title || market.question} — ${outcomeLabel}`
              : market.title || market.question,
            eventTitle: market.eventTitle,
            outcomes: outcomeLabel ? [outcomeLabel] : market.outcomes,
            tags: market.tags,
            endDate: market.endDate || market.closeTime,
            category: market.category,
          });
          if (seq !== matchSeq.current) return;
          setCandidates(result.candidates || []);
          setEmptyMessage(result.emptyMessage || "");
          if (result.preselected) {
            const normalized = normalizeCrossVenueMatch("kalshi", result.preselected.market);
            if (normalized) setSelectedMatch(normalized);
          }
        }
        setMatchStatus("ready");
      } catch (err) {
        if (seq !== matchSeq.current) return;
        const message = err instanceof Error ? err.message : "Match search failed";
        setMatchError(
          /too many requests|429/i.test(message)
            ? "Search is rate-limited — wait a moment and try again."
            : message,
        );
        setMatchStatus("error");
      }
    },
    [],
  );

  const selectPoly = useCallback(
    (raw) => {
      const market = asPolyDemoMarket(raw) || raw;
      const outcomes = polyOutcomes(market);
      setSourceVenue("polymarket");
      setSeed(market);
      setPolyOutcome(outcomes.length === 1 ? outcomes[0] : null);
      setSelectedMatch(null);
      setJoinIds(new Set(DEFAULT_KALSHI_JOINS));
      setStep("match");
      if (outcomes.length <= 1) {
        void runMatch("polymarket", market, outcomes[0] || null);
      } else {
        setMatchStatus("idle");
        setCandidates([]);
      }
    },
    [runMatch],
  );

  const selectKalshi = useCallback(
    (market) => {
      setSourceVenue("kalshi");
      setSeed(market);
      setPolyOutcome(null);
      setSelectedMatch(null);
      setJoinIds(new Set(DEFAULT_POLY_JOINS));
      setStep("match");
      void runMatch("kalshi", market, null);
    },
    [runMatch],
  );

  useEffect(() => {
    if (step !== "match" || sourceVenue !== "polymarket" || !seed || !polyOutcome) return;
    void runMatch("polymarket", seed, polyOutcome);
  }, [polyOutcome, runMatch, seed, sourceVenue, step]);

  const loadRules = useCallback(async () => {
    if (!seed || !selectedMatch || !sourceVenue) return;
    const seq = ++rulesSeq.current;
    setRulesLoading(true);
    setRulesError("");
    setCompareResult(null);
    setRulesPair(null);
    const ac = new AbortController();
    try {
      let kalshiSide;
      let polySide;
      if (sourceVenue === "kalshi") {
        kalshiSide = {
          title: seed.title || seed.ticker,
          rules: seed.rules_primary || seed.rules || "",
          ticker: seed.ticker,
        };
        if (!kalshiSide.rules && seed.ticker) {
          const fetched = await fetchKalshiMarketRules(seed.ticker, ac.signal);
          kalshiSide = { ...kalshiSide, ...fetched };
        }
        polySide = await fetchPolymarketMarketRules(
          {
            conditionId: selectedMatch.conditionId,
            slug: selectedMatch.slug,
            entityId: selectedMatch.pick?.entityId,
          },
          ac.signal,
        );
      } else {
        polySide = {
          title: seed.title || seed.question,
          rules: seed.description || seed.rules || "",
          conditionId: seed.conditionId,
          slug: seed.slug,
        };
        if (!polySide.rules) {
          polySide = {
            ...polySide,
            ...(await fetchPolymarketMarketRules(
              {
                conditionId: seed.conditionId,
                slug: seed.slug,
                entityId: seed.entityId || seed.id,
              },
              ac.signal,
            )),
          };
        }
        kalshiSide = await fetchKalshiMarketRules(selectedMatch.ticker, ac.signal);
      }
      if (seq !== rulesSeq.current) return;
      setRulesPair({ kalshi: kalshiSide, polymarket: polySide });
      const compared = await compareResolutionRulesViaApi(
        { kalshi: kalshiSide, polymarket: polySide },
        ac.signal,
      );
      if (seq !== rulesSeq.current) return;
      setCompareResult(compared);
    } catch (err) {
      if (seq !== rulesSeq.current) return;
      setRulesError(err instanceof Error ? err.message : "Could not compare rules");
    } finally {
      if (seq === rulesSeq.current) setRulesLoading(false);
    }
  }, [seed, selectedMatch, sourceVenue]);

  useEffect(() => {
    if (step === "rules") void loadRules();
  }, [step, loadRules]);

  const selectedExploreKey =
    sourceVenue === "kalshi"
      ? seed?.ticker
      : sourceVenue === "polymarket"
        ? polymarketRealtimeMarketKey(seed) || seed?.conditionId || seed?.id
        : "";

  const pairSummary = useMemo(() => {
    if (!seed || !selectedMatch) return "";
    const left =
      sourceVenue === "kalshi"
        ? seed.title || seed.ticker
        : polyOutcome?.outcome
          ? `${seed.title} · ${polyOutcome.outcome}`
          : seed.title;
    const right = selectedMatch.label || selectedMatch.title || selectedMatch.ticker;
    return `${left} vs ${right}`;
  }, [polyOutcome, seed, selectedMatch, sourceVenue]);

  const canContinue = useMemo(() => {
    if (step === "explore") return Boolean(seed && sourceVenue);
    if (step === "match") {
      if (sourceVenue === "polymarket" && polyOutcomes(seed).length > 1 && !polyOutcome) return false;
      return Boolean(selectedMatch);
    }
    if (step === "rules") return Boolean(selectedMatch);
    if (step === "pull") return joinIds.size > 0;
    if (step === "place") return Boolean(selectedMatch && seed);
    return false;
  }, [joinIds, polyOutcome, seed, selectedMatch, sourceVenue, step]);

  const goNext = () => {
    const index = STEPS.findIndex((row) => row.id === step);
    if (index < 0 || index >= STEPS.length - 1) return;
    setStep(STEPS[index + 1].id);
  };

  const goBack = () => {
    const index = STEPS.findIndex((row) => row.id === step);
    if (index <= 0) return;
    setStep(STEPS[index - 1].id);
  };

  const buildDashboardPair = useCallback(() => {
    if (!seed || !selectedMatch || !sourceVenue) return null;
    if (sourceVenue === "kalshi") {
      const polyMarket = asPolyDemoMarket(selectedMatch.pick || selectedMatch) || asPolyDemoMarket({
        ...selectedMatch,
        title: selectedMatch.title,
        conditionId: selectedMatch.conditionId,
        slug: selectedMatch.slug,
        tokenIds: selectedMatch.pick?.tokenIds,
        outcomes: selectedMatch.pick?.outcomes,
      });
      if (!polyMarket || !seed.ticker) return null;
      return {
        kalshiTicker: String(seed.ticker).toUpperCase(),
        kalshiTitle: String(seed.title || seed.ticker),
        polyMarket,
        polyTitle: String(polyMarket.title),
        childSide: "yes",
        matchFromKalshi: true,
      };
    }
    const polyMarket = asPolyDemoMarket(seed);
    const ticker = String(selectedMatch.ticker || "").toUpperCase();
    if (!polyMarket || !ticker) return null;
    const outcomes = polyOutcomes(polyMarket);
    const outcomeIndex = Math.max(
      0,
      outcomes.findIndex((row) => row.tokenId === polyOutcome?.tokenId),
    );
    return {
      kalshiTicker: ticker,
      kalshiTitle: String(selectedMatch.title || selectedMatch.label || ticker),
      polyMarket,
      polyTitle: String(
        polyOutcome?.outcome ? `${polyMarket.title} · ${polyOutcome.outcome}` : polyMarket.title,
      ),
      childSide: outcomeIndex === 1 ? "no" : "yes",
      matchFromKalshi: false,
    };
  }, [polyOutcome, seed, selectedMatch, sourceVenue]);

  const placeOnDashboard = useCallback(() => {
    if (!ctx) return;
    const pair = buildDashboardPair();
    if (!pair) return;
    setPlacing(true);
    try {
      startKalshiPolymarketCompareDashboard(ctx, pair);
      try {
        window.sessionStorage.setItem(
          "lychee:kalshiVsPolymarketFastTrackJoins",
          JSON.stringify({
            sourceVenue,
            joinIds: [...joinIds],
            pair,
          }),
        );
      } catch {
        /* storage blocked */
      }
      setPlacing(false);
      onOpenChange?.(false);
    } catch {
      setPlacing(false);
    }
  }, [buildDashboardPair, ctx, joinIds, onOpenChange, sourceVenue]);

  const onPrimary = () => {
    if (step === "place") {
      placeOnDashboard();
      return;
    }
    goNext();
  };

  const toggleJoin = (id) => {
    setJoinIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllJoins = () => {
    const targetVenue = sourceVenue === "kalshi" ? "polymarket" : "kalshi";
    const choices = targetVenue === "polymarket" ? polymarketLiveMarketJoins() : KALSHI_LIVE_MARKET_JOINS;
    setJoinIds((prev) => {
      if (prev.size === choices.length) return new Set();
      return new Set(choices.map((row) => row.id));
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          event.currentTarget?.focus?.();
        }}
        overlayClassName="z-[560] bg-black/40"
        className={cn(
          "z-[560] flex h-[min(900px,94vh)] w-[min(1180px,calc(100vw-1.5rem))] max-w-none flex-col gap-0 overflow-hidden border-border/70 p-0 shadow-xl sm:rounded-2xl",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/70 px-5 py-3.5">
          <div className="min-w-0 space-y-1">
            <DialogTitle className="text-[15px] font-semibold tracking-tight text-foreground">
              Kalshi vs Polymarket
            </DialogTitle>
            <DialogDescription className="text-[12px] text-muted-foreground">
              Dual explore → match → compare rules → pull → place live side-by-side
            </DialogDescription>
            <div className="pt-1">
              <StepRail
                step={step}
                onJump={(id) => {
                  const target = STEPS.findIndex((row) => row.id === id);
                  const current = STEPS.findIndex((row) => row.id === step);
                  if (target >= 0 && target <= current) setStep(id);
                }}
              />
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => onOpenChange?.(false)}
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/50 hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          {step === "explore" ? (
            <DualExplorePane
              feed={feed}
              category={category}
              onFeed={setFeed}
              onCategory={setCategory}
              polyMarkets={polyMarkets}
              kalshiMarkets={kalshiMarkets}
              polyLoading={polyLoading}
              kalshiLoading={kalshiLoading}
              onRefresh={() => void loadFeatured(undefined)}
              onSelectPoly={selectPoly}
              onSelectKalshi={selectKalshi}
              selectedKey={selectedExploreKey}
            />
          ) : null}
          {step === "match" ? (
            <MatchStep
              sourceVenue={sourceVenue}
              seed={seed}
              polyOutcome={polyOutcome}
              onPolyOutcome={setPolyOutcome}
              selectedMatch={selectedMatch}
              onSelectMatch={setSelectedMatch}
              candidates={candidates}
              status={matchStatus}
              error={matchError}
              emptyMessage={emptyMessage}
            />
          ) : null}
          {step === "rules" ? (
            <RulesStep
              loading={rulesLoading}
              error={rulesError}
              rulesPair={rulesPair}
              compareResult={compareResult}
            />
          ) : null}
          {step === "pull" ? (
            <PullStep
              sourceVenue={sourceVenue}
              joinIds={joinIds}
              onToggle={toggleJoin}
              onSelectAll={selectAllJoins}
            />
          ) : null}
          {step === "place" ? (
            <PlaceStep pairSummary={pairSummary} joinCount={joinIds.size} placing={placing} />
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/70 px-5 py-3">
          <button
            type="button"
            onClick={goBack}
            disabled={step === "explore" || placing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50 disabled:pointer-events-none disabled:opacity-40"
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
          <div className="flex items-center gap-2">
            {step === "explore" ? (
              <p className="hidden text-[11px] text-muted-foreground sm:inline">
                <Search className="mr-1 inline size-3" />
                Search either venue or pick from the explore feeds
              </p>
            ) : null}
            <button
              type="button"
              disabled={!canContinue || placing}
              onClick={onPrimary}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[13px] font-semibold text-background transition-colors hover:bg-foreground/90 disabled:pointer-events-none disabled:opacity-40"
            >
              {step === "place" ? (placing ? "Placing…" : "Place on dashboard") : "Continue"}
              {step !== "place" ? <ArrowRight className="size-3.5" /> : null}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Open the Kalshi vs Polymarket fast-track from blank / dock / Projects boot. */
export function openKalshiVsPolymarketFastTrack() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("lychee:kalshi-vs-polymarket-fast-track"));
}
