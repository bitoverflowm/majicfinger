"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowRight, ArrowUp, MoreHorizontal } from "lucide-react";

import { sourceText } from "@/lib/centaur/sourceText";
import {
  fillEventTitlePlaceholder,
  kalshiContractLabel,
  marketCloseCountdown,
  polymarketContractLabel,
  popupTitleStrike,
  shouldRetryRelatedLookup,
} from "@/lib/socialSignals/eventGroups";
import {
  collectSignalAssets,
  groupRelatedEvents,
  marketIdentity,
  marketTickerLabel,
  similarMarketToRelated,
  type RelatedMarketLookup,
} from "@/lib/socialSignals/popupMarkets";
import { resolveThesisAsset } from "@/lib/socialSignals/thesisAsset";
import { cn } from "@/lib/utils";
import { AssetThesisDrawer } from "@/components/socialSignals/AssetThesisDrawer";
import { type SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";
import { SimilarMarketCard } from "@/components/socialSignals/SimilarMarketCard";
import { SignalMarketLiveChart } from "@/components/socialSignals/SignalMarketLiveChart";
import { useChartOverlays, type OverlayToggles } from "@/components/socialSignals/useChartOverlays";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch as SwitchControl } from "@/components/ui/switch";

const Switch = SwitchControl as ComponentType<{
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  className?: string;
  "aria-label"?: string;
  "data-popup-outcome"?: string;
}>;
import type { FeedItem, SignalEnrichment } from "@/components/socialSignals/SocialSignalCard";
import { InspectTraderDialog } from "@/components/socialSignals/InspectTraderDialog";
import { fetchRelatedMarketsForVenue } from "@/lib/relatedMarkets";
import { whaleRequestAllowed } from "@/lib/socialSignals/chartOverlays";

type Venue = "polymarket" | "kalshi";

const SKELETON_TONE = "bg-[#e4ddd4] dark:bg-[#2a2622]";

type PopupStrike = { direction: "up" | "down" | null; amount: string };

function PopupStrikeMark({
  strike,
  beside = false,
}: {
  strike: PopupStrike;
  beside?: boolean;
}) {
  const Icon = strike.direction === "up" ? ArrowUp : strike.direction === "down" ? ArrowDown : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 align-middle font-medium tabular-nums text-[#1c1916] dark:text-[#f4efe8]",
        beside ? "shrink-0 text-[14px]" : "mx-0.5",
      )}
      data-popup-title-strike=""
      data-popup-strike-direction={strike.direction || ""}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden data-popup-strike-arrow="" /> : null}
      <span data-popup-strike-amount="">{strike.amount}</span>
    </span>
  );
}

function marketMenuLabel(market: SocialRelatedMarket) {
  const strike = popupTitleStrike(market as SocialRelatedMarket & Record<string, unknown>) as PopupStrike;
  if (strike.amount) return strike;
  const label = String(
    (market.venue === "kalshi"
      ? kalshiContractLabel(market as SocialRelatedMarket & Record<string, unknown>)
      : polymarketContractLabel(market as SocialRelatedMarket & Record<string, unknown>)) ||
      market.contractLabel ||
      market.question ||
      "",
  ).trim();
  return { direction: null, amount: label } as PopupStrike;
}

function PopupCardSkeleton({ text }: { text: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-popup-skeleton="" aria-busy="true" aria-live="polite">
      <div className="relative flex h-8 items-center justify-between gap-3">
        <Skeleton className={cn("h-8 w-[4.25rem] rounded-full", SKELETON_TONE)} />
        <Skeleton className={cn("absolute left-1/2 top-1/2 h-[1.875rem] w-[9.25rem] -translate-x-1/2 -translate-y-1/2 rounded-full", SKELETON_TONE)} />
        <Skeleton className={cn("h-8 w-[7.25rem] rounded-full", SKELETON_TONE)} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-12" data-popup-central="">
      <div className="relative mt-4">
        <p className="invisible text-[13px] leading-5" aria-hidden>
          {text}
        </p>
        <div className="absolute inset-0 flex flex-col justify-center gap-1.5">
          <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-3 w-4/5", SKELETON_TONE)} />
        </div>
      </div>

      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <div className="relative mb-2">
          <p className="invisible truncate text-[14px] font-medium" aria-hidden>
            Event title
          </p>
          <p className="invisible truncate text-[12px]" aria-hidden>
            Contract label
          </p>
          <div className="absolute inset-0 flex flex-col justify-center gap-1">
            <Skeleton className={cn("h-4 w-3/4", SKELETON_TONE)} />
            <Skeleton className={cn("h-3 w-1/2", SKELETON_TONE)} />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-stretch gap-2">
          <div className="relative min-h-[12rem] min-w-0 flex-1 self-stretch overflow-hidden bg-[#f7f4ef] dark:bg-[#161310]">
            <Skeleton
              className={cn("absolute inset-0 rounded-none", SKELETON_TONE)}
              data-popup-chart-skeleton=""
            />
          </div>
        </div>
        <div className="mt-3 grid shrink-0 grid-cols-3 gap-2">
          {["Yes / No", "Volume", "Closes"].map((label) => (
            <div key={label} className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]">
              <p className="invisible text-[10px] uppercase tracking-wide" aria-hidden>
                {label}
              </p>
              <div className="relative mt-0.5">
                <p className="invisible text-[13px] font-medium" aria-hidden>
                  0.0¢
                </p>
                <Skeleton className={cn("absolute left-0 top-1/2 h-3.5 w-2/3 -translate-y-1/2", SKELETON_TONE)} />
              </div>
            </div>
          ))}
        </div>
      </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#e4ddd4] pt-3 dark:border-[#2c2824]">
        <div className="flex min-w-0 items-center gap-2">
          <Skeleton className={cn("size-8 shrink-0 rounded-full", SKELETON_TONE)} />
          <div className="min-w-0">
            <div className="relative">
              <p className="invisible text-[13px] font-semibold" aria-hidden>
                Trader name
              </p>
              <Skeleton className={cn("absolute left-0 top-1/2 h-3 w-24 -translate-y-1/2", SKELETON_TONE)} />
            </div>
            <div className="relative">
              <p className="invisible text-[12px]" aria-hidden>
                @handle About trader
              </p>
              <Skeleton className={cn("absolute left-0 top-1/2 h-3 w-28 -translate-y-1/2", SKELETON_TONE)} />
            </div>
          </div>
        </div>
        <Skeleton className={cn("h-6 w-[min(100%,22rem)] rounded-full", SKELETON_TONE)} />
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Skeleton className={cn("h-7 w-[6.75rem] rounded-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-7 w-[7.5rem] rounded-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-7 w-[4.75rem] rounded-full", SKELETON_TONE)} />
          <Skeleton className={cn("size-7 rounded-full", SKELETON_TONE)} />
        </div>
      </div>
    </div>
  );
}

function formatPrice(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}¢`;
}

function formatVolume(value?: number | null) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n === 0) return "$0";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

function formatClose(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function SocialSignalPopup({
  item,
  enrichment,
  onClose,
  onExploreMarket,
  onResearchHolder,
  onCompare,
}: {
  item: FeedItem;
  enrichment: SignalEnrichment | null;
  onClose: () => void;
  onExploreMarket?: (market: SocialRelatedMarket) => void;
  onResearchHolder?: (market: SocialRelatedMarket) => void;
  onCompare?: (market: SocialRelatedMarket) => void;
}) {
  const identity = item.source?.identity;
  const traderName = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : null;
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const postUrl = String(item.source?.url || "").trim();
  const traderId = Number(item.trader?.id);
  const stats =
    enrichment?.traders && Number.isSafeInteger(traderId) && traderId > 0
      ? enrichment.traders[traderId] || enrichment.traders[String(traderId)] || null
      : null;

  const [lookup, setLookup] = useState<RelatedMarketLookup[] | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [venue, setVenue] = useState<Venue>("polymarket");
  const [indexByVenue, setIndexByVenue] = useState<Record<Venue, number>>({ polymarket: 0, kalshi: 0 });
  const [eventIdByVenue, setEventIdByVenue] = useState<Record<Venue, string>>({ polymarket: "", kalshi: "" });
  const [overrideMarket, setOverrideMarket] = useState<SocialRelatedMarket | null>(null);
  const [liveYes, setLiveYes] = useState<number | null>(null);
  const [chartOutcome, setChartOutcome] = useState<"yes" | "no">("yes");
  const [moreOpen, setMoreOpen] = useState(false);
  const [similar, setSimilar] = useState<SocialRelatedMarket[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [similarError, setSimilarError] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [overlayTrader, setOverlayTrader] = useState<{ id: number; name: string } | null>(null);
  const [eventMenuOpen, setEventMenuOpen] = useState(false);
  const [marketMenuOpen, setMarketMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [overlayOn, setOverlayOn] = useState<OverlayToggles>({ news: false, centaur: false, whales: false });
  const [chartWindow, setChartWindow] = useState<{ startMs: number; endMs: number } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [thesisOpen, setThesisOpen] = useState(false);
  const [thesisAssetId, setThesisAssetId] = useState<number | null>(null);
  const [thesisBeside, setThesisBeside] = useState(false);
  const thesisButtonRef = useRef<HTMLButtonElement | null>(null);
  const popupRootRef = useRef<HTMLDivElement | null>(null);
  const similarGridRef = useRef<HTMLDivElement | null>(null);
  const titleMenuRef = useRef<HTMLDivElement | null>(null);
  const chartInstanceRef = useRef({ key: "", id: 0 });

  const groupedEvents = useMemo(() => groupRelatedEvents(lookup), [lookup]);
  const venueEvents = venue === "polymarket" ? groupedEvents.polymarket : groupedEvents.kalshi;
  const selectedEvent =
    venueEvents.find((group) => group.eventId === eventIdByVenue[venue]) || venueEvents[0] || null;
  const venueMarkets = selectedEvent?.markets || [];
  const hasPoly = groupedEvents.polymarket.some((group) => group.markets.length > 0);
  const hasKalshi = groupedEvents.kalshi.some((group) => group.markets.length > 0);
  const currentIndex = Math.min(indexByVenue[venue] || 0, Math.max(0, venueMarkets.length - 1));
  const listedMarket = venueMarkets[currentIndex] || null;
  const market = overrideMarket || listedMarket;
  const eventTitle = overrideMarket?.eventTitle || selectedEvent?.title || market?.eventTitle || "";
  const sourceTitle = eventTitle || market?.question || "";
  const titleStrike = popupTitleStrike(market as SocialRelatedMarket & Record<string, unknown>) as PopupStrike;
  const titleFilled = Boolean(titleStrike.amount && sourceTitle.includes("__"));
  const displayTitle = titleFilled ? sourceTitle : fillEventTitlePlaceholder(sourceTitle, titleStrike.amount);
  const showTitleStrike = Boolean(titleStrike.amount && !titleFilled && !sourceTitle.includes(titleStrike.amount));
  const canPickEvent = venueEvents.length > 1 && !overrideMarket;
  const canPickMarket = venueMarkets.length > 1 && !overrideMarket;
  const closeCountdown = marketCloseCountdown(market?.closeAt, nowMs, market?.closed === true);
  const contractLabel = String(
    (market?.venue === "kalshi"
      ? kalshiContractLabel(market as SocialRelatedMarket & Record<string, unknown>)
      : polymarketContractLabel(market as SocialRelatedMarket & Record<string, unknown>)) ||
      market?.contractLabel ||
      market?.question ||
      "",
  ).trim();
  const ticker = marketTickerLabel(market);
  const linkedAssetId = useMemo(() => {
    if (!market || !lookup) return null;
    const identity = marketIdentity(market);
    for (const row of lookup) {
      const groups = market.venue === "kalshi" ? row.kalshi?.events : row.polymarket?.events;
      for (const group of groups || []) {
        if ((group.markets || []).some((entry) => marketIdentity({ ...entry, venue: market.venue }) === identity)) {
          const id = Number(row.asset?.id);
          if (Number.isSafeInteger(id) && id > 0) return id;
        }
      }
    }
    return null;
  }, [lookup, market, item]);
  const overlays = useChartOverlays({
    market,
    item,
    assetId: linkedAssetId,
    eventTitle,
    contractLabel,
    enabled: overlayOn,
    windowMs: chartWindow,
  });
  const thesisResolution = useMemo(
    () =>
      resolveThesisAsset({
        item,
        market,
        lookup,
        selectedAssetId: thesisAssetId,
      }),
    [item, market, lookup, thesisAssetId],
  );
  const thesisAsset = thesisResolution.asset;
  if (market) {
    const chartKey = marketIdentity(market);
    if (chartInstanceRef.current.key !== chartKey) {
      chartInstanceRef.current = { key: chartKey, id: chartInstanceRef.current.id + 1 };
    }
  }

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!moreOpen || similarLoading) return undefined;
    const frame = window.requestAnimationFrame(() => {
      similarGridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [moreOpen, similarLoading, similar.length]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1100px)");
    const sync = () => setThesisBeside(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setThesisOpen(false);
    setThesisAssetId(null);
  }, [item]);

  const closeThesis = () => {
    setThesisOpen(false);
    window.setTimeout(() => thesisButtonRef.current?.focus(), 0);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" && popupRootRef.current && !aboutOpen && !document.querySelector("[data-inspect-trader-modal]")) {
        const scope =
          thesisOpen && !thesisBeside
            ? popupRootRef.current.querySelector<HTMLElement>("[data-thesis-drawer]") || popupRootRef.current
            : popupRootRef.current;
        const focusable = [
          ...scope.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((node) => !node.hasAttribute("disabled") && node.tabIndex !== -1 && node.getClientRects().length > 0);
        if (focusable.length) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }
      if (event.key !== "Escape") return;
      if (aboutOpen || overlayTrader || document.querySelector("[data-inspect-trader-modal]") || document.querySelector("[data-overlay-card]")) return;
      if (eventMenuOpen || marketMenuOpen) {
        event.preventDefault();
        setEventMenuOpen(false);
        setMarketMenuOpen(false);
        return;
      }
      if (thesisOpen) {
        event.preventDefault();
        closeThesis();
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [aboutOpen, eventMenuOpen, marketMenuOpen, overlayTrader, onClose, thesisBeside, thesisOpen]);

  useEffect(() => {
    if (!eventMenuOpen && !marketMenuOpen) return undefined;
    const onPointer = (event: PointerEvent) => {
      if (titleMenuRef.current?.contains(event.target as Node)) return;
      setEventMenuOpen(false);
      setMarketMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [eventMenuOpen, marketMenuOpen]);

  useEffect(() => {
    const assets = collectSignalAssets(item);
    if (!assets.length) {
      setLookup([]);
      return undefined;
    }
    const controller = new AbortController();
    setLookup(null);
    setLookupError(null);
    const readLookup = async () => {
      const response = await fetch("/api/social-signals/related-markets", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ assets, context: { text: text.slice(0, 800) } }),
        signal: controller.signal,
      });
      const body = await response.json().catch(() => null);
      const results = Array.isArray(body?.results) ? (body.results as RelatedMarketLookup[]) : [];
      return { response, body, results };
    };
    void (async () => {
      try {
        let lookupResult = await readLookup();
        if (!controller.signal.aborted && shouldRetryRelatedLookup(lookupResult.results)) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          if (controller.signal.aborted) return;
          lookupResult = await readLookup();
        }
        if (controller.signal.aborted) return;
        const { response, body, results } = lookupResult;
        setLookup(results);
        const next = groupRelatedEvents(results);
        setEventIdByVenue({
          polymarket: next.polymarket[0]?.eventId || "",
          kalshi: next.kalshi[0]?.eventId || "",
        });
        setIndexByVenue({ polymarket: 0, kalshi: 0 });
        if (next.polymarket.length) setVenue("polymarket");
        else if (next.kalshi.length) setVenue("kalshi");
        if (!response.ok && !results.length) {
          setLookupError(body?.error || "Related markets unavailable.");
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setLookup([]);
        setLookupError(error instanceof Error ? error.message : "Related markets unavailable.");
      }
    })();
    return () => controller.abort();
  }, [item, text]);

  useEffect(() => {
    setLiveYes(market?.yesPrice ?? null);
    setChartOutcome("yes");
    setChartWindow(null);
  }, [market]);

  useEffect(() => {
    if (venue === "kalshi" && overlayOn.whales) setOverlayOn((prev) => ({ ...prev, whales: false }));
  }, [venue, overlayOn.whales]);

  const loadSimilar = async (seed: SocialRelatedMarket) => {
    setSimilarLoading(true);
    setSimilarError(null);
    try {
      const fetched = await fetchRelatedMarketsForVenue(
        seed.venue === "kalshi"
          ? { venue: "kalshi", kalshiTicker: seed.ticker || undefined, seriesTicker: seed.seriesTicker || undefined }
          : {
              venue: "polymarket",
              conditionId: seed.conditionId || undefined,
              slug: seed.slug || undefined,
              token: seed.tokenId || undefined,
            },
      );
      const rows = [...(fetched.sameOccurrence || []), ...(fetched.broader || [])]
        .map((row) => similarMarketToRelated(row as Record<string, unknown>))
        .filter((row): row is SocialRelatedMarket => Boolean(row));
      const currentId = marketIdentity(seed);
      setSimilar(rows.filter((row) => marketIdentity(row) !== currentId).slice(0, 24));
    } catch (error) {
      setSimilar([]);
      setSimilarError(error instanceof Error ? error.message : "Could not load similar markets.");
    } finally {
      setSimilarLoading(false);
    }
  };

  const onMoreLikeThis = () => {
    setMoreOpen(true);
    if (market) void loadSimilar(market);
  };

  const selectMarket = (index: number) => {
    if (index < 0 || index >= venueMarkets.length) return;
    setOverrideMarket(null);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setIndexByVenue((prev) => ({ ...prev, [venue]: index }));
  };

  const selectVenue = (next: Venue) => {
    if (next === "polymarket" && !hasPoly) return;
    if (next === "kalshi" && !hasKalshi) return;
    setOverrideMarket(null);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setVenue(next);
  };

  const selectEvent = (eventId: string) => {
    setOverrideMarket(null);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setEventIdByVenue((prev) => ({ ...prev, [venue]: eventId }));
    setIndexByVenue((prev) => ({ ...prev, [venue]: 0 }));
  };

  const loadSimilarIntoPopup = (next: SocialRelatedMarket) => {
    setOverrideMarket(next);
    setVenue(next.venue);
    const groups = next.venue === "polymarket" ? groupedEvents.polymarket : groupedEvents.kalshi;
    for (const group of groups) {
      const found = group.markets.findIndex((row) => marketIdentity(row) === marketIdentity(next));
      if (found >= 0) {
        setEventIdByVenue((prev) => ({ ...prev, [next.venue]: group.eventId }));
        setIndexByVenue((prev) => ({ ...prev, [next.venue]: found }));
        setOverrideMarket(null);
        break;
      }
    }
    setMoreOpen(false);
  };

  if (!mounted) return null;

  const yesPrice = liveYes ?? market?.yesPrice ?? null;
  const noPrice =
    yesPrice != null && Number.isFinite(yesPrice) ? Math.max(0, 1 - yesPrice) : market?.noPrice ?? null;

  const onChartPrice = (price: number | null) => {
    if (price == null || !Number.isFinite(price)) {
      setLiveYes(market?.yesPrice ?? null);
      return;
    }
    setLiveYes(chartOutcome === "no" ? Math.max(0, Math.min(1, 1 - price)) : price);
  };

  return createPortal(
    <div
      ref={popupRootRef}
      className="fixed inset-0 z-[60] overflow-y-auto bg-black/70 px-3 py-3 sm:px-4 sm:py-4"
      data-signal-popup=""
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="mx-auto flex w-full max-w-[96rem] flex-col items-center"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className={cn(
            "flex h-[calc(100dvh-5.75rem)] w-full items-stretch justify-center",
            thesisOpen && thesisBeside ? "gap-3" : "",
          )}
          data-popup-thesis-pair=""
        >
        <div
          className={cn(
            "relative flex h-full max-h-full min-h-0 flex-col overflow-y-auto rounded-[22px] border border-[#e4ddd4] bg-[#f7f4ef] p-4 text-[#1c1916] shadow-2xl dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8] sm:p-5",
            thesisOpen && thesisBeside ? "min-w-0 flex-1" : "w-full",
          )}
          data-popup-card=""
        >
          {lookup == null ? (
            <PopupCardSkeleton text={text} />
          ) : (
          <>
          <div className="relative flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8] dark:hover:bg-[#2a2520]"
              data-popup-back=""
            >
              Back
            </button>
            {hasPoly || hasKalshi ? (
              <div
                className="absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#c4b8aa] bg-white p-0.5 shadow-sm dark:border-[#3a342e] dark:bg-[#1c1916] dark:shadow-none"
                data-popup-venue-toggle=""
              >
                {hasKalshi ? (
                  <button
                    type="button"
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-medium",
                      venue === "kalshi" ? "bg-[#0f7a58] text-white dark:bg-[#24382f] dark:text-[#9ee0c4]" : "text-[#3f3832] dark:text-[#9a9288]",
                    )}
                    onClick={() => selectVenue("kalshi")}
                    data-popup-venue="kalshi"
                  >
                    Kalshi
                  </button>
                ) : null}
                {hasPoly ? (
                  <button
                    type="button"
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-medium",
                      venue === "polymarket" ? "bg-[#1d4ed8] text-white dark:bg-[#243056] dark:text-[#b7c7ff]" : "text-[#3f3832] dark:text-[#9a9288]",
                    )}
                    onClick={() => selectVenue("polymarket")}
                    data-popup-venue="polymarket"
                  >
                    Polymarket
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="flex-1" />
            )}
            <button
              ref={thesisButtonRef}
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#eae8e6] px-3.5 text-[13px] font-medium text-[#0f0f0f] hover:bg-[#e2e0de] dark:bg-[#2a2622] dark:text-[#f4efe8] dark:hover:bg-[#322e2a]"
              data-popup-view-thesis=""
              onClick={() => setThesisOpen(true)}
            >
              View thesis
              <ArrowRight className="size-3.5" aria-hidden />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col px-12" data-popup-central="">
          <p className="mt-4 text-[13px] leading-5 text-[#3f3832] dark:text-[#d8d0c6]" data-popup-signal="">
            {text}
          </p>

          {market ? (
            <div
              className="mt-4 flex min-h-0 flex-1 flex-col"
              data-popup-market=""
              data-venue={market.venue}
              data-popup-event-id={selectedEvent?.eventId || market.eventId || ""}
              data-popup-contract={market.venue === "kalshi" ? market.ticker || "" : market.conditionId || ""}
            >
              <div className="relative flex items-center gap-2" ref={titleMenuRef}>
                <div className="relative min-w-0">
                  {canPickEvent && !titleFilled ? (
                    <button
                      type="button"
                      className="line-clamp-2 min-w-0 rounded-md px-1 py-0.5 text-left text-[14px] font-medium text-[#1c1916] hover:bg-[#e4d3bf] hover:underline dark:text-[#f4efe8] dark:hover:bg-[#322c27]"
                      aria-expanded={eventMenuOpen}
                      aria-haspopup="listbox"
                      data-popup-event-title=""
                      data-popup-event-title-toggle=""
                      onClick={() => {
                        setMarketMenuOpen(false);
                        setEventMenuOpen((open) => !open);
                      }}
                    >
                      {displayTitle}
                    </button>
                  ) : titleFilled ? (
                    <div className="line-clamp-2 min-w-0 text-[14px] font-medium text-[#1c1916] dark:text-[#f4efe8]" data-popup-event-title="">
                      {displayTitle.split("__").map((part, index, parts) => (
                        <span key={`${index}-${part}`}>
                          {canPickEvent ? (
                            <button
                              type="button"
                              className="rounded-md px-0.5 text-left hover:bg-[#e4d3bf] hover:underline dark:hover:bg-[#322c27]"
                              aria-expanded={eventMenuOpen}
                              aria-haspopup="listbox"
                              data-popup-event-title-toggle=""
                              onClick={() => {
                                setMarketMenuOpen(false);
                                setEventMenuOpen((open) => !open);
                              }}
                            >
                              {part}
                            </button>
                          ) : (
                            part
                          )}
                          {index < parts.length - 1 ? (
                            canPickMarket ? (
                              <button
                                type="button"
                                className="inline-flex rounded-md px-0.5 hover:bg-[#e4d3bf] dark:hover:bg-[#322c27]"
                                aria-expanded={marketMenuOpen}
                                aria-haspopup="listbox"
                                data-popup-strike-toggle=""
                                onClick={() => {
                                  setEventMenuOpen(false);
                                  setMarketMenuOpen((open) => !open);
                                }}
                              >
                                <PopupStrikeMark strike={titleStrike} />
                              </button>
                            ) : (
                              <PopupStrikeMark strike={titleStrike} />
                            )
                          ) : null}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="line-clamp-2 min-w-0 text-[14px] font-medium text-[#1c1916] dark:text-[#f4efe8]" data-popup-event-title="">
                      {displayTitle}
                    </p>
                  )}
                  {eventMenuOpen ? (
                    <ul
                      role="listbox"
                      className="absolute left-0 z-20 mt-1 max-h-44 w-[min(28rem,70vw)] overflow-y-auto rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] py-1 shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916]"
                      data-popup-event-picker-list=""
                    >
                      {venueEvents.map((group) => {
                        const active = group.eventId === selectedEvent?.eventId;
                        return (
                          <li key={group.eventId} role="option" aria-selected={active}>
                            <button
                              type="button"
                              className={cn(
                                "flex w-full truncate px-3 py-1.5 text-left text-[12px]",
                                active
                                  ? "bg-[#efe8df] font-medium text-[#1c1916] dark:bg-[#2a2520] dark:text-[#f4efe8]"
                                  : "text-[#3f3832] hover:bg-[#efe8df] dark:text-[#d8d0c6] dark:hover:bg-[#221e1a]",
                              )}
                              onClick={() => selectEvent(group.eventId)}
                              data-popup-event-option={group.eventId}
                            >
                              {group.title}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
                {showTitleStrike ? (
                  canPickMarket ? (
                    <button
                      type="button"
                      className="shrink-0 rounded-md px-1 py-0.5 hover:bg-[#e4d3bf] dark:hover:bg-[#322c27]"
                      aria-expanded={marketMenuOpen}
                      aria-haspopup="listbox"
                      data-popup-strike-toggle=""
                      onClick={() => {
                        setEventMenuOpen(false);
                        setMarketMenuOpen((open) => !open);
                      }}
                    >
                      <PopupStrikeMark strike={titleStrike} beside />
                    </button>
                  ) : (
                    <PopupStrikeMark strike={titleStrike} beside />
                  )
                ) : null}
                {marketMenuOpen ? (
                  <ul
                    role="listbox"
                    className="absolute left-0 top-full z-20 mt-1 max-h-52 w-44 overflow-y-auto rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] py-1 shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916]"
                    data-popup-market-picker-list=""
                  >
                    {venueMarkets.map((row, index) => {
                      const active = index === currentIndex;
                      const optionStrike = marketMenuLabel(row);
                      return (
                        <li key={marketIdentity(row) || String(index)} role="option" aria-selected={active}>
                          <button
                            type="button"
                            className={cn(
                              "flex w-full items-center px-3 py-1.5 text-left text-[12px]",
                              active
                                ? "bg-[#efe8df] font-medium text-[#1c1916] dark:bg-[#2a2520] dark:text-[#f4efe8]"
                                : "text-[#3f3832] hover:bg-[#efe8df] dark:text-[#d8d0c6] dark:hover:bg-[#221e1a]",
                            )}
                            onClick={() => selectMarket(index)}
                            data-popup-market-option={String(index)}
                          >
                            {optionStrike.amount && (optionStrike.direction || /\d/.test(optionStrike.amount)) ? (
                              <PopupStrikeMark strike={optionStrike} />
                            ) : (
                              <span className="truncate">{optionStrike.amount || row.question}</span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <div className="ml-auto flex shrink-0 items-center gap-1.5" data-popup-outcome-switch="">
                  <span className={cn("text-[12px] font-medium", chartOutcome === "yes" ? "text-[#1c1916] dark:text-[#f4efe8]" : "text-[#6f675e] dark:text-[#9a9288]")}>
                    Yes
                  </span>
                  <Switch
                    checked={chartOutcome === "no"}
                    onCheckedChange={(checked) => setChartOutcome(checked ? "no" : "yes")}
                    aria-label={chartOutcome === "no" ? "Showing No" : "Showing Yes"}
                    className="h-5 w-9 border-0 data-[state=checked]:bg-[#1c1916] data-[state=unchecked]:bg-[#ddd4c8] dark:data-[state=checked]:bg-[#f4efe8] dark:data-[state=unchecked]:bg-[#3a342e] [&>span]:size-4 [&>span]:bg-white [&>span]:data-[state=checked]:translate-x-4 dark:[&>span]:bg-[#161310]"
                    data-popup-outcome={chartOutcome}
                  />
                  <span className={cn("text-[12px] font-medium", chartOutcome === "no" ? "text-[#1c1916] dark:text-[#f4efe8]" : "text-[#6f675e] dark:text-[#9a9288]")}>
                    No
                  </span>
                </div>
              </div>
              <p className="mb-2 flex items-baseline justify-between gap-3 text-[12px] text-[#5c554c] dark:text-[#c8c0b6]">
                <span className="min-w-0 truncate" data-popup-contract-label="" data-popup-countdown="" key={marketIdentity(market)}>
                  {closeCountdown}
                </span>
                <span className="shrink-0 tabular-nums" data-popup-slide-count="">
                  {currentIndex + 1} / {venueMarkets.length}
                </span>
              </p>
              <div className="mb-2 flex flex-wrap items-center gap-1.5" data-popup-overlay-chips="">
                {(
                  [
                    ["news", "News"],
                    ["centaur", "Centaur Trades"],
                    ["whales", "Whale Buys"],
                  ] as const
                )
                  .filter(([id]) => id !== "whales" || whaleRequestAllowed(market.venue, market.conditionId))
                  .map(([id, label]) => {
                    const on = overlayOn[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={on}
                        data-overlay-chip={id}
                        className={cn(
                          "inline-flex h-7 items-center rounded-full border px-2.5 text-[11px] font-medium",
                          on
                            ? "border-[#1c1916] bg-[#1c1916] text-[#f7f4ef] dark:border-[#f4efe8] dark:bg-[#f4efe8] dark:text-[#161310]"
                            : "border-[#ddd4c8] bg-[#efe8df] text-[#3f3832] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#d8d0c6]",
                        )}
                        onClick={() => setOverlayOn((prev) => ({ ...prev, [id]: !prev[id] }))}
                      >
                        {label}
                      </button>
                    );
                  })}
              </div>
              {overlays.loading.length ? (
                <div className="mb-2 space-y-1.5" data-overlay-progress="">
                  {overlays.loading.map((row) => {
                    const label = row.layer === "news" ? "News" : row.layer === "centaur" ? "Centaur Trades" : "Whale Buys";
                    const determinate = row.total != null && row.total > 0;
                    const width = determinate ? Math.max(8, Math.min(100, Math.round((row.loaded / Number(row.total)) * 100))) : 36;
                    return (
                      <div key={row.layer} data-overlay-progress-layer={row.layer}>
                        <p className="mb-1 text-[11px] leading-4 text-[#6f675e] dark:text-[#9a9288]">{`Adding ${label} stamps`}</p>
                        <div
                          className="h-1 overflow-hidden rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]"
                          role="progressbar"
                          aria-label={`Adding ${label} stamps`}
                          aria-valuemin={0}
                          aria-valuemax={determinate ? Number(row.total) : undefined}
                          aria-valuenow={determinate ? row.loaded : undefined}
                        >
                          <div
                            className={cn(
                              "h-full rounded-full bg-[#1c1916] dark:bg-[#f4efe8]",
                              determinate ? "" : "animate-pulse",
                            )}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {overlays.notes.length ? (
                <div className="mb-2 space-y-0.5" data-popup-overlay-note="">
                  {overlays.notes.map((note) => (
                    <p key={note} className="text-[11px] leading-4 text-[#6f675e] dark:text-[#9a9288]">
                      {note}
                    </p>
                  ))}
                </div>
              ) : null}
              {overlays.centaurMore ? (
                <button
                  type="button"
                  className="mb-2 text-left text-[11px] font-medium text-[#1c1916] underline dark:text-[#f4efe8]"
                  data-centaur-load-more=""
                  onClick={() => overlays.loadMoreCentaur()}
                >
                  Load more Centaur trades
                </button>
              ) : null}
              <div className="flex min-h-0 flex-1 items-stretch gap-2">
                <div
                  className="relative min-h-[12rem] min-w-0 flex-1 self-stretch"
                  data-popup-chart-host=""
                  data-popup-chart-instance={chartInstanceRef.current.id}
                >
                  <SignalMarketLiveChart
                    key={`${marketIdentity(market)}:${chartOutcome}`}
                    market={market}
                    outcome={chartOutcome}
                    onLivePrice={onChartPrice}
                    onVisibleWindow={(next) =>
                      setChartWindow((prev) => {
                        if (
                          prev &&
                          Math.floor(prev.startMs / 60_000) === Math.floor(next.startMs / 60_000) &&
                          Math.ceil(prev.endMs / 60_000) === Math.ceil(next.endMs / 60_000)
                        ) {
                          return prev;
                        }
                        return { startMs: next.startMs, endMs: next.endMs };
                      })
                    }
                    overlays={overlays.markers}
                    onInspectTrader={(id, name) => setOverlayTrader({ id, name })}
                    onResearchHolder={market.venue === "polymarket" && market.conditionId ? () => onResearchHolder?.(market) : undefined}
                  />
                </div>
              </div>
              <div className="mt-3 grid shrink-0 grid-cols-3 gap-2" data-popup-stats="">
                <div className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]">
                  <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">Yes / No</p>
                  <p className="mt-0.5 text-[13px] font-medium tabular-nums">
                    {formatPrice(yesPrice)} / {formatPrice(noPrice)}
                  </p>
                </div>
                <div className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]">
                  <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">Volume</p>
                  <p className="mt-0.5 text-[13px] font-medium tabular-nums">{formatVolume(market.volume)}</p>
                </div>
                <div className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]">
                  <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">Closes</p>
                  <p className="mt-0.5 text-[13px] font-medium">{formatClose(market.closeAt)}</p>
                </div>
              </div>
            </div>
          ) : lookup != null ? (
            <p className="mt-4 text-[12px] text-[#6f675e] dark:text-[#9a9288]" data-popup-no-market="">
              {lookupError || "No related market for this signal."}
            </p>
          ) : null}
          </div>

          <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2 border-t border-[#e4ddd4] pt-3 dark:border-[#2c2824]">
            <div className="flex min-w-0 items-center gap-2" data-popup-trader="">
              <div className="size-8 shrink-0 overflow-hidden rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]">
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} alt="" className="size-full object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-[10px] font-semibold uppercase text-[#6f675e] dark:text-[#b7b0a6]">
                    {String(traderName).slice(0, 2)}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{traderName}</p>
                <div className="flex min-w-0 items-center gap-2">
                  {handle ? <p className="truncate text-[12px] text-[#6f675e] dark:text-[#9a9288]">{handle}</p> : null}
                  {item.trader?.id ? (
                    <button
                      type="button"
                      className="shrink-0 text-[11px] font-medium text-[#5c554c] underline-offset-2 hover:underline dark:text-[#c8c0b6]"
                      onClick={() => setAboutOpen(true)}
                      data-about-trader=""
                    >
                      About trader
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            {ticker ? (
              <span
                className="inline-flex h-6 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 font-mono text-[10px] text-[#5c554c] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#c8c0b6]"
                data-popup-ticker=""
              >
                {ticker}
              </span>
            ) : null}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {market ? (
                <>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center rounded-full bg-[#1c1916] px-2.5 text-[11px] font-medium text-[#f7f4ef] dark:bg-[#f4efe8] dark:text-[#161310]"
                    data-popup-action="explore-market"
                    onClick={() => onExploreMarket?.(market)}
                  >
                    Explore market
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center rounded-full border border-[#ddd4c8] px-2.5 text-[11px] font-medium text-[#1c1916] disabled:opacity-40 dark:border-[#3a342e] dark:text-[#f4efe8]"
                    data-popup-action="research-holders"
                    disabled={market.venue !== "polymarket" || !market.conditionId}
                    onClick={() => onResearchHolder?.(market)}
                  >
                    Research holders
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center rounded-full border border-[#ddd4c8] px-2.5 text-[11px] font-medium text-[#1c1916] dark:border-[#3a342e] dark:text-[#f4efe8]"
                    data-popup-action="compare"
                    onClick={() => onCompare?.(market)}
                  >
                    Compare
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="inline-flex size-7 items-center justify-center rounded-full border border-[#ddd4c8] text-[#5c554c] dark:border-[#3a342e] dark:text-[#c8c0b6]"
                aria-label="More"
                data-popup-more-menu=""
              >
                <MoreHorizontal className="size-4" />
              </button>
            </div>
          </div>
          </>
          )}
          {thesisOpen && !thesisBeside ? (
            <AssetThesisDrawer
              open={thesisOpen}
              asset={thesisAsset}
              candidates={thesisResolution.candidates}
              needsSelector={thesisResolution.needsSelector}
              selectedAssetId={thesisAsset?.id ?? thesisAssetId}
              onSelectAsset={setThesisAssetId}
              postUrl={postUrl}
              stacked
              onClose={closeThesis}
            />
          ) : null}
        </div>
        {thesisOpen && thesisBeside ? (
          <AssetThesisDrawer
            open={thesisOpen}
            asset={thesisAsset}
            candidates={thesisResolution.candidates}
            needsSelector={thesisResolution.needsSelector}
            selectedAssetId={thesisAsset?.id ?? thesisAssetId}
            onSelectAsset={setThesisAssetId}
            postUrl={postUrl}
            stacked={false}
            onClose={closeThesis}
          />
        ) : null}
        </div>

        <style>{`
          @keyframes more-like-this-arrow {
            0% { transform: translateY(-4px); opacity: 0.25; }
            35% { transform: translateY(0); opacity: 1; }
            70% { transform: translateY(4px); opacity: 1; }
            100% { transform: translateY(7px); opacity: 0; }
          }
        `}</style>
        <button
          type="button"
          className="mt-5 inline-flex h-9 items-center gap-2 rounded-full border border-[#ddd4c8] bg-[#efe8df] py-1 pl-3.5 pr-1 text-[13px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8] dark:hover:bg-[#2a2520]"
          onClick={onMoreLikeThis}
          data-more-like-this=""
        >
          More like this
          <span
            className="inline-flex size-7 items-center justify-center overflow-hidden rounded-full bg-[#e4ddd4] dark:bg-[#322c27]"
            data-more-like-this-chip=""
          >
            <ArrowDown
              className="size-3.5 text-[#1c1916] dark:text-[#f4efe8]"
              style={{ animation: "more-like-this-arrow 1.35s ease-in-out infinite" }}
              aria-hidden
            />
          </span>
        </button>

        {moreOpen ? (
          <div ref={similarGridRef} className="mt-4 w-full" data-similar-market-grid="">
            {similarLoading ? <p className="text-center text-[12px] text-[#5c554c] dark:text-[#c8c0b6]">Loading similar markets…</p> : null}
            {similarError ? <p className="text-center text-[12px] text-rose-700 dark:text-[#d7a0a0]">{similarError}</p> : null}
            {!similarLoading && !similar.length && !similarError ? (
              <p className="text-center text-[12px] text-[#5c554c] dark:text-[#c8c0b6]">
                {market ? "No similar markets found." : "Open a related market to see similar markets."}
              </p>
            ) : null}
            {similar.length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {similar.map((row) => (
                  <div
                    key={marketIdentity(row) || row.question}
                    role="button"
                    tabIndex={0}
                    className="min-w-0 cursor-pointer text-left"
                    onClick={() => loadSimilarIntoPopup(row)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        loadSimilarIntoPopup(row);
                      }
                    }}
                    data-similar-market-card=""
                  >
                    <SimilarMarketCard market={row} />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <InspectTraderDialog
        open={aboutOpen || Boolean(overlayTrader)}
        onOpenChange={(open) => {
          if (!open) {
            setAboutOpen(false);
            setOverlayTrader(null);
          }
        }}
        traderId={overlayTrader?.id ?? item.trader?.id}
        fallbackName={overlayTrader?.name || traderName}
        rankSnapshot={overlayTrader ? null : stats}
        elevated
      />
    </div>,
    document.body,
  );
}
