"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";

import { KalshiLiveEmbeddingSearch } from "@/components/connectData/KalshiLiveEmbeddingSearch";
import { PolymarketLiveSearch } from "@/components/connectData/polymarketLive/PolymarketLiveSearch";
import { JoinSourceFields } from "@/components/dashboardComposer/integrationAttributes";
import { KALSHI_LIVE_MARKET_JOINS } from "@/components/dashboardComposer/integrationBuildCatalog";
import { defaultJoinWindowFilters } from "@/components/dashboardComposer/kalshiLiveDirectScope";
import {
  normalizeCrossVenueMatch,
  normalizePolymarketManualSuggestion,
} from "@/components/dashboardComposer/crossVenueMatchNormalize";
import {
  formatMatchCandidateDate,
  matchCandidateDisplayParts,
} from "@/components/dashboardComposer/matchCandidateDisplay";
import { polymarketLiveMarketJoins } from "@/components/dashboardComposer/polymarketLiveBuild";
import { CodeComparison } from "@/components/magicui/code-comparison";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import {
  compareResolutionRulesViaApi,
  fetchKalshiMarketRules,
  fetchPolymarketMarketRules,
} from "@/lib/predictionMarkets/compareResolutionRules";
import { findPolymarketLiveMatchesForKalshi } from "@/lib/predictionMarkets/matchKalshiToPolymarketLive";
import {
  findKalshiLiveMatchesForPolymarket,
  matchTierLabel,
} from "@/lib/predictionMarkets/matchPolymarketToKalshiLive";
import { polymarketRealtimeMarketKey } from "@/lib/polymarketLive/polymarketRealtimeCompose";
import { cn } from "@/lib/utils";

export { normalizeCrossVenueMatch, normalizePolymarketManualSuggestion } from "@/components/dashboardComposer/crossVenueMatchNormalize";
export { matchCandidateDisplayParts } from "@/components/dashboardComposer/matchCandidateDisplay";

const DISCLAIMER = "Jarvis can make mistakes. Always check resolution rules before trading";
const SEARCH_HINT = "If none of these look right, just search here";

function formatMatchScore(score) {
  if (score == null || !Number.isFinite(score)) return "—";
  return `${Math.round(Math.max(0, Math.min(1, score)) * 100)}% match`;
}

function choiceClass(on) {
  return cn(
    "flex w-full flex-col rounded-lg border px-2.5 py-2 text-left transition-colors",
    on ? "border-[#0d99ff]/40 bg-[#0d99ff]/10" : "border-border/70 bg-background hover:bg-muted/50",
  );
}

export function MatchPills({ score, tier }) {
  return (
    <>
      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">
        {formatMatchScore(score)}
      </span>
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
          tier === "exact"
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
            : tier === "close"
              ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
              : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
        )}
      >
        {matchTierLabel(tier)}
      </span>
    </>
  );
}

/** Candidate row copy: title, matchup, outcome, series/game/criteria/ticker meta. */
export function MatchCandidateDetails({ venue, market, score, tier, relatedNote }) {
  const parts = matchCandidateDisplayParts(venue, market);
  // When Starts already covers the same calendar day as Open, skip the Open echo.
  const openCoveredByGame =
    Boolean(parts.gameTimeLabel && parts.openLabel && parts.gameTimeMs) &&
    formatMatchCandidateDate(parts.gameTimeMs) === parts.openLabel;
  const dateLine = [
    !openCoveredByGame && parts.openLabel && `Open ${parts.openLabel}`,
    parts.closeLabel && `Close ${parts.closeLabel}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const metaBits = [
    parts.seriesLabel && `Series · ${parts.seriesLabel}`,
    parts.gameTimeLabel && `Starts · ${parts.gameTimeLabel}`,
  ].filter(Boolean);
  return (
    <span className="min-w-0 flex-1 space-y-0.5">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-foreground">{parts.title}</span>
        {score != null || tier ? <MatchPills score={score} tier={tier} /> : null}
      </span>
      {parts.matchup ? (
        <span className="block text-[11px] leading-snug text-foreground/85">{parts.matchup}</span>
      ) : null}
      {parts.outcome ? (
        <span className="block text-[11px] text-muted-foreground">Outcome · {parts.outcome}</span>
      ) : null}
      {metaBits.length ? (
        <span className="block text-[10px] text-muted-foreground">{metaBits.join(" · ")}</span>
      ) : null}
      {dateLine ? <span className="block text-[10px] text-muted-foreground">{dateLine}</span> : null}
      {parts.criteria ? (
        <span className="block text-[10px] leading-snug text-muted-foreground">
          Criteria · {parts.criteria}
        </span>
      ) : null}
      {parts.ticker ? (
        <span className="block truncate font-mono text-[10px] text-muted-foreground" title={parts.ticker}>
          {parts.ticker}
        </span>
      ) : null}
      {relatedNote ? (
        <span className="block text-[11px] text-amber-700 dark:text-amber-300">{relatedNote}</span>
      ) : null}
    </span>
  );
}

export function LiveJoinList({ choices, selected, onToggle, windows, onWindow, life = null, withWindows = true }) {
  return (
    <div className="space-y-1.5">
      {choices.map((item, index) => {
        const disabled = Boolean(item.disabled || item.comingSoon);
        const on = !disabled && selected.has(item.id);
        const filters = windows?.[item.id] || defaultJoinWindowFilters(item.id);
        const prev = choices[index - 1];
        const prevLive = Boolean(prev) && !prev.disabled && !prev.comingSoon;
        // Gap below the live Trades row so Coming soon options scan as a separate block.
        const separateComingSoon = disabled && prevLive;
        return (
          <div key={item.id} className={cn(separateComingSoon && "mt-3 pt-3")}>
            <button
              type="button"
              aria-pressed={on}
              aria-disabled={disabled}
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                onToggle?.(item.id);
              }}
              className={cn(
                choiceClass(on),
                disabled && "cursor-not-allowed opacity-55 hover:bg-background",
              )}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-semibold text-foreground">{item.title}</span>
                {item.comingSoon ? (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Coming soon
                  </span>
                ) : null}
              </span>
              {item.detail ? <span className="text-[11px] font-normal text-muted-foreground">{item.detail}</span> : null}
            </button>
            {on && withWindows ? (
              <div className="mt-1.5 rounded-lg border border-border/70 px-2 py-2">
                <JoinSourceFields
                  tableId={item.id}
                  filters={filters}
                  bounds={life}
                  perMarket
                  onChange={(next) => onWindow?.(item.id, next)}
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Enrich panel: match the other live venue, compare rules, pick join sources.
 */
export function KalshiVsPolymarketEnrichPanel({
  sourceVenue = "kalshi",
  seedMarket = null,
  selectedMatch = null,
  onSelectMatch,
  joinIds,
  onToggleJoin,
  onSelectAllJoins,
  onClear,
  joinWindows = {},
  onJoinWindow,
  joinLife = null,
}) {
  const targetVenue = sourceVenue === "kalshi" ? "polymarket" : "kalshi";
  const selected = joinIds instanceof Set ? joinIds : new Set();
  const joinChoices = targetVenue === "polymarket" ? polymarketLiveMarketJoins() : KALSHI_LIVE_MARKET_JOINS;

  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [emptyMessage, setEmptyMessage] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState("");
  const [compareResult, setCompareResult] = useState(null);
  const [rulesPair, setRulesPair] = useState(null);
  const [comparePortal, setComparePortal] = useState(null);
  const matchSeq = useRef(0);
  const rootRef = useRef(null);

  const seedKey = useMemo(() => {
    if (!seedMarket) return "";
    if (sourceVenue === "kalshi") return String(seedMarket.ticker || "").trim();
    return String(seedMarket.conditionId || seedMarket.slug || seedMarket.id || seedMarket.title || "").trim();
  }, [seedMarket, sourceVenue]);

  useEffect(() => {
    if (!seedKey || !seedMarket) {
      setCandidates([]);
      setEmptyMessage("");
      setStatus("idle");
      return undefined;
    }
    const seq = ++matchSeq.current;
    const ac = new AbortController();
    setStatus("loading");
    setError("");
    setEmptyMessage("");
    (async () => {
      try {
        if (sourceVenue === "kalshi") {
          const yesSubtitle = String(
            seedMarket.yesSubtitle ||
              seedMarket.yes_sub_title ||
              seedMarket.subtitle ||
              (Array.isArray(seedMarket.outcomes) ? seedMarket.outcomes[0] : "") ||
              "",
          ).trim();
          const result = await findPolymarketLiveMatchesForKalshi({
            title: seedMarket.title || seedMarket.yes_sub_title || yesSubtitle,
            eventTitle: seedMarket.eventTitle || seedMarket.event_title,
            yesSubtitle: yesSubtitle || undefined,
            tags: seedMarket.tags,
            ticker: seedMarket.ticker,
            seriesTicker: seedMarket.seriesTicker || seedMarket.series_ticker,
          });
          if (seq !== matchSeq.current) return;
          setCandidates(result.candidates || []);
          setEmptyMessage(result.emptyMessage || "");
          if (result.preselected && !selectedMatch) {
            const normalized = normalizeCrossVenueMatch("polymarket", { market: result.preselected.market });
            if (normalized) onSelectMatch?.(normalized);
          }
        } else {
          const result = await findKalshiLiveMatchesForPolymarket({
            title: seedMarket.title || seedMarket.question,
            eventTitle: seedMarket.eventTitle,
            outcomes: seedMarket.outcomes,
            tags: seedMarket.tags,
            endDate: seedMarket.endDate || seedMarket.closeTime,
            category: seedMarket.category,
          });
          if (seq !== matchSeq.current) return;
          setCandidates(result.candidates || []);
          setEmptyMessage(result.emptyMessage || "");
          if (result.preselected && !selectedMatch) {
            const normalized = normalizeCrossVenueMatch("kalshi", result.preselected.market);
            if (normalized) onSelectMatch?.(normalized);
          }
        }
        setStatus("ready");
      } catch (err) {
        if (seq !== matchSeq.current || ac.signal.aborted) return;
        const message = err instanceof Error ? err.message : "Match search failed";
        setError(/too many requests|429/i.test(message) ? "Search is rate-limited — wait a moment and try again." : message);
        setStatus("error");
      }
    })();
    return () => {
      ac.abort();
    };
    // selectedMatch intentionally omitted — preselect only when empty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey, sourceVenue]);

  // Slide-out is portaled past EnrichStep's overflow-hidden / overflow-y-auto ancestors
  // so `left-full` is no longer clipped inside the left sidebar.
  useLayoutEffect(() => {
    if (!compareOpen) {
      setComparePortal(null);
      return undefined;
    }
    const aside = rootRef.current?.closest("aside");
    const host = aside?.parentElement;
    if (!aside || !host || typeof document === "undefined") {
      setComparePortal(null);
      return undefined;
    }
    const sync = () => {
      setComparePortal({
        host,
        left: Math.round(aside.getBoundingClientRect().right - host.getBoundingClientRect().left + 8),
      });
    };
    sync();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(sync) : null;
    observer?.observe(aside);
    observer?.observe(host);
    window.addEventListener("resize", sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [compareOpen]);

  async function openCompare() {
    if (!selectedMatch || !seedMarket) return;
    setCompareOpen(true);
    setCompareLoading(true);
    setCompareError("");
    setCompareResult(null);
    const ac = new AbortController();
    try {
      let kalshiSide;
      let polySide;
      if (sourceVenue === "kalshi") {
        kalshiSide = {
          title: seedMarket.title || seedMarket.yes_sub_title || seedMarket.ticker,
          rules: seedMarket.rules_primary || seedMarket.rules || "",
          ticker: seedMarket.ticker,
        };
        if (!kalshiSide.rules && seedMarket.ticker) {
          const fetched = await fetchKalshiMarketRules(seedMarket.ticker, ac.signal);
          kalshiSide = { ...kalshiSide, ...fetched };
        }
        polySide = await fetchPolymarketMarketRules(
          {
            conditionId: selectedMatch.conditionId || selectedMatch.pick?.conditionId,
            slug: selectedMatch.slug || selectedMatch.pick?.slug,
            entityId: selectedMatch.pick?.entityId,
            venueMarketId: selectedMatch.pick?.conditionId,
          },
          ac.signal,
        );
      } else {
        polySide = {
          title: seedMarket.title || seedMarket.question,
          rules: seedMarket.description || seedMarket.rules || "",
          conditionId: seedMarket.conditionId || seedMarket.venueMarketId,
          slug: seedMarket.slug,
        };
        if (!polySide.rules) {
          polySide = {
            ...polySide,
            ...(await fetchPolymarketMarketRules(
              {
                conditionId: seedMarket.conditionId || seedMarket.venueMarketId,
                slug: seedMarket.slug,
                entityId: seedMarket.entityId,
                venueMarketId: seedMarket.venueMarketId,
              },
              ac.signal,
            )),
          };
        }
        kalshiSide = await fetchKalshiMarketRules(selectedMatch.ticker, ac.signal);
      }
      setRulesPair({ kalshi: kalshiSide, polymarket: polySide });
      const compared = await compareResolutionRulesViaApi({ kalshi: kalshiSide, polymarket: polySide }, ac.signal);
      setCompareResult(compared);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : "Could not compare rules");
    } finally {
      setCompareLoading(false);
    }
  }

  const selectedKey =
    selectedMatch?.venue === "kalshi"
      ? selectedMatch.ticker
      : selectedMatch?.key ||
        selectedMatch?.conditionId ||
        selectedMatch?.slug ||
        selectedMatch?.pick?.id ||
        "";

  const compareDrawerBody = (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <p className="text-[12px] font-semibold text-foreground">Resolution rules</p>
        <button
          type="button"
          aria-label="Close compare"
          onClick={() => setCompareOpen(false)}
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/50 hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {compareLoading ? (
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Comparing…
          </div>
        ) : null}
        {compareError ? <p className="text-[11px] text-rose-600 dark:text-rose-300">{compareError}</p> : null}
        {rulesPair ? (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#28CC95]">Kalshi</p>
                <p className="mt-0.5 text-[12px] font-medium text-foreground">{rulesPair.kalshi?.title || "—"}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[#2E5CFF]">Polymarket</p>
                <p className="mt-0.5 text-[12px] font-medium text-foreground">{rulesPair.polymarket?.title || "—"}</p>
              </div>
            </div>
            <CodeComparison
              beforeCode={rulesPair.kalshi?.rules || "No rules text on this record."}
              afterCode={rulesPair.polymarket?.rules || "No description / rules text on this record."}
              beforeLabel="Kalshi"
              afterLabel="Polymarket"
              filename="resolution-rules.txt"
              className="text-[11px]"
            />
          </div>
        ) : null}
        {compareResult ? (
          <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 px-2.5 py-2">
            <p className="text-[11px] font-semibold text-foreground">
              {compareResult.source === "gpt" ? "Language model highlights" : "Quick text skim"}
            </p>
            {compareResult.similarities?.length ? (
              <div>
                <p className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">Similarities</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-foreground">
                  {compareResult.similarities.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {compareResult.differences?.length ? (
              <div>
                <p className="text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">Differences</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-foreground">
                  {compareResult.differences.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {compareResult.note ? <p className="text-[11px] text-muted-foreground">{compareResult.note}</p> : null}
          </div>
        ) : null}
      </div>
    </>
  );

  const compareDrawer = !compareOpen ? null : comparePortal?.host ? (
    <div
      role="dialog"
      aria-label="Resolution rules"
      className="absolute inset-y-3 z-40 flex w-[min(22rem,calc(100%-22rem))] flex-col rounded-lg border border-border/70 bg-background shadow-xl"
      style={{ left: comparePortal.left }}
    >
      {compareDrawerBody}
    </div>
  ) : (
    <div
      role="dialog"
      aria-label="Resolution rules"
      className="absolute inset-0 z-30 flex flex-col rounded-lg border border-border/70 bg-background shadow-xl"
    >
      {compareDrawerBody}
    </div>
  );

  return (
    <div ref={rootRef} className="relative mt-2 rounded-lg border border-border/70 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold text-foreground">kalshi vs polymarket</p>
          <p className="text-[11px] leading-relaxed text-muted-foreground">find a matching kalshi or polymarket market</p>
        </div>
        <button type="button" onClick={onClear} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
          Clear
        </button>
      </div>

      {!seedKey ? (
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Pull a live market first. We match the other venue from the first market in this pull.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">{DISCLAIMER}</p>

          <div className="mt-2 space-y-1.5">
            <p className="text-[11px] font-semibold text-foreground">
              {targetVenue === "polymarket" ? "Polymarket suggestions" : "Kalshi suggestions"}
            </p>
            {status === "loading" ? (
              <div className="flex items-center gap-2 py-3 text-[12px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Finding matches…
              </div>
            ) : null}
            {error ? <p className="text-[11px] text-rose-600 dark:text-rose-300">{error}</p> : null}
            {status === "ready" && !candidates.length ? (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {emptyMessage || "No automatic matches. Search below."}
              </p>
            ) : null}
            {candidates.map((candidate) => {
              if (targetVenue === "polymarket") {
                const market = candidate.market;
                const key = polymarketRealtimeMarketKey(market) || String(market?.conditionId || market?.slug || "");
                const on = Boolean(key) && key === selectedKey;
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
                      name="cross-venue-match"
                      className="mt-0.5 size-3.5 accent-[#2E5CFF]"
                      checked={on}
                      onChange={() => onSelectMatch?.(normalizeCrossVenueMatch("polymarket", { market }))}
                    />
                    <MatchCandidateDetails
                      venue="polymarket"
                      market={market}
                      score={candidate.score}
                      tier={candidate.tier}
                      relatedNote={
                        candidate.tier === "related"
                          ? "Related only — compare resolution rules before joining."
                          : undefined
                      }
                    />
                  </label>
                );
              }
              const market = candidate.market;
              const ticker = String(market.marketTicker || "").trim();
              const on = ticker === selectedKey;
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
                    name="cross-venue-match"
                    className="mt-0.5 size-3.5 accent-[#28CC95]"
                    checked={on}
                    onChange={() => onSelectMatch?.(normalizeCrossVenueMatch("kalshi", market))}
                  />
                  <MatchCandidateDetails
                    venue="kalshi"
                    market={market}
                    score={candidate.score}
                    tier={candidate.tier}
                    relatedNote={
                      candidate.tier === "related"
                        ? "Related only — compare resolution rules before joining."
                        : undefined
                    }
                  />
                </label>
              );
            })}
          </div>

          <div className="mt-3 border-t border-border/70 pt-3">
            <p className="text-[11px] font-semibold text-foreground">{SEARCH_HINT}</p>
            <div className="mt-1.5">
              {targetVenue === "polymarket" ? (
                <PolymarketLiveSearch
                  entities={["market", "event"]}
                  searchProfiles={false}
                  searchTags={false}
                  dismissAfterSelect
                  onSelect={(suggestion) => {
                    const normalized = normalizePolymarketManualSuggestion(suggestion);
                    if (normalized) onSelectMatch?.(normalized);
                  }}
                />
              ) : (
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
                      onSelectMatch?.(
                        normalizeCrossVenueMatch("kalshi", {
                          marketTicker: ticker,
                          title: market.title || market.yes_sub_title || suggestion?.title || ticker,
                          yesSubtitle: market.yes_sub_title,
                          eventTitle: market.event_title || suggestion?.title,
                          seriesTicker: market.series_ticker || suggestion?.ticker,
                          openTime: market.open_time,
                          closeTime: market.close_time,
                          status: market.status,
                          rules_primary: market.rules_primary,
                        }),
                      );
                    } catch {
                      onSelectMatch?.(
                        normalizeCrossVenueMatch("kalshi", {
                          marketTicker: ticker,
                          title:
                            String(firstMarket?.yes_sub_title || firstMarket?.title || suggestion?.title || ticker).trim(),
                          seriesTicker: suggestion?.ticker,
                          eventTitle: suggestion?.title,
                        }),
                      );
                    }
                  }}
                />
              )}
            </div>
          </div>

          {selectedMatch ? (
            <div className="mt-3 space-y-2 border-t border-border/70 pt-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-foreground">
                  Selected · {selectedMatch.label || selectedMatch.title || selectedMatch.ticker}
                </p>
                <button
                  type="button"
                  onClick={openCompare}
                  className="text-[11px] font-medium text-[#0d99ff] hover:underline"
                >
                  Compare resolution rules
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onSelectAllJoins}
                  className="inline-flex rounded-full border border-border/70 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/50"
                >
                  {selected.size === joinChoices.length ? "Deselect all" : "Select all"}
                </button>
              </div>
              <LiveJoinList
                choices={joinChoices}
                selected={selected}
                onToggle={onToggleJoin}
                windows={joinWindows}
                onWindow={onJoinWindow}
                life={joinLife}
                withWindows={targetVenue === "kalshi"}
              />
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Join sources pull from the matched {targetVenue === "polymarket" ? "Polymarket" : "Kalshi"} market into new
                sheets (same as Join). Save and run places them with the rest of this pull.
              </p>
            </div>
          ) : null}
        </>
      )}

      {compareDrawer && comparePortal?.host
        ? createPortal(compareDrawer, comparePortal.host)
        : compareDrawer}
    </div>
  );
}
