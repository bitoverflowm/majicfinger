"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";

import { KalshiLiveEmbeddingSearch } from "@/components/connectData/KalshiLiveEmbeddingSearch";
import { PolymarketLiveSearch } from "@/components/connectData/polymarketLive/PolymarketLiveSearch";
import { KALSHI_LIVE_MARKET_JOINS } from "@/components/dashboardComposer/integrationBuildCatalog";
import {
  LiveJoinList,
  MatchCandidateDetails,
  normalizeCrossVenueMatch,
} from "@/components/dashboardComposer/kalshiVsPolymarketEnrich";
import {
  normalizePolymarketManualSuggestion,
} from "@/components/dashboardComposer/crossVenueMatchNormalize";
import { polymarketLiveMarketJoins } from "@/components/dashboardComposer/polymarketLiveBuild";
import { CodeComparison } from "@/components/magicui/code-comparison";
import { DualVenueMarketExplore } from "@/components/markets/DualVenueMarketExplore";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { placeKalshiVsPolymarketFastTrack } from "@/components/dashboardComposer/kalshiVsPolymarketFastTrackPlace";
import {
  clearKalshiVsPolymarketDuplicateRerun,
  peekKalshiVsPolymarketDuplicateRerun,
} from "@/lib/kalshiVsPolymarketDuplicateRerun";
import { useRegisterTerminalHost } from "@/lib/jarvis/terminals/useRegisterTerminalHost";
import {
  armRelatedExploreSeed,
  clearRelatedExploreSeed,
  takeRelatedExploreSeed,
} from "@/lib/relatedMarkets/pendingRelatedExploreSeed";
import {
  shouldIgnoreDialogEscapeDismiss,
  shouldIgnoreDialogOutsideDismiss,
} from "@/lib/dialogOutsideDismiss";
import {
  CrossVenueMarketSummaryCard,
  crossVenueSummaryMarketFromParts,
} from "@/components/dashboardComposer/crossVenueMarketSummaryCard";
import {
  alignPolymarketSummaryToPrimary,
  flipSummaryMarketSides,
  isGenericYesNoLabel,
  outcomeLabelsMatch,
  primaryOutcomeLabelForAlign,
} from "@/components/dashboardComposer/crossVenueOutcomeAlign";
import { resolveSummaryForVenue } from "@/components/dashboardComposer/resolveCrossVenueSummary";
import { resolvePolymarketMarket } from "@/components/dashboardComposer/recipes/polymarketTradeHistorySource";
import { useWorkspaceCanvas } from "@/components/dashboardComposer/workspaceCanvas";
import { useMyStateV2 } from "@/context/stateContextV2";
import { fetchKalshiLiveEventMetadata } from "@/lib/kalshiLive/fetchKalshiLiveEventMetadata";
import { fetchKalshiLiveMarket } from "@/lib/kalshiLive/fetchKalshiLiveMarket";
import {
  outcomeAvatarInitial,
  resolveKalshiMarketIconUrl,
  resolveOutcomeIconUrls,
  resolvePolymarketMarketIconUrl,
} from "@/lib/markets/marketOutcomeIcons";
import { polymarketRealtimeMarketKey } from "@/lib/polymarketLive/polymarketRealtimeCompose";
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
];

const DISCLAIMER = "Jarvis can make mistakes. Always check resolution rules before trading";
const KALSHI_GREEN = "#28CC95";
const POLYMARKET_BLUE = "#2E5CFF";

/** Place pull step: only trade history is live; other joins stay visible but disabled. */
const PLACE_TRADE_JOIN_IDS = new Set(["trades", "getTradesByMarket"]);
const DEFAULT_POLY_JOINS = ["getTradesByMarket"];
const DEFAULT_KALSHI_JOINS = ["trades"];

function placeJoinChoices(sourceVenue) {
  const targetVenue = sourceVenue === "kalshi" ? "polymarket" : "kalshi";
  const raw = targetVenue === "polymarket" ? polymarketLiveMarketJoins() : KALSHI_LIVE_MARKET_JOINS;
  const mapped = raw.map((item) => {
    const enabled = PLACE_TRADE_JOIN_IDS.has(item.id);
    return enabled ? item : { ...item, disabled: true, comingSoon: true };
  });
  // Trades first so the live option is not buried under Coming soon rows.
  return [...mapped].sort((a, b) => {
    const aLive = PLACE_TRADE_JOIN_IDS.has(a.id) ? 0 : 1;
    const bLive = PLACE_TRADE_JOIN_IDS.has(b.id) ? 0 : 1;
    return aLive - bLive;
  });
}

function filterPlaceTradeJoins(ids) {
  return (Array.isArray(ids) ? ids : []).map(String).filter((id) => PLACE_TRADE_JOIN_IDS.has(id));
}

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
  const priceList = (() => {
    if (Array.isArray(market?.prices) && market.prices.length) return market.prices;
    const raw = market?.outcomePrices ?? market?.outcome_prices;
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "string" && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  })();
  return tokens.map((tokenId, index) => {
    const n = Number(priceList[index]);
    return {
      tokenId,
      outcome: labels[index] || (index === 0 ? "Yes" : index === 1 ? "No" : `Outcome ${index + 1}`),
      lastPrice: Number.isFinite(n) ? n : null,
    };
  });
}

function asPolyDemoMarket(market) {
  if (!market) return null;
  const outcomes = polyOutcomes(market);
  const conditionId = String(
    market.conditionId || market.condition_id || market.venueMarketId || "",
  ).trim();
  const slug = String(market.slug || "").trim();
  // Explore rows use War Room ids (`polymarket:0x…`) — never treat those as Gamma market ids.
  const rawId = String(market.id || market.entityId || "").trim();
  const gammaId = /^\d+$/.test(rawId) ? rawId : "";
  const id = gammaId || conditionId || slug;
  const title = String(market.title || market.question || slug || conditionId || id).trim();
  if (!id || !title || !outcomes.length) return null;
  const stampedPrices = outcomes.map((row) => row.lastPrice).filter((n) => n != null && Number.isFinite(n));
  return {
    id,
    entityId: gammaId || undefined,
    slug: slug || undefined,
    conditionId: conditionId || (/^0x[a-f0-9]+$/i.test(id) ? id : "") || undefined,
    venueMarketId: conditionId || undefined,
    title,
    volume24h:
      market.volume24h != null && Number.isFinite(Number(market.volume24h))
        ? Number(market.volume24h)
        : market.volume != null && Number.isFinite(Number(market.volume))
          ? Number(market.volume)
          : null,
    volume: market.volume != null && Number.isFinite(Number(market.volume)) ? Number(market.volume) : null,
    liquidity:
      market.liquidity != null && Number.isFinite(Number(market.liquidity)) ? Number(market.liquidity) : null,
    bestBid: market.bestBid != null && Number.isFinite(Number(market.bestBid)) ? Number(market.bestBid) : null,
    bestAsk: market.bestAsk != null && Number.isFinite(Number(market.bestAsk)) ? Number(market.bestAsk) : null,
    prices: Array.isArray(market.prices) && market.prices.length
      ? market.prices
      : stampedPrices.length
        ? stampedPrices
        : undefined,
    imageUrl: String(market.imageUrl || market.image || market.icon || "") || undefined,
    icon: String(market.icon || market.imageUrl || market.image || "") || undefined,
    outcomes,
    outcomePairs: outcomes,
    tokenIds: outcomes.map((row) => row.tokenId),
    description: String(market.description || market.rules || market.raw?.description || "").trim() || undefined,
    eventTitle: String(market.eventTitle || "").trim() || undefined,
    tags: Array.isArray(market.tags) ? market.tags.map(String) : undefined,
    category: String(market.category || "").trim() || undefined,
    status: market.closed ? "closed" : market.status || "open",
    closed: Boolean(market.closed),
    openTime: market.openTime || market.open_time || market.startDate,
    endDate: market.endDate || market.closeTime || (market.endAt ? new Date(market.endAt).toISOString() : undefined),
  };
}

/** Subtle MagicUI-style progress bar keyed to wizard step (Explore → Pull). */
function StepProgress({ step }) {
  const index = Math.max(0, STEPS.findIndex((row) => row.id === step));
  const progress = STEPS.length <= 1 ? 1 : (index + 1) / STEPS.length;
  const label = STEPS[index]?.label || "Explore";

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-10"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={STEPS.length}
      aria-valuenow={index + 1}
      aria-label={`Step ${index + 1} of ${STEPS.length}: ${label}`}
    >
      <div className="h-px w-full bg-border/60" />
      <motion.div
        className="absolute inset-x-0 top-0 h-[2px] origin-left bg-gradient-to-r from-[#2E5CFF] via-[#5B8CFF] to-[#28CC95]"
        initial={false}
        animate={{ scaleX: progress }}
        transition={{ type: "spring", stiffness: 280, damping: 32, mass: 0.6 }}
      />
    </div>
  );
}

/**
 * Side-by-side outcome chips with Shadcn Avatar.
 * Icon URLs must be outcome-only (badges / verified team logos) — never market card art.
 */
function OutcomeSelectButtons({ outcomes, selectedKey, onSelect, outcomeIconUrls, accentClass }) {
  const list = Array.isArray(outcomes) ? outcomes : [];
  if (!list.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {list.map((row) => {
        const key = String(row?.tokenId || row?.key || row?.outcome || "").trim();
        const label = String(row?.outcome || row?.label || "").trim() || "Outcome";
        const on = selectedKey != null && String(selectedKey) === key;
        const iconUrl = String(outcomeIconUrls?.[label] || "").trim();
        return (
          <button
            key={key || label}
            type="button"
            onClick={() => onSelect?.(row)}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
              on
                ? accentClass || "border-[#2E5CFF]/50 bg-[#2E5CFF]/10"
                : "border-border/70 bg-background hover:bg-muted/40",
            )}
          >
            <Avatar className="size-8 shrink-0 border border-border/50">
              {iconUrl ? <AvatarImage src={iconUrl} alt="" /> : null}
              <AvatarFallback className="bg-muted text-[11px] font-semibold text-foreground">
                {outcomeAvatarInitial(label)}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium leading-tight text-foreground">{label}</span>
              {row?.lastPrice != null && Number.isFinite(Number(row.lastPrice)) ? (
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{formatCents(row.lastPrice)}</span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Segmented Yes/No (or team) primary switch under a Poly MarketStatsCard. */
function PolyPrimaryOutcomeSwitch({ market, selected, onSelect, outcomeIconUrls }) {
  const listed =
    Array.isArray(market?.outcomeOptions) && market.outcomeOptions.length >= 2
      ? market.outcomeOptions.map(String).filter(Boolean)
      : Array.isArray(market?.outcomes)
        ? market.outcomes.map(String).filter(Boolean)
        : [];
  if (listed.length < 2) return null;
  const active = String(selected || market?.firstOutcome || listed[0] || "").trim();
  const rows = listed.slice(0, 2).map((label) => ({ key: label, outcome: label, label }));
  return (
    <div className="px-4 pb-3">
      <p className="mb-1.5 text-[11px] text-muted-foreground">Primary outcome (align with Kalshi)</p>
      <OutcomeSelectButtons
        outcomes={rows}
        selectedKey={active}
        onSelect={(row) => onSelect?.(row.outcome || row.label)}
        outcomeIconUrls={outcomeIconUrls}
      />
    </div>
  );
}

function matchSourceFromSelected(selectedMatch) {
  if (!selectedMatch) return null;
  if (selectedMatch.venue === "kalshi") return selectedMatch;
  return selectedMatch.pick || selectedMatch;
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
  onManualKalshi,
}) {
  const outcomes = sourceVenue === "polymarket" ? polyOutcomes(seed) : [];
  const needsOutcome = sourceVenue === "polymarket" && outcomes.length > 1;
  const targetVenue = sourceVenue === "kalshi" ? "polymarket" : "kalshi";
  const pairReady = Boolean(selectedMatch);
  const [summaryMarket, setSummaryMarket] = useState(() =>
    crossVenueSummaryMarketFromParts({ venue: sourceVenue, seed }),
  );
  const [summaryLive, setSummaryLive] = useState(false);
  const [partnerMarket, setPartnerMarket] = useState(null);
  const [partnerLive, setPartnerLive] = useState(false);
  const [polyAlignStatus, setPolyAlignStatus] = useState("skipped");
  const [manualPolyPrimary, setManualPolyPrimary] = useState(null);
  /** Card/market art only — never reused as outcome side icons. */
  const [marketIconUrl, setMarketIconUrl] = useState("");
  /** Outcome side icons for the seed (and Polymarket primary switch when seed is Poly). */
  const [outcomeIconUrls, setOutcomeIconUrls] = useState(() => ({}));
  /** Outcome side icons for a Polymarket partner match (when seed is Kalshi). */
  const [partnerOutcomeIconUrls, setPartnerOutcomeIconUrls] = useState(() => ({}));

  const alignTarget = useMemo(
    () =>
      primaryOutcomeLabelForAlign({
        sourceVenue,
        seed,
        polyOutcome,
        selectedMatch,
      }),
    [polyOutcome, seed, selectedMatch, sourceVenue],
  );

  const applyPolyAlign = useCallback(
    (market, { honorManual = true } = {}) => {
      if (!market || market.venue !== "polymarket") {
        setPolyAlignStatus("skipped");
        return market;
      }
      if (honorManual && manualPolyPrimary) {
        const first = String(market.firstOutcome || market.outcomes?.[0] || "").trim();
        const second = String(market.secondOutcome || market.outcomes?.[1] || "").trim();
        if (first === manualPolyPrimary) {
          setPolyAlignStatus("aligned");
          return market;
        }
        if (second === manualPolyPrimary) {
          setPolyAlignStatus("aligned");
          return flipSummaryMarketSides(market);
        }
      }
      const { market: next, status } = alignPolymarketSummaryToPrimary(market, alignTarget);
      setPolyAlignStatus(status);
      return next;
    },
    [alignTarget, manualPolyPrimary],
  );

  useEffect(() => {
    setManualPolyPrimary(null);
  }, [seed, selectedMatch, sourceVenue, polyOutcome?.tokenId]);

  useEffect(() => {
    setOutcomeIconUrls({});
    setPartnerOutcomeIconUrls({});
    setMarketIconUrl("");
  }, [seed, sourceVenue]);

  useEffect(() => {
    const base = crossVenueSummaryMarketFromParts({ venue: sourceVenue, seed });
    setSummaryMarket(sourceVenue === "polymarket" ? applyPolyAlign(base) : base);
    setSummaryLive(false);
    if (!seed) return undefined;
    const ac = new AbortController();
    (async () => {
      try {
        const next = await resolveSummaryForVenue(sourceVenue, seed, ac.signal);
        if (ac.signal.aborted) return;
        if (next.market) {
          setSummaryMarket(sourceVenue === "polymarket" ? applyPolyAlign(next.market) : next.market);
        }
        setSummaryLive(next.live);
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    })();
    return () => ac.abort();
  }, [applyPolyAlign, seed, sourceVenue]);

  // Stamp resolved card art onto the summary without reusing it as outcome side icons.
  useEffect(() => {
    if (!marketIconUrl) return;
    setSummaryMarket((prev) =>
      prev ? { ...prev, icon: marketIconUrl, imageUrl: marketIconUrl } : prev,
    );
  }, [marketIconUrl]);

  // Resolve marketIconUrl (card) + outcomeIconUrls (sides) separately.
  useEffect(() => {
    if (!seed) return undefined;
    const ac = new AbortController();

    (async () => {
      if (sourceVenue === "polymarket") {
        try {
          const conditionId = String(seed.conditionId || seed.condition_id || seed.venueMarketId || "").trim();
          let market = seed;
          let event = { teams: Array.isArray(seed.teams) ? seed.teams : [] };
          if (conditionId) {
            const resolved = await resolvePolymarketMarket(conditionId, ac.signal);
            if (ac.signal.aborted || !resolved) return;
            market = { ...seed, ...resolved };
            event = {
              icon: resolved.eventIcon,
              image: resolved.eventImage,
              teams: Array.isArray(resolved.teams) ? resolved.teams : [],
            };
          }
          if (ac.signal.aborted) return;
          setMarketIconUrl(resolvePolymarketMarketIconUrl(market, event));
          const labels = polyOutcomes(market).map((row) => ({
            outcome: row.outcome,
            label: row.outcome,
            teamId: row.teamId,
          }));
          setOutcomeIconUrls(resolveOutcomeIconUrls({ outcomes: labels, teams: event.teams }));
        } catch (err) {
          if (err?.name === "AbortError") return;
          setMarketIconUrl(resolvePolymarketMarketIconUrl(seed, { teams: seed.teams }));
          setOutcomeIconUrls(
            resolveOutcomeIconUrls({
              outcomes: polyOutcomes(seed).map((row) => ({ outcome: row.outcome })),
              teams: Array.isArray(seed.teams) ? seed.teams : [],
            }),
          );
        }
        return;
      }

      // Kalshi: metadata once per event — contract image_url first, then shared artwork.
      const eventTicker = String(seed.eventTicker || seed.event_ticker || "").trim();
      const marketTicker = String(seed.ticker || seed.marketTicker || "").trim();
      if (!eventTicker) {
        setMarketIconUrl(resolveKalshiMarketIconUrl(null, marketTicker));
        // Kalshi binary outcomes are Yes/No — badges only; never invent opposing-team No logos.
        setOutcomeIconUrls(
          resolveOutcomeIconUrls({
            outcomes: [{ outcome: "Yes" }, { outcome: "No" }],
          }),
        );
        return;
      }
      try {
        const metadata = await fetchKalshiLiveEventMetadata({ eventTicker, signal: ac.signal });
        if (ac.signal.aborted) return;
        setMarketIconUrl(resolveKalshiMarketIconUrl(metadata, marketTicker));
        setOutcomeIconUrls(
          resolveOutcomeIconUrls({
            outcomes: [{ outcome: "Yes" }, { outcome: "No" }],
          }),
        );
      } catch (err) {
        if (err?.name === "AbortError") return;
        setMarketIconUrl(resolveKalshiMarketIconUrl(null, marketTicker));
        setOutcomeIconUrls(
          resolveOutcomeIconUrls({
            outcomes: [{ outcome: "Yes" }, { outcome: "No" }],
          }),
        );
      }
    })();

    return () => ac.abort();
  }, [seed, sourceVenue]);

  useEffect(() => {
    if (!selectedMatch) {
      setPartnerMarket(null);
      setPartnerLive(false);
      setPartnerOutcomeIconUrls({});
      return undefined;
    }
    const source = matchSourceFromSelected(selectedMatch);
    const venue = selectedMatch.venue === "kalshi" ? "kalshi" : "polymarket";
    const base = crossVenueSummaryMarketFromParts({
      venue,
      ...(venue === "kalshi" ? { kalshiMeta: source } : { polyPick: source }),
    });
    setPartnerMarket(venue === "polymarket" ? applyPolyAlign(base) : base);
    setPartnerLive(false);
    const ac = new AbortController();
    (async () => {
      try {
        const next = await resolveSummaryForVenue(venue, source, ac.signal);
        if (ac.signal.aborted) return;
        if (next.market) {
          setPartnerMarket(venue === "polymarket" ? applyPolyAlign(next.market) : next.market);
        }
        setPartnerLive(next.live);
        if (venue === "polymarket") {
          const conditionId = String(source?.conditionId || source?.condition_id || "").trim();
          let teams = Array.isArray(source?.teams) ? source.teams : [];
          let labels = Array.isArray(next.market?.outcomes)
            ? next.market.outcomes.map((label) => ({ outcome: String(label) }))
            : [];
          if (conditionId) {
            try {
              const resolved = await resolvePolymarketMarket(conditionId, ac.signal);
              if (!ac.signal.aborted && resolved) {
                teams = Array.isArray(resolved.teams) ? resolved.teams : teams;
                if (Array.isArray(resolved.outcomes) && resolved.outcomes.length) {
                  labels = resolved.outcomes.map((label) => ({ outcome: String(label) }));
                }
              }
            } catch {
              /* keep seed/partner labels */
            }
          }
          if (!ac.signal.aborted) {
            setPartnerOutcomeIconUrls(resolveOutcomeIconUrls({ outcomes: labels, teams }));
          }
        } else {
          setPartnerOutcomeIconUrls(
            resolveOutcomeIconUrls({ outcomes: [{ outcome: "Yes" }, { outcome: "No" }] }),
          );
        }
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    })();
    return () => ac.abort();
  }, [applyPolyAlign, selectedMatch]);

  const onPolyPrimarySelect = useCallback(
    (label) => {
      setManualPolyPrimary(label);
      // Persist the chosen Poly side into polyOutcome so Place/enrich use the same
      // token/label (Kalshi-sourced MatchStep previously only flipped the card UI).
      const polyMarket =
        sourceVenue === "polymarket" ? seed : matchSourceFromSelected(selectedMatch);
      const rows = polyOutcomes(polyMarket);
      const hit =
        rows.find((row) => String(row.outcome || "").trim() === String(label || "").trim()) ||
        rows.find((row) => outcomeLabelsMatch(row.outcome, label));
      if (hit) onPolyOutcome?.(hit);
      else if (label) onPolyOutcome?.({ tokenId: "", outcome: String(label) });
      const flipIfNeeded = (market) => {
        if (!market || market.venue !== "polymarket") return market;
        const first = String(market.firstOutcome || market.outcomes?.[0] || "").trim();
        if (first === label) return market;
        const second = String(market.secondOutcome || market.outcomes?.[1] || "").trim();
        if (second === label) return flipSummaryMarketSides(market);
        return market;
      };
      setSummaryMarket((prev) => (prev?.venue === "polymarket" ? flipIfNeeded(prev) : prev));
      setPartnerMarket((prev) => (prev?.venue === "polymarket" ? flipIfNeeded(prev) : prev));
      setPolyAlignStatus("aligned");
    },
    [onPolyOutcome, seed, selectedMatch, sourceVenue],
  );

  const showPolyPrimarySwitch = useMemo(() => {
    const polyMarket =
      summaryMarket?.venue === "polymarket"
        ? summaryMarket
        : partnerMarket?.venue === "polymarket"
          ? partnerMarket
          : null;
    if (!polyMarket) return false;
    const labels = Array.isArray(polyMarket.outcomes) ? polyMarket.outcomes.map(String).filter(Boolean) : [];
    if (labels.length < 2) return false;
    if (polyAlignStatus === "ambiguous") return true;
    if (!alignTarget || isGenericYesNoLabel(alignTarget)) return true;
    return labels.some((label) => !isGenericYesNoLabel(label));
  }, [alignTarget, partnerMarket, polyAlignStatus, summaryMarket]);

  const selectPolymarketSuggestion = useCallback(
    (suggestion) => {
      const normalized = normalizePolymarketManualSuggestion(suggestion);
      if (normalized) onSelectMatch?.(normalized);
    },
    [onSelectMatch],
  );

  // Multi-outcome Polymarket: show header + outcome picker first; stats only after a pick
  // so the price/volume grid doesn’t look like a frozen ready state.
  const awaitPolyOutcome = needsOutcome && !polyOutcome;

  const seedCard = (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p
          className="px-4 pt-3 text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: sourceVenue === "kalshi" ? KALSHI_GREEN : POLYMARKET_BLUE }}
        >
          {sourceVenue === "kalshi" ? "Kalshi selection" : "Polymarket selection"}
        </p>
        {summaryMarket ? (
          <CrossVenueMarketSummaryCard
            market={summaryMarket}
            live={summaryLive}
            bare
            headerOnly={awaitPolyOutcome}
          />
        ) : null}
        {pairReady && summaryMarket?.venue === "polymarket" && showPolyPrimarySwitch ? (
          <PolyPrimaryOutcomeSwitch
            market={summaryMarket}
            selected={manualPolyPrimary || summaryMarket.firstOutcome}
            onSelect={onPolyPrimarySelect}
            outcomeIconUrls={outcomeIconUrls}
          />
        ) : null}
        {!pairReady ? (
          <div className="space-y-3 px-4 pb-4 pt-1">
            <p className="text-[12px] leading-relaxed text-amber-700 dark:text-amber-300">{DISCLAIMER}</p>
            {needsOutcome ? (
              <div className="space-y-2">
                <p className="text-[12px] font-semibold text-foreground">Pick a specific outcome</p>
                {sourceVenue === "polymarket" && awaitPolyOutcome ? (
                  <p className="text-[12px] text-muted-foreground">Select an outcome to load Kalshi matches.</p>
                ) : null}
                <OutcomeSelectButtons
                  outcomes={outcomes}
                  selectedKey={polyOutcome?.tokenId}
                  onSelect={onPolyOutcome}
                  outcomeIconUrls={outcomeIconUrls}
                  accentClass="border-[#2E5CFF]/50 bg-[#2E5CFF]/10"
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );

  const partnerCard = pairReady ? (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p
          className="px-4 pt-3 text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: targetVenue === "kalshi" ? KALSHI_GREEN : POLYMARKET_BLUE }}
        >
          {targetVenue === "kalshi" ? "Kalshi match" : "Polymarket match"}
        </p>
        {partnerMarket ? (
          <CrossVenueMarketSummaryCard market={partnerMarket} live={partnerLive} bare />
        ) : (
          <div className="flex items-center gap-2 px-4 py-6 text-[12px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Loading match details…
          </div>
        )}
        {partnerMarket?.venue === "polymarket" && showPolyPrimarySwitch ? (
          <PolyPrimaryOutcomeSwitch
            market={partnerMarket}
            selected={manualPolyPrimary || partnerMarket.firstOutcome}
            onSelect={onPolyPrimarySelect}
            outcomeIconUrls={
              Object.keys(partnerOutcomeIconUrls).length ? partnerOutcomeIconUrls : outcomeIconUrls
            }
          />
        ) : null}
        {polyAlignStatus === "ambiguous" && partnerMarket?.venue === "polymarket" ? (
          <p className="px-4 pb-2 text-[11px] text-amber-700 dark:text-amber-300">
            Couldn’t auto-match the Polymarket primary to the Kalshi outcome — pick the matching side.
          </p>
        ) : null}
        <p className="px-4 pb-4 pt-1 text-[12px] leading-relaxed text-amber-700 dark:text-amber-300">
          {DISCLAIMER}
        </p>
      </div>
    </section>
  ) : null;

  const matchPicker = (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70">
      <div className="border-b border-border/70 px-3 py-2">
        <p className="text-[12px] font-semibold text-foreground">
          {targetVenue === "polymarket" ? "Polymarket matches" : "Kalshi matches"}
        </p>
        <p className="text-[11px] text-muted-foreground">Auto suggestions + manual search backup</p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div className="rounded-lg border border-border/70 bg-muted/10 p-2.5">
          <p className="text-[11px] font-semibold text-foreground">
            Search {targetVenue === "kalshi" ? "Kalshi" : "Polymarket"} manually
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Always available — pick a market if auto-match misses or looks wrong.
          </p>
          <div className="mt-2">
            {targetVenue === "kalshi" ? (
              <KalshiLiveEmbeddingSearch
                onSelect={async (suggestion) => {
                  const nested = Array.isArray(suggestion?.markets) ? suggestion.markets : [];
                  const firstMarket = nested.find((row) =>
                    String(row?.ticker || row?.market_ticker || "").trim(),
                  );
                  const ticker = String(
                    firstMarket?.ticker || firstMarket?.market_ticker || suggestion?.eventTicker || "",
                  ).trim();
                  if (!ticker) return;
                  try {
                    const market = await fetchKalshiLiveMarket({ marketTicker: ticker });
                    onManualKalshi?.({
                      marketTicker: ticker,
                      ticker,
                      title: market.title || market.yes_sub_title || suggestion?.title || ticker,
                      yesSubtitle: market.yes_sub_title,
                      eventTitle: market.event_title || suggestion?.title,
                      seriesTicker: market.series_ticker || suggestion?.ticker,
                      openTime: market.open_time,
                      closeTime: market.close_time,
                      status: market.status,
                      rules_primary: market.rules_primary,
                    });
                  } catch {
                    onManualKalshi?.({
                      marketTicker: ticker,
                      ticker,
                      title: String(
                        firstMarket?.yes_sub_title || firstMarket?.title || suggestion?.title || ticker,
                      ).trim(),
                      seriesTicker: suggestion?.ticker,
                      eventTitle: suggestion?.title,
                    });
                  }
                }}
              />
            ) : (
              <PolymarketLiveSearch
                entities={["market", "event"]}
                searchProfiles={false}
                searchTags={false}
                dismissAfterSelect
                onSelect={selectPolymarketSuggestion}
              />
            )}
          </div>
        </div>

        {status === "loading" ? (
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Finding matches…
          </div>
        ) : null}
        {error ? <p className="text-[11px] text-rose-600 dark:text-rose-300">{error}</p> : null}
        {status === "ready" && !candidates.length ? (
          <p className="text-[12px] text-muted-foreground">
            {emptyMessage || "No automatic matches — use search above."}
          </p>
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
                <MatchCandidateDetails
                  venue="polymarket"
                  market={market}
                  score={candidate.score}
                  tier={candidate.tier}
                  relatedNote={
                    candidate.tier === "related"
                      ? "Related only — compare resolution rules before placing."
                      : undefined
                  }
                />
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
              <MatchCandidateDetails
                venue="kalshi"
                market={market}
                score={candidate.score}
                tier={candidate.tier}
              />
            </label>
          );
        })}
      </div>
    </aside>
  );

  if (pairReady) {
    return (
      <div className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-2">
        {seedCard}
        {partnerCard}
      </div>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(22rem,30rem)_minmax(0,1fr)]">
      {seedCard}
      {matchPicker}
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
          <p className="text-[12px] font-semibold text-foreground" data-rules-compare-source={compareResult.source}>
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
  const choices = placeJoinChoices(sourceVenue);
  const enabledIds = choices.filter((row) => !row.disabled && !row.comingSoon).map((row) => row.id);
  const selected = joinIds instanceof Set ? joinIds : new Set();
  const allEnabledSelected = enabledIds.length > 0 && enabledIds.every((id) => selected.has(id));
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <div>
        <p className="text-[13px] font-semibold text-foreground">What to pull side-by-side</p>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Trades / trade history place now. Order books, depth, candles, and the rest stay listed as
          Coming soon. Surfaces land at ½ width with realtime on.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onSelectAll}
          className="inline-flex rounded-full border border-border/70 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/50"
        >
          {allEnabledSelected ? "Deselect all" : "Select all"}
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

/**
 * Opinionated Kalshi vs Polymarket fast-track modal (same Dialog chrome as Integration).
 */
/**
 * @param {{
 *   open: boolean,
 *   onOpenChange?: (open: boolean) => void,
 *   embedded?: boolean,
 *   initialMarket?: Record<string, unknown> | null,
 *   onPlace?: ((payload: any) => void) | null,
 * }} props
 */
export function KalshiVsPolymarketFastTrackDialog({
  open,
  onOpenChange,
  embedded = false,
  initialMarket = null,
  onPlace = null,
}) {
  const ctx = useMyStateV2();
  const canvas = useWorkspaceCanvas();
  const [step, setStep] = useState(initialMarket ? "match" : "explore");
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
  useRegisterTerminalHost("kalshi-vs-polymarket", {
    clientId: "browser",
    read: () => ({
      open: open || embedded,
      step,
      sourceVenue,
      seedId: seed?.ticker || seed?.conditionId || "",
      seedTitle: seed?.title || seed?.question || "",
      seedVenue: sourceVenue || "",
      polyOutcome: polyOutcome || "",
      selectedMatchId: selectedMatch?.ticker || selectedMatch?.conditionId || "",
      joinIds: [...(joinIds || [])],
    }),
    write: (next) => {
      if (next.step) setStep(next.step);
      if (next.polyOutcome) setPolyOutcome(next.polyOutcome);
      if (Array.isArray(next.joinIds)) setJoinIds(new Set(next.joinIds));
      if (next.open === false) onOpenChange?.(false);
      if (next.seedId && next.seedVenue) {
        pickExploreMarketRef.current?.({
          venue: next.seedVenue,
          ticker: next.seedVenue === "kalshi" ? next.seedId : undefined,
          conditionId: next.seedVenue === "polymarket" ? next.seedId : undefined,
          title: next.seedId,
        });
      }
      if (next.selectedMatchId) {
        const hit = (candidates || []).find((candidate) => {
          const id = String(candidate?.ticker || candidate?.conditionId || candidate?.id || "");
          return id === next.selectedMatchId;
        });
        if (hit) setSelectedMatch(hit);
      }
    },
  });

  const reset = useCallback(() => {
    setStep("explore");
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
    const pending = peekKalshiVsPolymarketDuplicateRerun();
    const preferred = filterPlaceTradeJoins(pending?.preferredJoinIds);
    setJoinIds(new Set(preferred.length ? preferred : DEFAULT_POLY_JOINS));
    setPlacing(false);
  }, []);

  const pickExploreMarketRef = useRef(null);

  const applyRelatedExploreSeed = useCallback(() => {
    const relatedSeed = takeRelatedExploreSeed();
    if (!relatedSeed) return;
    // Related panel → land on Match (skip Explore) via existing selectKalshi/selectPoly.
    queueMicrotask(() => {
      pickExploreMarketRef.current?.(relatedSeed);
    });
  }, []);

  useEffect(() => {
    if (open || embedded) {
      const pending = peekKalshiVsPolymarketDuplicateRerun();
      const preferred = filterPlaceTradeJoins(pending?.preferredJoinIds);
      if (preferred.length) setJoinIds(new Set(preferred));
      if (initialMarket) {
        queueMicrotask(() => pickExploreMarketRef.current?.(initialMarket));
      } else {
        applyRelatedExploreSeed();
      }
      return undefined;
    }
    // Cancel without Place — drop armed Function-sheet handoff (Place take()s first).
    clearKalshiVsPolymarketDuplicateRerun();
    clearRelatedExploreSeed();
    reset();
    return undefined;
  }, [open, embedded, initialMarket, reset, applyRelatedExploreSeed]);

  // Related click while dialog already open — re-apply without requiring remount.
  useEffect(() => {
    if (!open) return undefined;
    const onSeed = () => applyRelatedExploreSeed();
    window.addEventListener("lychee:kalshi-vs-polymarket-fast-track-seed", onSeed);
    return () => window.removeEventListener("lychee:kalshi-vs-polymarket-fast-track-seed", onSeed);
  }, [open, applyRelatedExploreSeed]);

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
          const yesSubtitle = String(
            market.yesSubtitle ||
              market.yes_sub_title ||
              market.subtitle ||
              (Array.isArray(market.outcomes) ? market.outcomes[0] : "") ||
              "",
          ).trim();
          const result = await findPolymarketLiveMatchesForKalshi({
            title: market.title || market.yes_sub_title || yesSubtitle,
            eventTitle: market.eventTitle || market.event_title,
            yesSubtitle: yesSubtitle || undefined,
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
          const outcomeLabel = String(outcome?.outcome || "").trim();
          const concreteOutcome =
            outcomeLabel && !/^(yes|no)$/i.test(outcomeLabel) ? outcomeLabel : "";
          // Keep the full Polymarket title (candidate is usually in the question).
          // Only inject a concrete non-Yes/No outcome label into matcher outcomes.
          const result = await findKalshiLiveMatchesForPolymarket({
            title: market.title || market.question,
            eventTitle: market.eventTitle,
            outcomes: concreteOutcome
              ? [concreteOutcome]
              : Array.isArray(market.outcomes)
                ? market.outcomes
                : outcomeLabel
                  ? [outcomeLabel]
                  : ["Yes", "No"],
            tags: market.tags,
            endDate: market.endDate || market.closeTime || market.endAt,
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
      const fromBrowse =
        raw?.venue === "polymarket"
          ? {
              ...raw,
              title: raw.question || raw.title,
              conditionId: raw.conditionId || raw.venueMarketId,
              tokenIds: raw.tokenIds,
              outcomes: raw.outcomes,
              imageUrl: raw.icon,
            }
          : raw;
      const market = asPolyDemoMarket(fromBrowse) || fromBrowse;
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
      const yesSubtitle = String(
        market?.yesSubtitle ||
          market?.yes_sub_title ||
          market?.subtitle ||
          market?.raw?.subtitle ||
          market?.raw?.yes_sub_title ||
          (Array.isArray(market?.outcomes) ? market.outcomes[0] : "") ||
          "",
      ).trim();
      const normalized =
        market?.venue === "kalshi"
          ? {
              ticker: market.ticker || market.venueMarketId,
              title: market.question || market.title,
              eventTitle: market.eventTitle,
              yesSubtitle: yesSubtitle || undefined,
              yes_sub_title: yesSubtitle || undefined,
              outcomes: Array.isArray(market.outcomes) ? market.outcomes : yesSubtitle ? [yesSubtitle] : undefined,
              seriesTicker: market.seriesTicker,
              tags: market.tags,
              openTime: market.openTime || market.open_time || market.raw?.open_time,
              closeTime: market.endAt ? new Date(market.endAt).toISOString() : market.closeTime,
              volume24h: market.volume24h,
              volume: market.volume,
              liquidity: market.liquidity,
              openInterest: market.openInterest,
              bestBid: market.bestBid,
              bestAsk: market.bestAsk,
              prices: Array.isArray(market.prices) ? market.prices : undefined,
              lastPriceDollars: Array.isArray(market.prices) ? market.prices[0] : null,
              icon: market.icon || market.imageUrl,
              imageUrl: market.imageUrl || market.icon,
              status: market.closed ? "closed" : market.status || "active",
              closed: Boolean(market.closed),
              rules_primary: market.raw?.rules_primary,
            }
          : {
              ...market,
              yesSubtitle: market?.yesSubtitle || yesSubtitle || undefined,
            };
      setSourceVenue("kalshi");
      setSeed(normalized);
      setPolyOutcome(null);
      setSelectedMatch(null);
      setJoinIds(new Set(DEFAULT_POLY_JOINS));
      setStep("match");
      void runMatch("kalshi", normalized, null);
    },
    [runMatch],
  );

  const pickExploreMarket = useCallback(
    (market) => {
      if (!market) return;
      if (market.venue === "kalshi") {
        selectKalshi(market);
        return;
      }
      selectPoly(market);
    },
    [selectKalshi, selectPoly],
  );
  pickExploreMarketRef.current = pickExploreMarket;

  const manualKalshiMatch = useCallback((payload) => {
    const normalized = normalizeCrossVenueMatch("kalshi", payload);
    if (normalized) setSelectedMatch(normalized);
  }, []);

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
            conditionId: selectedMatch.conditionId || selectedMatch.pick?.conditionId,
            slug: selectedMatch.slug || selectedMatch.pick?.slug,
            entityId: selectedMatch.pick?.entityId,
            venueMarketId: selectedMatch.pick?.conditionId,
          },
          ac.signal,
        );
      } else {
        polySide = {
          title: seed.title || seed.question,
          rules: seed.description || seed.rules || "",
          conditionId: seed.conditionId || seed.venueMarketId,
          slug: seed.slug,
        };
        if (!polySide.rules) {
          polySide = {
            ...polySide,
            ...(await fetchPolymarketMarketRules(
              {
                conditionId: seed.conditionId || seed.venueMarketId,
                slug: seed.slug,
                // Numeric Gamma id only — never War Room `polymarket:0x…` / condition hex as `id`.
                entityId: seed.entityId,
                venueMarketId: seed.venueMarketId,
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
        ? `kalshi:${String(seed.ticker).toUpperCase()}`
        : ""
      : sourceVenue === "polymarket"
        ? seed?.conditionId
          ? `polymarket:${seed.conditionId}`
          : polymarketRealtimeMarketKey(seed) || seed?.id || ""
        : "";

  const canContinue = useMemo(() => {
    if (step === "explore") return Boolean(seed && sourceVenue);
    if (step === "match") {
      if (sourceVenue === "polymarket" && polyOutcomes(seed).length > 1 && !polyOutcome) return false;
      return Boolean(selectedMatch);
    }
    if (step === "rules") return Boolean(selectedMatch) && !rulesLoading;
    if (step === "pull") return joinIds.size > 0 && Boolean(selectedMatch && seed);
    return false;
  }, [joinIds, polyOutcome, rulesLoading, seed, selectedMatch, sourceVenue, step]);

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

  const placeOnDashboard = useCallback(
    (joinOverride = null) => {
      if (!seed || !selectedMatch || !sourceVenue) return;
      if (typeof onPlace === "function") {
        const joins =
          joinOverride instanceof Set
            ? joinOverride
            : Array.isArray(joinOverride)
              ? new Set(joinOverride)
              : joinIds;
        if (!joins.size) return;
        setJoinIds(joins);
        setPlacing(true);
        Promise.resolve(
          onPlace({
            sourceVenue,
            seed,
            match: selectedMatch,
            joinIds: [...joins],
            polyOutcome,
          }),
        ).finally(() => setPlacing(false));
        return;
      }
      if (!canvas?.revealRunSheets) return;
      const joins =
        joinOverride instanceof Set
          ? joinOverride
          : Array.isArray(joinOverride)
            ? new Set(joinOverride)
            : joinIds;
      if (!joins.size) return;
      setJoinIds(joins);
      setPlacing(true);
      stayOnBlankCanvasForKalshiVsPolymarket(ctx);
      // Duplicate → Rerun: snap back onto the blank copy tab before Place starts writing.
      const pending = peekKalshiVsPolymarketDuplicateRerun();
      const targetTabId = String(pending?.targetTabId || "").trim();
      if (targetTabId && typeof canvas?.requestTab === "function") {
        canvas.requestTab(targetTabId, undefined, { realtimeLeave: "keep" });
      }
      const accountId = String(ctx?.user?._id || ctx?.user?.id || "").trim();
      void placeKalshiVsPolymarketFastTrack({
        canvas,
        sourceVenue,
        seed,
        match: selectedMatch,
        joinIds: joins,
        polyOutcome,
        accountId,
        close: () => {
          stayOnBlankCanvasForKalshiVsPolymarket(ctx);
          setPlacing(false);
          onOpenChange?.(false);
        },
      }).catch(() => {
        setPlacing(false);
      });
    },
    [canvas, ctx, joinIds, onOpenChange, onPlace, polyOutcome, seed, selectedMatch, sourceVenue],
  );

  const onPrimary = () => {
    // Pull is the last step — Generate Dashboard places immediately (no confirm screen).
    if (step === "pull") {
      placeOnDashboard();
      return;
    }
    // Duplicate → Rerun: after rules accept, skip Pull confirm — auto trades only.
    if (step === "rules" && peekKalshiVsPolymarketDuplicateRerun()) {
      const joins = new Set(["trades", "getTradesByMarket"]);
      placeOnDashboard(joins);
      return;
    }
    goNext();
  };

  const toggleJoin = (id) => {
    if (!PLACE_TRADE_JOIN_IDS.has(String(id || ""))) return;
    setJoinIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllJoins = () => {
    const enabled = placeJoinChoices(sourceVenue)
      .filter((row) => !row.disabled && !row.comingSoon)
      .map((row) => row.id);
    setJoinIds((prev) => {
      const allOn = enabled.length > 0 && enabled.every((id) => prev.has(id));
      return allOn ? new Set() : new Set(enabled);
    });
  };

  const TitleTag = embedded ? "h2" : DialogTitle;
  const DescriptionTag = embedded ? "p" : DialogDescription;
  const body = (
    <>
        <StepProgress step={step} />
        <div className="flex items-start gap-3 border-b border-border/70 px-5 py-3.5 pr-12">
          <div className="min-w-0 flex-1 space-y-1">
            <TitleTag className="text-[15px] font-semibold tracking-tight text-foreground">
              Kalshi vs Polymarket
            </TitleTag>
            <DescriptionTag className="text-[12px] leading-snug text-muted-foreground">
              {step === "match"
                ? `Compare your market to the available partner markets on ${
                    sourceVenue === "kalshi" ? "Polymarket" : "Kalshi"
                  }.`
                : "Search anything like Polymarket or Kalshi market, series, event, ticker, or use our Markets Explore to find a market."}
            </DescriptionTag>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          {step === "explore" ? (
            <DualVenueMarketExplore
              defaultView="cards"
              defaultFeed="volume"
              height={embedded ? 816 : 480}
              selectedId={selectedExploreKey}
              onPick={pickExploreMarket}
              className="min-h-0 flex-1"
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
              onManualKalshi={manualKalshiMatch}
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
            {step === "match" && selectedMatch ? (
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                disabled={placing}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted/50 disabled:pointer-events-none disabled:opacity-40"
              >
                Change
              </button>
            ) : null}
            <button
              type="button"
              disabled={!canContinue || placing}
              onClick={onPrimary}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3.5 text-[13px] font-semibold text-background transition-colors hover:bg-foreground/90 disabled:pointer-events-none disabled:opacity-40"
            >
              {step === "pull"
                ? placing
                  ? "Generating…"
                  : "Generate Dashboard"
                : step === "rules" && peekKalshiVsPolymarketDuplicateRerun()
                  ? "Place trades"
                  : "Continue"}
              {step !== "pull" ? <ArrowRight className="size-3.5" /> : null}
            </button>
          </div>
        </div>
    </>
  );
  const panel = (
      <div
        data-compare-fast-track=""
        data-compare-step={step}
        className={
          embedded
            ? cn(
                "relative flex min-h-[32rem] w-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-background shadow-sm",
                step === "explore" ? "h-auto" : "h-[min(800px,calc(100dvh-8rem))]",
              )
            : undefined
        }
      >
      {embedded ? body : (
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          event.currentTarget?.focus?.();
        }}
        onPointerDownOutside={(event) => {
          // Realtime leave overlay (z-700) sits above this dialog. Clicks on
          // "Keep running" / "Stop pulls" must not dismiss Place / Rerun.
          // Cursor/Grok Design Mode selection chrome is also outside DialogContent
          // and must not close the modal mid-select — only the backdrop may.
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onFocusOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onInteractOutside={(event) => {
          if (
            shouldIgnoreDialogOutsideDismiss(event, {
              alsoIgnore: () =>
                Boolean(document.querySelector("[data-realtime-leave-prompt]")),
            })
          ) {
            event.preventDefault();
          }
        }}
        onEscapeKeyDown={(event) => {
          // Design Mode uses Escape to clear selection / notes before exit.
          if (shouldIgnoreDialogEscapeDismiss()) {
            event.preventDefault();
          }
        }}
        overlayClassName="z-[560] bg-black/40"
        className={cn(
          // Keep base DialogContent `fixed` (do not pass `relative` — twMerge would drop it).
          // 8rem vertical inset + slight top bias so the sheet clears the viewport bottom.
          "z-[560] flex h-[min(800px,calc(100dvh-8rem))] max-h-[calc(100dvh-8rem)] w-[min(1180px,calc(100vw-1.5rem))] max-w-none flex-col gap-0 overflow-hidden border-border/70 p-0 shadow-xl top-[47%] sm:rounded-2xl",
        )}
      >
        {body}
      </DialogContent>
      )}
      </div>
  );

  if (embedded) return panel;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {panel}
    </Dialog>
  );
}

/**
 * Open the Kalshi vs Polymarket fast-track from blank / dock / Projects / Related.
 * Pass `{ market }` (explore-shaped DualVenueBrowseMarket) to skip Explore and land on Match.
 * @param {{ market?: Record<string, unknown> } | Record<string, unknown> | null} [optsOrMarket]
 */
export function openKalshiVsPolymarketFastTrack(optsOrMarket) {
  if (typeof window === "undefined") return;
  const market =
    optsOrMarket && typeof optsOrMarket === "object" && optsOrMarket.venue
      ? optsOrMarket
      : optsOrMarket && typeof optsOrMarket === "object"
        ? optsOrMarket.market
        : null;
  if (market && typeof market === "object") {
    armRelatedExploreSeed(market);
    window.dispatchEvent(new CustomEvent("lychee:kalshi-vs-polymarket-fast-track"));
    // If the dialog is already open, open-effect will not re-run — nudge seed apply.
    window.dispatchEvent(new CustomEvent("lychee:kalshi-vs-polymarket-fast-track-seed"));
    return;
  }
  clearRelatedExploreSeed();
  window.dispatchEvent(new CustomEvent("lychee:kalshi-vs-polymarket-fast-track"));
}

/**
 * Keep Kalshi vs Polymarket on the blank dashboard canvas — never Connect home
 * (`connectDataHome` / connect-home-scroll) or the legacy right editor panel.
 * @param {object | null | undefined} ctx
 */
export function stayOnBlankCanvasForKalshiVsPolymarket(ctx) {
  if (!ctx) return;
  ctx.setViewing?.("welcome");
  ctx.setRightPanelOpen?.(false);
  ctx.setConnectHomeAnalyzeActive?.(false);
  ctx.setActiveChartDashboardId?.(null);
  ctx.providerValue?.setPolymarketLiveDashboardActive?.(false);
}

/**
 * Projects / dock / Connect hub / Place entries: blank canvas + fast-track modal.
 * @param {object | null | undefined} ctx
 */
export function openKalshiVsPolymarketFastTrackOnBlankCanvas(ctx) {
  stayOnBlankCanvasForKalshiVsPolymarket(ctx);
  if (typeof window === "undefined") {
    openKalshiVsPolymarketFastTrack();
    return;
  }
  // Defer so welcome/blank WorkspaceCanvas + IntegrationConnectProvider stay mounted.
  window.setTimeout(() => openKalshiVsPolymarketFastTrack(), 0);
}
