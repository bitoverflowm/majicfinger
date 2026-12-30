"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowRight, ArrowUp, MoreHorizontal } from "lucide-react";

import { sourceText } from "@/lib/centaur/sourceText";
import { normalizeFeedResults, sourceImageUrls } from "@/lib/centaur/postContext";
import { PostContext } from "@/components/socialSignals/PostContext";
import { formatAge } from "@/components/warRoom/format";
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
import { assetsLinkedToMarket, resolveThesisAsset, signalThesisAssets } from "@/lib/socialSignals/thesisAsset";
import {
  contractLifecycle,
  equivalentSeriesContract,
  nextMarketActionLabel,
  nextSeriesWindow,
  seriesCadenceLabel,
} from "@/lib/socialSignals/seriesWindows";
import { cn } from "@/lib/utils";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";
import { AssetThesisDrawer } from "@/components/socialSignals/AssetThesisDrawer";
import { type SocialRelatedMarket } from "@/components/socialSignals/RelatedMarketCards";
import { SimilarMarketCard } from "@/components/socialSignals/SimilarMarketCard";
import { SignalMarketLiveChart } from "@/components/socialSignals/SignalMarketLiveChart";
import { useChartOverlays, type OverlayToggles } from "@/components/socialSignals/useChartOverlays";
import { useRegisterTerminalHost } from "@/lib/jarvis/terminals/useRegisterTerminalHost";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch as SwitchControl } from "@/components/ui/switch";

const Switch = SwitchControl as ComponentType<{
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  className?: string;
  "aria-label"?: string;
  "data-popup-outcome"?: string;
}>;
import type { FeedEvent, FeedItem, FeedView, SignalEnrichment } from "@/components/socialSignals/SocialSignalCard";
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

type SeriesWindow = {
  eventId: string;
  title: string;
  startAt?: string | null;
  endAt?: string | null;
  status?: string | null;
  markets: SocialRelatedMarket[];
};

type SeriesPayload = {
  venue: Venue;
  series: {
    id?: string | null;
    slug?: string | null;
    ticker?: string | null;
    title?: string | null;
    frequency?: string | null;
    recurrence?: string | null;
  };
  windows: SeriesWindow[];
};

function verifiedSeries(market: SocialRelatedMarket | null | undefined) {
  if (!market) return null;
  if (market.venue === "kalshi" && market.seriesTicker) {
    return {
      venue: "kalshi" as const,
      seriesTicker: market.seriesTicker,
      seriesId: "",
      title: market.seriesTitle || market.seriesTicker,
      frequency: market.seriesFrequency || "",
    };
  }
  if (market.venue === "polymarket" && market.seriesId) {
    return {
      venue: "polymarket" as const,
      seriesTicker: "",
      seriesId: market.seriesId,
      title: market.seriesTitle || market.seriesSlug || "Series",
      frequency: market.seriesFrequency || "",
    };
  }
  return null;
}

function formatWindowStamp(value?: string | null) {
  const ms = Date.parse(String(value || ""));
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function outcomeLabelsFor(market: SocialRelatedMarket | null | undefined) {
  const labels = Array.isArray(market?.outcomes) ? market.outcomes.map((row) => String(row || "").trim()).filter(Boolean) : [];
  if (labels.length >= 2) return { yes: labels[0], no: labels[1] };
  return { yes: "Yes", no: "No" };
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

function StrikeMarketMenu({
  markets,
  selectedIndexes,
  onSelect,
  left,
  top,
}: {
  markets: SocialRelatedMarket[];
  selectedIndexes: number[];
  onSelect: (index: number) => void;
  left?: number;
  top?: number;
}) {
  const placed = left != null && top != null;
  const selected = new Set(selectedIndexes);
  return (
    <ul
      role="listbox"
      aria-multiselectable="true"
      className={cn(
        "absolute z-20 max-h-52 min-w-[7.5rem] w-max overflow-y-auto rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] py-1 shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916]",
        placed ? "mt-1" : "left-0 top-full mt-1",
      )}
      style={placed ? { left, top } : undefined}
      data-popup-market-picker-list=""
    >
      {markets.map((row, index) => {
        const active = selected.has(index);
        const optionStrike = marketMenuLabel(row);
        return (
          <li key={marketIdentity(row) || String(index)} role="option" aria-selected={active}>
            <button
              type="button"
              className={cn(
                "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px]",
                active
                  ? "bg-[#e4d3bf] font-medium text-[#1c1916] dark:bg-[#3a322b] dark:text-[#f4efe8]"
                  : "text-[#3f3832] hover:bg-[#efe8df] dark:text-[#d8d0c6] dark:hover:bg-[#221e1a]",
              )}
              onClick={() => onSelect(index)}
              data-popup-market-option={String(index)}
              data-popup-market-selected={active ? "true" : "false"}
            >
              <span
                className={cn(
                  "flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border text-[9px] leading-none",
                  active
                    ? "border-[#1c1916] bg-[#1c1916] text-[#f7f4ef] dark:border-[#f4efe8] dark:bg-[#f4efe8] dark:text-[#161310]"
                    : "border-[#cfc4b6] dark:border-[#5a524a]",
                )}
                aria-hidden
              >
                {active ? "✓" : ""}
              </span>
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
  );
}

function PopupCardSkeleton({ text }: { text: string }) {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col lg:flex-row" data-popup-skeleton="" aria-busy="true" aria-live="polite">
      <div className="hidden min-h-0 w-[clamp(260px,19%,340px)] shrink-0 flex-col border-r border-[#e4ddd4] bg-white p-4 lg:flex dark:border-[#2c2824] dark:bg-[#0B0A09]" data-popup-rail-skeleton="">
        <Skeleton className={cn("h-8 w-[4.25rem] rounded-full", SKELETON_TONE)} />
        <Skeleton className={cn("mt-3 h-28 w-full rounded-lg", SKELETON_TONE)} />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:p-5">
      <div className="relative flex h-8 items-center justify-between gap-3">
        <Skeleton className={cn("h-8 w-[4.25rem] rounded-full lg:hidden", SKELETON_TONE)} />
        <Skeleton className={cn("absolute left-1/2 top-1/2 h-[1.875rem] w-[9.25rem] -translate-x-1/2 -translate-y-1/2 rounded-full", SKELETON_TONE)} />
        <Skeleton className={cn("ml-auto h-8 w-[7.25rem] rounded-full", SKELETON_TONE)} />
      </div>

      <div className="mt-3 flex min-h-0 flex-1 flex-col" data-popup-body="">
      <div className="mb-3 lg:hidden">
        <div className="relative">
          <p className="invisible text-[13px] leading-5" aria-hidden>
            {text}
          </p>
          <div className="absolute inset-0 flex flex-col justify-center gap-1.5">
            <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
            <Skeleton className={cn("h-3 w-4/5", SKELETON_TONE)} />
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-col px-4 sm:px-12 lg:min-h-0 lg:flex-1 lg:px-0" data-popup-central="">
      <div className="mt-1 flex min-h-0 flex-1 flex-col">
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
          {["Yes / No", "Volume", "Volume 24hrs"].map((label) => (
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
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#e4ddd4] pt-3 dark:border-[#2c2824]">
        <div className="flex min-w-0 items-center gap-2">
          <Skeleton className={cn("size-12 shrink-0 rounded-full", SKELETON_TONE)} />
          <div className="min-w-0">
            <div className="relative">
              <p className="invisible text-[13px] font-semibold leading-4" aria-hidden>
                Trader name
              </p>
              <Skeleton className={cn("absolute left-0 top-1/2 h-3 w-24 -translate-y-1/2", SKELETON_TONE)} />
            </div>
            <div className="relative">
              <p className="invisible text-[12px] leading-4" aria-hidden>
                @handle
              </p>
              <Skeleton className={cn("absolute left-0 top-1/2 h-3 w-20 -translate-y-1/2", SKELETON_TONE)} />
            </div>
            <div className="relative">
              <p className="invisible text-[11px] leading-4" aria-hidden>
                Trader Stats
              </p>
              <Skeleton className={cn("absolute left-0 top-1/2 h-3 w-16 -translate-y-1/2", SKELETON_TONE)} />
            </div>
          </div>
        </div>
        <Skeleton className={cn("ml-4 h-6 w-[min(100%,22rem)] rounded-full", SKELETON_TONE)} />
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Skeleton className={cn("h-7 w-[6.75rem] rounded-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-7 w-[7.5rem] rounded-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-7 w-[4.75rem] rounded-full", SKELETON_TONE)} />
          <Skeleton className={cn("size-7 rounded-full", SKELETON_TONE)} />
        </div>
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
  if (value == null) return "—";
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

type RailAsset = { id: number; name: string | null; symbol: string | null };
type RailFilter = "all" | "trades" | "views";
type RailClass = {
  kind: "trade" | "view" | "none";
  tradeLabel: string;
  viewLabel: string;
  allLabel: string;
};

type RailFeedCache = {
  items: FeedItem[];
  cursor: string | null;
  pages: number;
  trueEmpty: boolean;
};

const RAIL_PAGE_LIMIT = 20;
const RAIL_ROW_PAGE = 5;
const RAIL_MAX_PAGES = 5;
const railFeedCache = new Map<number, RailFeedCache>();
const railFeedInflight = new Map<string, Promise<{ results: FeedItem[]; cursor: string | null }>>();

function positiveAssetId(value: unknown) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function assetLabel(asset: { name?: string | null; symbol?: string | null } | null | undefined) {
  return String(asset?.name || asset?.symbol || "").trim();
}

function rowAssetId(row: { assetId?: number; asset?: { id?: number } | null } | null | undefined) {
  return positiveAssetId(row?.assetId ?? row?.asset?.id);
}

function tradeVerb(type?: string | null) {
  const kind = String(type || "")
    .trim()
    .toLowerCase();
  if (kind === "open") return "Opened";
  if (kind === "increase" || kind === "add") return "Added";
  if (kind === "decrease" || kind === "trim") return "Trimmed";
  if (kind === "close") return "Closed";
  return "";
}

function tradeSide(direction?: string | null) {
  const side = String(direction || "")
    .trim()
    .toLowerCase();
  return side === "long" || side === "short" ? side : "";
}

function RailToneLabel({ label }: { label: string }) {
  const parts = String(label || "").split(/(Bearish|Bullish|bearish|bullish)/);
  return (
    <>
      {parts.map((part, index) => {
        const tone = part.toLowerCase();
        if (tone === "bearish") {
          return (
            <span key={`${index}-${part}`} className="text-rose-600 dark:text-rose-400" data-popup-tone="bearish">
              {part}
            </span>
          );
        }
        if (tone === "bullish") {
          return (
            <span key={`${index}-${part}`} className="text-emerald-600 dark:text-emerald-400" data-popup-tone="bullish">
              {part}
            </span>
          );
        }
        return <span key={`${index}-${part}`}>{part}</span>;
      })}
    </>
  );
}

function viewTone(direction?: string | null) {
  const side = String(direction || "")
    .trim()
    .toLowerCase();
  if (side === "short" || side === "bearish") return "Bearish view";
  if (side === "long" || side === "bullish") return "Bullish view";
  return "";
}

function classifyForAsset(item: FeedItem, assetId: number | null): RailClass {
  if (!assetId) return { kind: "none", tradeLabel: "", viewLabel: "", allLabel: "" };
  const events = (Array.isArray(item.events) ? item.events : []).filter((row) => rowAssetId(row) === assetId);
  const views = (Array.isArray(item.views) ? item.views : []).filter((row) => rowAssetId(row) === assetId);
  const trade = events.find((row) => tradeVerb(row.type));
  const view = views.find((row) => viewTone(row.direction));
  const verb = trade ? tradeVerb(trade.type) : "";
  const side = trade ? tradeSide(trade.direction) : "";
  const tradeLabel = verb ? (side ? `${verb} ${side}` : verb) : "";
  const tone = view ? viewTone(view.direction) : "";
  const viewAsset = assetLabel(view?.asset) || "";
  const viewLabel = tone ? (viewAsset ? `${tone} · ${viewAsset}` : tone) : "";
  if (tradeLabel) return { kind: "trade", tradeLabel, viewLabel, allLabel: tradeLabel };
  if (viewLabel) return { kind: "view", tradeLabel: "", viewLabel, allLabel: viewLabel };
  return { kind: "none", tradeLabel: "", viewLabel: "", allLabel: "" };
}

function resolveRailAsset(
  item: FeedItem,
  market: SocialRelatedMarket | null,
  lookup: RelatedMarketLookup[] | null,
): { status: "resolved" | "ambiguous" | "none"; asset: RailAsset | null } {
  const linked = market ? assetsLinkedToMarket(market, lookup) : [];
  if (linked.length === 1 && linked[0]?.id) {
    return {
      status: "resolved",
      asset: { id: linked[0].id, name: linked[0].name, symbol: linked[0].symbol },
    };
  }
  if (linked.length > 1) return { status: "ambiguous", asset: null };
  const known = signalThesisAssets(item);
  if (known.length === 1 && known[0]?.id) {
    return {
      status: "resolved",
      asset: { id: known[0].id, name: known[0].name, symbol: known[0].symbol },
    };
  }
  if (known.length > 1) return { status: "ambiguous", asset: null };
  return { status: "none", asset: null };
}

function feedGroupId(item: FeedItem) {
  const id = String(item.id || "").trim();
  if (id) return id;
  return `${item.writtenAt || ""}|${item.trader?.id || ""}`;
}

function writtenAtMs(item: FeedItem) {
  const value = Date.parse(String(item.writtenAt || ""));
  return Number.isFinite(value) ? value : 0;
}

function safePostUrl(url?: string | null) {
  const value = String(url || "").trim();
  return /^https?:\/\//i.test(value) ? value : "";
}

function sourceKind(platform?: string | null) {
  const value = String(platform || "")
    .trim()
    .toUpperCase();
  if (value === "X" || value === "TWITTER") return "x";
  if (value === "TELEGRAM") return "telegram";
  return "other";
}

function RailSourceIcon({ platform }: { platform?: string | null }) {
  const kind = sourceKind(platform);
  if (kind === "x") {
    return (
      <svg viewBox="0 0 24 24" className="size-3 shrink-0" aria-hidden fill="currentColor" data-popup-source-icon="x">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (kind === "telegram") {
    return (
      <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" aria-hidden data-popup-source-icon="telegram">
        <circle cx="12" cy="12" r="12" fill="currentColor" />
        <path
          fill="#F8FAFC"
          d="M5.4 11.7 16.9 7.3c.5-.2 1 .1.8.9l-2 9.2c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9Z"
        />
      </svg>
    );
  }
  return null;
}

async function readRailFeedPage(assetId: number, cursor: string | null) {
  const key = `${assetId}|${cursor || ""}`;
  const pending = railFeedInflight.get(key);
  if (pending) return pending;
  const task = (async () => {
    const params = new URLSearchParams({
      kinds: "trade,view",
      assetIds: String(assetId),
      limit: String(RAIL_PAGE_LIMIT),
    });
    if (cursor) params.set("cursor", cursor);
    const response = await fetch(`/api/centaur/feed?${params}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.success !== true) {
      throw new Error(body?.error?.message || "Could not load related signals.");
    }
    const results = normalizeFeedResults(body?.data?.results) as FeedItem[];
    const next = body?.data?.meta?.nextCursor ? String(body.data.meta.nextCursor) : null;
    return { results, cursor: next };
  })().finally(() => {
    railFeedInflight.delete(key);
  });
  railFeedInflight.set(key, task);
  return task;
}

function mergeRailItems(current: FeedItem[], incoming: FeedItem[]) {
  const seen = new Set(current.map(feedGroupId));
  const next = [...current];
  for (const item of incoming) {
    const id = feedGroupId(item);
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(item);
  }
  next.sort((a, b) => writtenAtMs(b) - writtenAtMs(a));
  return next;
}

function PinnedSignalCard({
  item,
  assetId,
  expanded,
  onToggle,
}: {
  item: FeedItem;
  assetId: number | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const identity = item.source?.identity;
  const name = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : "";
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const long = text.length > 220;
  const classified = classifyForAsset(item, assetId);
  const postUrl = safePostUrl(item.source?.url);
  const age = formatAge(item.writtenAt);
  const dark = useHtmlDarkClass();
  return (
    <article
      className="relative rounded-lg border border-[#D6DEE7] bg-[#F8FAFC] p-3 pl-3.5 text-[#17212E] dark:border-[#2B3746] dark:bg-[#202A36] dark:text-[#E6EDF5]"
      style={{ backgroundColor: dark ? "#202A36" : "#F8FAFC" }}
      data-popup-pin=""
      data-popup-pin-id={feedGroupId(item)}
      data-popup-pin-kind={classified.kind}
    >
      <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[#c2185b]" aria-hidden data-popup-pin-edge="" />
      <div className="flex items-start gap-2">
        <div className="size-8 shrink-0 overflow-hidden rounded-full bg-[#D6DEE7] dark:bg-[#2B3746]">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-[11px] font-semibold uppercase text-[#526174] dark:text-[#A7B4C4]">
              {String(name).slice(0, 2)}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate text-[13px] font-semibold leading-4" data-popup-pin-name="">
              {name}
            </p>
            <span className="text-[#526174] dark:text-[#A7B4C4]">
              <RailSourceIcon platform={item.source?.platform} />
            </span>
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]">
            {handle ? <span className="truncate" data-popup-pin-handle="">{handle}</span> : null}
            {age ? <span data-popup-pin-time="">{age}</span> : null}
          </div>
        </div>
      </div>
      {classified.allLabel ? (
        <p className="mt-2 text-[12px] font-medium leading-4" data-popup-pin-action="" data-popup-action-kind={classified.kind}>
          <RailToneLabel label={classified.allLabel} />
        </p>
      ) : null}
      <div className="mt-2 text-[13px] leading-5" data-popup-signal="" data-popup-pin-text="">
        <PostContext
          source={item.source}
          variant="pin"
          expanded={expanded}
          collapsedText={long && !expanded ? `${text.slice(0, 220).trimEnd()}…` : ""}
        />
      </div>
      {long ? (
        <button
          type="button"
          className="mt-1 block text-[12px] font-medium text-[#526174] dark:text-[#A7B4C4]"
          onClick={onToggle}
          data-popup-pin-more=""
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
      {postUrl ? (
        <a
          href={postUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block text-[12px] font-medium text-[#17212E] underline-offset-2 hover:underline dark:text-[#E6EDF5]"
          data-popup-original-post=""
        >
          Original post
        </a>
      ) : null}
    </article>
  );
}

function RelatedSignalRow({
  item,
  assetId,
  filter,
  expanded,
  onToggle,
}: {
  item: FeedItem;
  assetId: number;
  filter: RailFilter;
  expanded: boolean;
  onToggle: () => void;
}) {
  const identity = item.source?.identity;
  const name = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const classified = classifyForAsset(item, assetId);
  const label = filter === "views" ? classified.viewLabel || classified.allLabel : classified.allLabel;
  const kind = filter === "views" && classified.viewLabel ? "view" : classified.kind;
  const preview = text.length > 110 ? `${text.slice(0, 110).trimEnd()}…` : text;
  const age = formatAge(item.writtenAt);
  const postUrl = safePostUrl(item.source?.url);
  const dark = useHtmlDarkClass();
  return (
    <div
      role="button"
      tabIndex={0}
      className="flex w-full min-w-0 flex-col gap-1 rounded-none border-0 border-b border-[#D6DEE7] bg-transparent py-2.5 text-left shadow-none last:border-b-0 dark:border-[#2B3746]"
      style={{ backgroundColor: dark ? "#0B0A09" : "#FFFFFF", borderRadius: 0, boxShadow: "none" }}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onToggle();
        }
      }}
      data-popup-related-row=""
      data-popup-related-id={feedGroupId(item)}
      data-popup-related-kind={kind}
      data-popup-related-expanded={expanded ? "true" : "false"}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="size-6 shrink-0 overflow-hidden rounded-full bg-[#D6DEE7] dark:bg-[#2B3746]">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center text-[10px] font-semibold uppercase text-[#526174] dark:text-[#A7B4C4]">
              {String(name).slice(0, 2)}
            </span>
          )}
        </span>
        <span className="min-w-0 truncate text-[12px] font-medium text-[#17212E] dark:text-[#E6EDF5]">{name}</span>
        <span className="text-[#526174] dark:text-[#A7B4C4]">
          <RailSourceIcon platform={item.source?.platform} />
        </span>
        {age ? <span className="ml-auto shrink-0 text-[11px] text-[#526174] dark:text-[#A7B4C4]">{age}</span> : null}
      </span>
      {label ? (
        <span className="text-[12px] font-medium text-[#17212E] dark:text-[#E6EDF5]" data-popup-related-action="">
          <RailToneLabel label={label} />
        </span>
      ) : null}
      <span className="text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]" data-popup-related-preview="">
        {expanded ? <PostContext source={item.source} variant="rail" expanded /> : preview}
      </span>
      {!expanded && sourceImageUrls(item.source).length ? (
        <span
          className="inline-flex h-5 w-fit items-center rounded-full border border-[#D6DEE7] px-2 text-[10px] font-medium text-[#526174] dark:border-[#2B3746] dark:text-[#A7B4C4]"
          data-post-image-chip=""
        >
          Image
        </span>
      ) : null}
      {expanded && postUrl ? (
        <a
          href={postUrl}
          target="_blank"
          rel="noreferrer"
          className="text-[12px] font-medium text-[#17212E] underline-offset-2 hover:underline dark:text-[#E6EDF5]"
          onClick={(event) => event.stopPropagation()}
          data-popup-related-original=""
        >
          Original post
        </a>
      ) : null}
    </div>
  );
}

function RelatedSignalsPanel({
  asset,
  status,
  filter,
  onFilter,
  items,
  visibleCount,
  expandedId,
  onToggleRow,
  loading,
  loadingMore,
  error,
  trueEmpty,
  canLoadMore,
  onLoadMore,
  onRetry,
}: {
  asset: RailAsset | null;
  status: "resolved" | "ambiguous" | "none";
  filter: RailFilter;
  onFilter: (next: RailFilter) => void;
  items: FeedItem[];
  visibleCount: number;
  expandedId: string | null;
  onToggleRow: (id: string) => void;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  trueEmpty: boolean;
  canLoadMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
}) {
  const assetName = assetLabel(asset) || "asset";
  const shown = items.slice(0, visibleCount);
  return (
    <div className="min-w-0" data-popup-related="" data-popup-related-status={status}>
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <p className="truncate text-[12px] font-medium text-[#17212E] dark:text-[#E6EDF5]" data-popup-related-title="">
          More {assetName} signals
        </p>
      </div>
      {status === "ambiguous" ? (
        <p className="mt-2 text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]" data-popup-related-ambiguous="">
          Select a market to see related signals.
        </p>
      ) : null}
      {status === "resolved" ? (
        <>
          <div className="mt-2 flex flex-wrap gap-1" data-popup-related-filters="">
            {(
              [
                ["all", "All"],
                ["trades", "Trades"],
                ["views", "Views"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium",
                  filter === id
                    ? "bg-[#17212E] text-[#F8FAFC] dark:bg-[#E6EDF5] dark:text-[#171E27]"
                    : "text-[#526174] dark:text-[#A7B4C4]",
                )}
                onClick={() => onFilter(id)}
                data-popup-rail-filter={id}
              >
                {label}
              </button>
            ))}
          </div>
          {loading ? (
            <p className="mt-3 text-[12px] text-[#526174] dark:text-[#A7B4C4]" data-popup-related-loading="">
              Loading related signals…
            </p>
          ) : null}
          {error ? (
            <div className="mt-3" data-popup-related-error="">
              <p className="text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]">{error}</p>
              <button
                type="button"
                className="mt-1 text-[12px] font-medium text-[#17212E] underline-offset-2 hover:underline dark:text-[#E6EDF5]"
                onClick={onRetry}
                data-popup-related-retry=""
              >
                Retry
              </button>
            </div>
          ) : null}
          {!loading && !error && !shown.length ? (
            <p className="mt-3 text-[12px] leading-4 text-[#526174] dark:text-[#A7B4C4]" data-popup-related-empty={trueEmpty ? "feed" : "filter"}>
              {trueEmpty ? "No related signals for this asset." : "No matching signals in the loaded results."}
            </p>
          ) : null}
          {shown.length && asset ? (
            <div className="mt-1" data-popup-related-list="">
              {shown.map((row) => {
                const id = feedGroupId(row);
                return (
                  <RelatedSignalRow
                    key={id}
                    item={row}
                    assetId={asset.id}
                    filter={filter}
                    expanded={expandedId === id}
                    onToggle={() => onToggleRow(id)}
                  />
                );
              })}
            </div>
          ) : null}
          {canLoadMore && !loading ? (
            <button
              type="button"
              className="mt-2 text-[12px] font-medium text-[#17212E] underline-offset-2 hover:underline dark:text-[#E6EDF5]"
              onClick={onLoadMore}
              disabled={loadingMore}
              data-popup-related-more=""
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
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
  const railDark = useHtmlDarkClass();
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
  const [selectedByVenue, setSelectedByVenue] = useState<Record<Venue, number[]>>({ polymarket: [0], kalshi: [0] });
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
  const titleBlockRef = useRef<HTMLDivElement | null>(null);
  const strikePillRef = useRef<HTMLButtonElement | null>(null);
  const [strikeMenuOffset, setStrikeMenuOffset] = useState<{ left: number; top: number } | null>(null);
  const strikeWrapRef = useRef<HTMLSpanElement | null>(null);
  const selectionSeq = useRef(0);
  const [seriesBrowseOpen, setSeriesBrowseOpen] = useState(false);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [seriesPayload, setSeriesPayload] = useState<SeriesPayload | null>(null);
  const [seriesWindow, setSeriesWindow] = useState<SeriesWindow | null>(null);
  const [awaitingContractPick, setAwaitingContractPick] = useState(false);
  const [statusById, setStatusById] = useState<Record<string, Partial<SocialRelatedMarket>>>({});
  const [keptResearchIds, setKeptResearchIds] = useState<Record<string, true>>({});
  const [nextLookup, setNextLookup] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [nextWindow, setNextWindow] = useState<SeriesWindow | null>(null);
  const [nextLookupError, setNextLookupError] = useState<string | null>(null);
  const [nextRetry, setNextRetry] = useState(0);
  const chartInstanceRef = useRef({ key: "", id: 0 });
  const [pinExpanded, setPinExpanded] = useState(false);
  const [relatedExpandedId, setRelatedExpandedId] = useState<string | null>(null);
  const [railFilter, setRailFilter] = useState<RailFilter>("all");
  const [railVisible, setRailVisible] = useState(RAIL_ROW_PAGE);
  const [railItems, setRailItems] = useState<FeedItem[]>([]);
  const [railCursor, setRailCursor] = useState<string | null>(null);
  const [railPages, setRailPages] = useState(0);
  const [railTrueEmpty, setRailTrueEmpty] = useState(false);
  const [railLoading, setRailLoading] = useState(false);
  const [railLoadingMore, setRailLoadingMore] = useState(false);
  const [railError, setRailError] = useState<string | null>(null);
  const [railRetry, setRailRetry] = useState(0);
  const [narrowSignalsOpen, setNarrowSignalsOpen] = useState(false);
  const railSeq = useRef(0);
  const railAssetIdRef = useRef<number | null>(null);

  const groupedEvents = useMemo(() => groupRelatedEvents(lookup), [lookup]);
  const venueEvents = venue === "polymarket" ? groupedEvents.polymarket : groupedEvents.kalshi;
  const relatedEvent =
    venueEvents.find((group) => group.eventId === eventIdByVenue[venue]) || venueEvents[0] || null;
  const selectedEvent = seriesWindow
    ? {
        venue,
        eventId: seriesWindow.eventId,
        title: seriesWindow.title,
        markets: seriesWindow.markets,
      }
    : relatedEvent;
  const venueMarkets = selectedEvent?.markets || [];
  const hasPoly = groupedEvents.polymarket.some((group) => group.markets.length > 0);
  const hasKalshi = groupedEvents.kalshi.some((group) => group.markets.length > 0);
  const currentIndex = Math.min(indexByVenue[venue] || 0, Math.max(0, venueMarkets.length - 1));
  const selectedIndexes = useMemo(() => {
    const raw = selectedByVenue[venue] || [];
    const unique = [...new Set(raw.filter((index) => index >= 0 && index < venueMarkets.length))];
    if (venueMarkets.length && !unique.includes(currentIndex)) unique.unshift(currentIndex);
    return unique.length ? unique : venueMarkets.length ? [currentIndex] : [];
  }, [selectedByVenue, venue, venueMarkets.length, currentIndex]);
  const listedMarket = awaitingContractPick ? null : venueMarkets[currentIndex] || null;
  const compareMarkets = useMemo(
    () =>
      awaitingContractPick
        ? []
        : selectedIndexes
            .filter((index) => index !== currentIndex)
            .map((index) => venueMarkets[index])
            .filter((row): row is SocialRelatedMarket => Boolean(row)),
    [awaitingContractPick, selectedIndexes, currentIndex, venueMarkets],
  );
  const baseMarket = overrideMarket || listedMarket;
  const marketStatus = baseMarket ? statusById[marketIdentity(baseMarket)] : null;
  const market = useMemo(
    () => (baseMarket ? { ...baseMarket, ...marketStatus } : null),
    [baseMarket, marketStatus],
  );
  const seriesInfo = verifiedSeries(market || venueMarkets[0] || null);
  const lifecycle = market ? contractLifecycle(market, nowMs) : null;
  const marketEnded = Boolean(lifecycle?.tradingClosed);
  const keptResearch = Boolean(market && keptResearchIds[marketIdentity(market)]);
  useRegisterTerminalHost("social-signals", {
    clientId: "browser",
    read: () => ({ venue, overlays: overlayOn, chartOutcome, railFilter, relatedMarketId: market ? marketIdentity(market) : "" }),
    write: (next: {
      venue?: "polymarket" | "kalshi";
      overlays?: OverlayToggles;
      chartOutcome?: "yes" | "no";
      railFilter?: string;
      relatedMarketId?: string;
      keepResearching?: boolean;
    }) => {
      if (next.venue === "polymarket" || next.venue === "kalshi") setVenue(next.venue);
      if (next.overlays) setOverlayOn(next.overlays);
      if (next.chartOutcome === "yes" || next.chartOutcome === "no") setChartOutcome(next.chartOutcome);
      if (next.railFilter) setRailFilter(next.railFilter as typeof railFilter);
      if (next.relatedMarketId) {
        const index = venueMarkets.findIndex((row) => {
          const id = String(row.conditionId || row.ticker || row.slug || "");
          return id === next.relatedMarketId || marketIdentity(row) === next.relatedMarketId;
        });
        if (index >= 0) {
          setIndexByVenue((prev) => ({ ...prev, [venue]: index }));
          setSelectedByVenue((prev) => ({ ...prev, [venue]: [index] }));
        }
      }
      if (next.keepResearching && market) {
        setKeptResearchIds((prev) => ({ ...prev, [marketIdentity(market)]: true }));
      }
    },
  });
  const outcomeLabels = outcomeLabelsFor(market);
  const eventTitle = overrideMarket?.eventTitle || selectedEvent?.title || market?.eventTitle || "";
  const sourceTitle = eventTitle || market?.question || "";
  const titleStrike = popupTitleStrike(market as SocialRelatedMarket & Record<string, unknown>) as PopupStrike;
  const titleFilled = Boolean(titleStrike.amount && sourceTitle.includes("__"));
  const displayTitle = titleFilled ? sourceTitle : fillEventTitlePlaceholder(sourceTitle, titleStrike.amount);
  const showTitleStrike = Boolean(titleStrike.amount && !titleFilled && !sourceTitle.includes(titleStrike.amount));
  const canPickEvent = (venueEvents.length > 1 || Boolean(seriesInfo) || Boolean(seriesWindow)) && !overrideMarket;
  const canPickMarket = venueMarkets.length > 1 && !overrideMarket;
  const closeCountdown = marketEnded
    ? "Closed"
    : marketCloseCountdown(market?.closeAt, nowMs, market?.closed === true);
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
  const railResolution = useMemo(() => resolveRailAsset(item, market, lookup), [item, lookup, market]);
  const matchedRailRef = useRef<RailAsset | null>(null);
  if (!seriesWindow && railResolution.status === "resolved" && railResolution.asset) {
    matchedRailRef.current = railResolution.asset;
  }
  if (!seriesWindow && railResolution.status !== "resolved") {
    matchedRailRef.current = null;
  }
  const railAsset =
    seriesWindow && matchedRailRef.current
      ? matchedRailRef.current
      : railResolution.status === "resolved"
        ? railResolution.asset
        : null;
  railAssetIdRef.current = railAsset?.id ?? null;
  const pinnedGroupId = feedGroupId(item);
  const relatedRows = useMemo(() => {
    if (!railAsset) return [];
    return railItems
      .filter((row) => feedGroupId(row) !== pinnedGroupId)
      .filter((row) => {
        const classified = classifyForAsset(row, railAsset.id);
        if (railFilter === "trades") return Boolean(classified.tradeLabel);
        if (railFilter === "views") return Boolean(classified.viewLabel);
        return Boolean(classified.tradeLabel || classified.viewLabel);
      })
      .sort((a, b) => writtenAtMs(b) - writtenAtMs(a));
  }, [pinnedGroupId, railAsset, railFilter, railItems]);
  const canLoadMoreRail =
    relatedRows.length > railVisible || Boolean(railCursor && railPages > 0 && railPages < RAIL_MAX_PAGES);
  const overlays = useChartOverlays({
    market,
    item,
    assetId: linkedAssetId,
    eventTitle,
    contractLabel,
    enabled: overlayOn,
    windowMs: chartWindow,
    compareMarkets,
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
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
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
    const sync = () => {
      const viewport = window.innerWidth;
      if (viewport < 1100) {
        setThesisBeside(false);
        return;
      }
      const pair = Math.min(viewport - 32, 1536);
      const drawer = Math.min(400, pair * 0.36);
      const rail = viewport >= 1024 ? Math.min(340, Math.max(260, pair * 0.19)) : 0;
      const chart = pair - drawer - 12 - rail - 40;
      setThesisBeside(chart >= 420);
    };
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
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

  useLayoutEffect(() => {
    if (!marketMenuOpen) {
      setStrikeMenuOffset(null);
      return;
    }
    const host = titleFilled ? titleBlockRef.current : strikeWrapRef.current;
    const pill = strikePillRef.current;
    const strikeText = pill?.querySelector("[data-popup-title-strike]") || pill?.querySelector("[data-popup-strike-amount]");
    if (!host || !pill || !strikeText) return;
    const hostBox = host.getBoundingClientRect();
    const pillBox = pill.getBoundingClientRect();
    const textBox = strikeText.getBoundingClientRect();
    setStrikeMenuOffset({ left: textBox.left - hostBox.left, top: pillBox.bottom - hostBox.top });
  }, [marketMenuOpen, titleFilled, titleStrike.amount, displayTitle, showTitleStrike]);

  useEffect(() => {
    if (!marketMenuOpen) return;
    titleMenuRef.current
      ?.querySelector('[data-popup-market-picker-list] [aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [marketMenuOpen, strikeMenuOffset]);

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
        setSelectedByVenue({ polymarket: [0], kalshi: [0] });
        setSeriesWindow(null);
        setSeriesPayload(null);
        setSeriesBrowseOpen(false);
        setAwaitingContractPick(false);
        setNextWindow(null);
        setNextLookup("idle");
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
    setPinExpanded(false);
    setRelatedExpandedId(null);
    setNarrowSignalsOpen(false);
  }, [item]);

  useEffect(() => {
    const assetId = railAsset?.id ?? null;
    setRailFilter("all");
    setRailVisible(RAIL_ROW_PAGE);
    setRelatedExpandedId(null);
    if (lookup == null || !assetId) {
      railSeq.current += 1;
      setRailItems([]);
      setRailCursor(null);
      setRailPages(0);
      setRailTrueEmpty(false);
      setRailLoading(false);
      setRailLoadingMore(false);
      setRailError(null);
      return undefined;
    }
    const cached = railFeedCache.get(assetId);
    if (cached) {
      setRailItems(cached.items);
      setRailCursor(cached.cursor);
      setRailPages(cached.pages);
      setRailTrueEmpty(cached.trueEmpty);
      setRailLoading(false);
      setRailError(null);
      return undefined;
    }
    const seq = ++railSeq.current;
    setRailLoading(true);
    setRailError(null);
    setRailItems([]);
    setRailCursor(null);
    setRailPages(0);
    setRailTrueEmpty(false);
    void readRailFeedPage(assetId, null)
      .then((page) => {
        const items = mergeRailItems([], page.results);
        const trueEmpty = items.length === 0 && !page.cursor;
        const next = { items, cursor: page.cursor, pages: 1, trueEmpty };
        railFeedCache.set(assetId, next);
        if (seq !== railSeq.current || railAssetIdRef.current !== assetId) return;
        setRailItems(items);
        setRailCursor(page.cursor);
        setRailPages(1);
        setRailTrueEmpty(trueEmpty);
        setRailLoading(false);
      })
      .catch((error) => {
        if (seq !== railSeq.current || railAssetIdRef.current !== assetId) return;
        setRailLoading(false);
        setRailError(error instanceof Error ? error.message : "Could not load related signals.");
      });
    return () => {
      railSeq.current += 1;
    };
  }, [lookup, railAsset?.id, railRetry]);

  const loadMoreRail = () => {
    const assetId = railAsset?.id ?? null;
    if (!assetId) return;
    if (relatedRows.length > railVisible) {
      setRailVisible((count) => count + RAIL_ROW_PAGE);
      return;
    }
    if (!railCursor || railPages >= RAIL_MAX_PAGES || railLoadingMore) return;
    const seq = railSeq.current;
    const cursor = railCursor;
    setRailLoadingMore(true);
    void readRailFeedPage(assetId, cursor)
      .then((page) => {
        if (seq !== railSeq.current || railAssetIdRef.current !== assetId) return;
        setRailItems((current) => {
          const items = mergeRailItems(current, page.results);
          const pages = railPages + 1;
          const next = { items, cursor: page.cursor, pages, trueEmpty: items.length === 0 && !page.cursor };
          railFeedCache.set(assetId, next);
          return items;
        });
        setRailCursor(page.cursor);
        setRailPages((count) => count + 1);
        setRailVisible((count) => count + RAIL_ROW_PAGE);
        setRailLoadingMore(false);
      })
      .catch((error) => {
        if (seq !== railSeq.current || railAssetIdRef.current !== assetId) return;
        setRailLoadingMore(false);
        setRailError(error instanceof Error ? error.message : "Could not load related signals.");
      });
  };

  const marketKey = market ? marketIdentity(market) : "";
  const marketKeyRef = useRef("");
  marketKeyRef.current = marketKey;
  const marketRef = useRef(market);
  marketRef.current = market;

  useEffect(() => {
    setLiveYes(market?.yesPrice ?? null);
    setChartOutcome("yes");
    setChartWindow(null);
    setNextWindow(null);
    setNextLookup("idle");
    setNextLookupError(null);
  }, [marketKey]);

  useEffect(() => {
    const current = marketRef.current;
    if (!current || !marketKey) return undefined;
    const closeMs = Date.parse(String(current.closeAt || ""));
    const shouldRefresh =
      current.closed === true ||
      current.acceptingOrders === false ||
      (Number.isFinite(closeMs) && closeMs <= nowMs + 15_000);
    if (!shouldRefresh) return undefined;
    const seq = selectionSeq.current;
    const identity = marketKey;
    const params = new URLSearchParams({ venue: current.venue });
    if (current.venue === "kalshi") params.set("ticker", current.ticker || "");
    else params.set("conditionId", current.conditionId || "");
    let cancelled = false;
    void fetch(`/api/social-signals/contract-status?${params}`)
      .then((response) => response.json().then((body) => ({ response, body })))
      .then(({ response, body }) => {
        if (cancelled || seq !== selectionSeq.current || identity !== marketKeyRef.current) return;
        if (!response.ok) return;
        setStatusById((prev) => ({
          ...prev,
          [identity]: {
            tradingStatus: body.tradingStatus ?? current.tradingStatus ?? null,
            closed: body.closed === true || current.closed === true,
            acceptingOrders: body.acceptingOrders,
            openAt: body.openAt || current.openAt || null,
            closeAt: body.closeAt || current.closeAt || null,
            result: body.result || current.result || "",
            resolutionStatus: body.resolutionStatus || current.resolutionStatus || null,
            resolutionConfirmed: body.resolutionConfirmed === true || current.resolutionConfirmed === true,
          },
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [marketKey, nowMs]);

  useEffect(() => {
    if (!marketEnded || !seriesInfo || !market) return undefined;
    const seq = selectionSeq.current;
    const identity = marketKey;
    const params = new URLSearchParams({ venue: seriesInfo.venue });
    if (seriesInfo.seriesId) params.set("seriesId", seriesInfo.seriesId);
    if (seriesInfo.seriesTicker) params.set("seriesTicker", seriesInfo.seriesTicker);
    const eventId = market.eventTicker || market.eventId || selectedEvent?.eventId || "";
    if (eventId) params.set("eventId", eventId);
    setNextLookup("loading");
    setNextLookupError(null);
    let cancelled = false;
    void fetch(`/api/social-signals/series-windows?${params}`)
      .then((response) => response.json().then((body) => ({ response, body })))
      .then(({ response, body }) => {
        if (cancelled || seq !== selectionSeq.current || identity !== marketKeyRef.current) return;
        if (!response.ok || !Array.isArray(body?.windows)) {
          setNextLookup("error");
          setNextLookupError(body?.error || "Could not look up the next market.");
          setNextWindow(null);
          return;
        }
        setSeriesPayload(body as SeriesPayload);
        const found = nextSeriesWindow(body.windows, {
          eventId: selectedEvent?.eventId || market.eventId || market.eventTicker || "",
          startAt: market.openAt || null,
          endAt: market.closeAt || null,
        }) as SeriesWindow | null;
        setNextWindow(found);
        setNextLookup("ready");
      })
      .catch((error) => {
        if (cancelled || seq !== selectionSeq.current || identity !== marketKeyRef.current) return;
        setNextLookup("error");
        setNextLookupError(error instanceof Error ? error.message : "Could not look up the next market.");
        setNextWindow(null);
      });
    return () => {
      cancelled = true;
    };
  }, [marketEnded, marketKey, nextRetry, seriesInfo?.seriesId, seriesInfo?.seriesTicker, seriesInfo?.venue]);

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

  const bumpSelection = () => {
    selectionSeq.current += 1;
  };

  const selectMarket = (index: number) => {
    if (index < 0 || index >= venueMarkets.length) return;
    bumpSelection();
    setOverrideMarket(null);
    setAwaitingContractPick(false);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setIndexByVenue((prev) => ({ ...prev, [venue]: index }));
    setSelectedByVenue((prev) => ({ ...prev, [venue]: [index] }));
  };

  const toggleMarket = (index: number) => {
    if (index < 0 || index >= venueMarkets.length) return;
    const selected = selectedIndexes.includes(index);
    if (selected && selectedIndexes.length === 1) return;
    setOverrideMarket(null);
    setAwaitingContractPick(false);
    setEventMenuOpen(false);
    if (!selected) {
      bumpSelection();
      setIndexByVenue((prev) => ({ ...prev, [venue]: index }));
      setSelectedByVenue((prev) => ({ ...prev, [venue]: [...selectedIndexes, index] }));
      return;
    }
    const next = selectedIndexes.filter((row) => row !== index);
    setSelectedByVenue((prev) => ({ ...prev, [venue]: next }));
    if (index === currentIndex) {
      bumpSelection();
      setIndexByVenue((prev) => ({ ...prev, [venue]: next[next.length - 1] ?? 0 }));
    }
  };

  const selectVenue = (next: Venue) => {
    if (next === "polymarket" && !hasPoly) return;
    if (next === "kalshi" && !hasKalshi) return;
    bumpSelection();
    setOverrideMarket(null);
    setSeriesWindow(null);
    setSeriesBrowseOpen(false);
    setSeriesPayload(null);
    setSeriesError(null);
    setAwaitingContractPick(false);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setVenue(next);
  };

  const selectEvent = (eventId: string) => {
    bumpSelection();
    setOverrideMarket(null);
    setSeriesWindow(null);
    setSeriesBrowseOpen(false);
    setAwaitingContractPick(false);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setEventIdByVenue((prev) => ({ ...prev, [venue]: eventId }));
    setIndexByVenue((prev) => ({ ...prev, [venue]: 0 }));
    setSelectedByVenue((prev) => ({ ...prev, [venue]: [0] }));
  };

  const loadSeriesBrowse = () => {
    if (!seriesInfo) return;
    setSeriesBrowseOpen(true);
    setSeriesLoading(true);
    setSeriesError(null);
    setSeriesPayload(null);
    const seq = selectionSeq.current;
    const params = new URLSearchParams({ venue: seriesInfo.venue });
    if (seriesInfo.seriesId) params.set("seriesId", seriesInfo.seriesId);
    if (seriesInfo.seriesTicker) params.set("seriesTicker", seriesInfo.seriesTicker);
    const eventId = market?.eventTicker || market?.eventId || selectedEvent?.eventId || "";
    if (eventId) params.set("eventId", eventId);
    void fetch(`/api/social-signals/series-windows?${params}`)
      .then((response) => response.json().then((body) => ({ response, body })))
      .then(({ response, body }) => {
        if (seq !== selectionSeq.current) return;
        if (!response.ok || !Array.isArray(body?.windows)) {
          setSeriesError(body?.error || "Series windows unavailable.");
          setSeriesLoading(false);
          return;
        }
        setSeriesPayload(body as SeriesPayload);
        setSeriesLoading(false);
        window.setTimeout(() => {
          titleMenuRef.current?.querySelector("[data-popup-series-panel]")?.scrollIntoView({ block: "nearest" });
        }, 0);
      })
      .catch((error) => {
        if (seq !== selectionSeq.current) return;
        setSeriesError(error instanceof Error ? error.message : "Series windows unavailable.");
        setSeriesLoading(false);
      });
  };

  const selectSeriesWindow = (window: SeriesWindow) => {
    bumpSelection();
    setSeriesWindow(window);
    setAwaitingContractPick(false);
    setEventMenuOpen(false);
    setMarketMenuOpen(false);
    setSeriesBrowseOpen(false);
    setIndexByVenue((prev) => ({ ...prev, [venue]: 0 }));
    setSelectedByVenue((prev) => ({ ...prev, [venue]: [0] }));
    if (window.markets.length > 1) {
      const equivalent = market ? equivalentSeriesContract(market, window.markets) : null;
      if (!equivalent) {
        setAwaitingContractPick(true);
        setMarketMenuOpen(true);
        return;
      }
      const index = window.markets.findIndex((row) => marketIdentity(row) === marketIdentity(equivalent as SocialRelatedMarket));
      const nextIndex = Math.max(0, index);
      setIndexByVenue((prev) => ({ ...prev, [venue]: nextIndex }));
      setSelectedByVenue((prev) => ({ ...prev, [venue]: [nextIndex] }));
    }
  };

  const openNextMarket = () => {
    if (!nextWindow) return;
    const equivalent = market ? equivalentSeriesContract(market, nextWindow.markets) : null;
    bumpSelection();
    setSeriesWindow(nextWindow);
    setEventMenuOpen(false);
    setSeriesBrowseOpen(false);
    if (!equivalent) {
      setAwaitingContractPick(true);
      setMarketMenuOpen(true);
      setIndexByVenue((prev) => ({ ...prev, [venue]: 0 }));
      setSelectedByVenue((prev) => ({ ...prev, [venue]: [0] }));
      return;
    }
    const index = nextWindow.markets.findIndex(
      (row) => marketIdentity(row) === marketIdentity(equivalent as SocialRelatedMarket),
    );
    const nextIndex = Math.max(0, index);
    setAwaitingContractPick(false);
    setMarketMenuOpen(false);
    setIndexByVenue((prev) => ({ ...prev, [venue]: nextIndex }));
    setSelectedByVenue((prev) => ({ ...prev, [venue]: [nextIndex] }));
  };

  const loadSimilarIntoPopup = (next: SocialRelatedMarket) => {
    bumpSelection();
    setSeriesWindow(null);
    setAwaitingContractPick(false);
    setOverrideMarket(next);
    setVenue(next.venue);
    const groups = next.venue === "polymarket" ? groupedEvents.polymarket : groupedEvents.kalshi;
    for (const group of groups) {
      const found = group.markets.findIndex((row) => marketIdentity(row) === marketIdentity(next));
      if (found >= 0) {
        setEventIdByVenue((prev) => ({ ...prev, [next.venue]: group.eventId }));
        setIndexByVenue((prev) => ({ ...prev, [next.venue]: found }));
        setSelectedByVenue((prev) => ({ ...prev, [next.venue]: [found] }));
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

  const relatedPanel = () => (
    <RelatedSignalsPanel
      asset={railAsset}
      status={lookup == null ? "none" : railAsset ? "resolved" : railResolution.status}
      filter={railFilter}
      onFilter={(next) => {
        setRailFilter(next);
        setRailVisible(RAIL_ROW_PAGE);
        setRelatedExpandedId(null);
      }}
      items={relatedRows}
      visibleCount={railVisible}
      expandedId={relatedExpandedId}
      onToggleRow={(id) => setRelatedExpandedId((current) => (current === id ? null : id))}
      loading={railLoading}
      loadingMore={railLoadingMore}
      error={railError}
      trueEmpty={railTrueEmpty}
      canLoadMore={canLoadMoreRail}
      onLoadMore={loadMoreRail}
      onRetry={() => {
        if (railAsset?.id) railFeedCache.delete(railAsset.id);
        setRailRetry((count) => count + 1);
      }}
    />
  );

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
            "relative flex h-full max-h-full min-h-0 flex-col overflow-x-hidden overflow-y-auto rounded-[22px] border border-[#e4ddd4] bg-[#f7f4ef] p-4 text-[#1c1916] shadow-2xl dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8] sm:p-5 lg:flex-row lg:overflow-hidden lg:p-0",
            thesisOpen && thesisBeside ? "min-w-0 flex-1" : "w-full",
          )}
          data-popup-card=""
        >
          {lookup == null ? (
            <PopupCardSkeleton text={text} />
          ) : (
          <>
          <aside
            className="hidden min-h-0 w-[clamp(260px,19%,340px)] shrink-0 flex-col border-r border-[#e4ddd4] bg-white p-4 text-[#17212E] lg:flex dark:border-[#2c2824] dark:bg-[#0B0A09] dark:text-[#E6EDF5]"
            style={{ backgroundColor: railDark ? "#0B0A09" : "#FFFFFF" }}
            data-popup-rail=""
          >
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-fit items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8] dark:hover:bg-[#2a2520]"
              data-popup-back=""
            >
              Back
            </button>
            <div className="mt-3 min-h-0 max-h-[58%] shrink overflow-y-auto overflow-x-hidden overscroll-contain" data-popup-pin-scroll="">
              <PinnedSignalCard
                item={item}
                assetId={railAsset?.id ?? null}
                expanded={pinExpanded}
                onToggle={() => setPinExpanded((open) => !open)}
              />
            </div>
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto overflow-x-hidden" data-popup-rail-scroll="">
              {relatedPanel()}
            </div>
          </aside>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:p-5">
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] lg:hidden dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8] dark:hover:bg-[#2a2520]"
              data-popup-back=""
            >
              Back
            </button>
            {hasPoly || hasKalshi ? (
              <div
                className="order-3 flex w-full justify-center lg:absolute lg:left-1/2 lg:top-1/2 lg:order-none lg:w-auto lg:-translate-x-1/2 lg:-translate-y-1/2"
              >
              <div
                className="inline-flex rounded-full border border-[#c4b8aa] bg-white p-0.5 shadow-sm dark:border-[#3a342e] dark:bg-[#1c1916] dark:shadow-none"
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
              </div>
            ) : (
              <div className="flex-1" />
            )}
            {thesisOpen ? null : (
            <button
              ref={thesisButtonRef}
              type="button"
              className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-[#eae8e6] px-3.5 text-[13px] font-medium text-[#0f0f0f] hover:bg-[#e2e0de] dark:bg-[#2a2622] dark:text-[#f4efe8] dark:hover:bg-[#322e2a]"
              data-popup-view-thesis=""
              onClick={() => setThesisOpen(true)}
            >
              Asset research
              <ArrowRight className="size-3.5" aria-hidden />
            </button>
            )}
          </div>

          <div
            className="mt-3 flex min-w-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden"
            data-popup-body=""
          >
          <div className="mb-3 max-h-[40vh] min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain lg:hidden" data-popup-pin-narrow="" data-popup-pin-scroll="">
            <PinnedSignalCard
              item={item}
              assetId={railAsset?.id ?? null}
              expanded={pinExpanded}
              onToggle={() => setPinExpanded((open) => !open)}
            />
          </div>
          <div className="flex min-w-0 flex-col px-4 sm:px-12 lg:min-h-0 lg:flex-1 lg:px-0" data-popup-central="">
          {awaitingContractPick ? (
            <div className="mt-1 flex min-w-0 flex-col" data-popup-market="" data-popup-awaiting-contract="true" data-popup-event-id={selectedEvent?.eventId || ""}>
              <p className="text-[14px] font-medium text-[#1c1916] dark:text-[#f4efe8]" data-popup-event-title="">
                {selectedEvent?.title || "Choose a contract"}
              </p>
              <p className="mt-2 text-[12px] text-[#5c554c] dark:text-[#c8c0b6]">Choose a contract</p>
              <ul className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] py-1 dark:border-[#3a342e] dark:bg-[#1c1916]" data-popup-market-picker-list="">
                {venueMarkets.map((row, index) => (
                  <li key={marketIdentity(row) || String(index)}>
                    <button
                      type="button"
                      className="flex w-full px-3 py-1.5 text-left text-[12px] text-[#3f3832] hover:bg-[#efe8df] dark:text-[#d8d0c6] dark:hover:bg-[#221e1a]"
                      onClick={() => selectMarket(index)}
                      data-popup-market-option={String(index)}
                    >
                      {marketMenuLabel(row).amount || row.question}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : market ? (
            <div
              className="mt-1 flex min-w-0 flex-col lg:min-h-0 lg:flex-1"
              data-popup-market=""
              data-venue={market.venue}
              data-popup-event-id={selectedEvent?.eventId || market.eventId || ""}
              data-popup-contract={market.venue === "kalshi" ? market.ticker || "" : market.conditionId || ""}
            >
              <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1.5" ref={titleMenuRef}>
                <div className="relative flex min-w-0 flex-1 items-center gap-2" ref={titleBlockRef}>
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
                      {displayTitle.split("__").map((raw, index, parts) => {
                        const withoutLead = index > 0 ? raw.replace(/^_+/, "") : raw;
                        const part = index < parts.length - 1 ? withoutLead.replace(/_+$/, "") : withoutLead;
                        return (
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
                                <span className="relative inline-flex align-middle">
                                  <button
                                    ref={strikePillRef}
                                    type="button"
                                    className="inline-flex items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] py-0.5 pl-2 pr-3 hover:bg-[#e4d3bf] dark:border-[#3a342e] dark:bg-[#221e1a] dark:hover:bg-[#322c27]"
                                    aria-expanded={marketMenuOpen}
                                    aria-haspopup="listbox"
                                    data-popup-strike-toggle=""
                                    data-popup-strike-pill=""
                                    onClick={() => {
                                      setEventMenuOpen(false);
                                      setMarketMenuOpen((open) => !open);
                                    }}
                                  >
                                    <PopupStrikeMark strike={titleStrike} />
                                    {selectedIndexes.length > 1 ? (
                                      <span className="ml-1 text-[11px] font-medium" data-popup-selected-extra="">
                                        +{selectedIndexes.length - 1}
                                      </span>
                                    ) : null}
                                  </button>
                                </span>
                              ) : (
                                <PopupStrikeMark strike={titleStrike} />
                              )
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="line-clamp-2 min-w-0 text-[14px] font-medium text-[#1c1916] dark:text-[#f4efe8]" data-popup-event-title="">
                      {displayTitle}
                    </p>
                  )}
                  {eventMenuOpen ? (
                    <ul
                      role="listbox"
                      className="absolute left-0 z-20 mt-1 max-h-[28rem] w-[min(28rem,70vw)] overflow-y-auto rounded-xl border border-[#ddd4c8] bg-[#f7f4ef] py-1 shadow-lg dark:border-[#3a342e] dark:bg-[#1c1916]"
                      data-popup-event-picker-list=""
                    >
                      {venueEvents.map((group) => {
                        const active = !seriesWindow && group.eventId === selectedEvent?.eventId;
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
                      {seriesInfo ? (
                        <li className="border-t border-[#ddd4c8] dark:border-[#3a342e]">
                          <button
                            type="button"
                            className="flex w-full px-3 py-1.5 text-left text-[12px] font-medium text-[#1c1916] hover:bg-[#efe8df] dark:text-[#f4efe8] dark:hover:bg-[#221e1a]"
                            onClick={() => loadSeriesBrowse()}
                            data-popup-series-explore=""
                          >
                            Explore series
                          </button>
                          {seriesBrowseOpen ? (
                            <div className="px-3 pb-2" data-popup-series-panel="">
                              {seriesLoading ? <p className="py-1 text-[11px] text-[#6f675e]">Loading series…</p> : null}
                              {seriesError ? (
                                <button type="button" className="py-1 text-[11px] underline" onClick={() => loadSeriesBrowse()} data-popup-series-retry="">
                                  Retry
                                </button>
                              ) : null}
                              {seriesPayload && seriesPayload.venue === venue ? (
                                <>
                                  <p className="text-[11px] font-medium text-[#1c1916] dark:text-[#f4efe8]" data-popup-series-family="">
                                    {seriesPayload.series.title || seriesInfo.title}
                                  </p>
                                  <p className="text-[11px] text-[#6f675e] dark:text-[#9a9288]" data-popup-series-cadence="">
                                    {seriesCadenceLabel(seriesPayload.series.frequency || seriesPayload.series.recurrence || seriesInfo.frequency) ||
                                      seriesPayload.series.frequency ||
                                      seriesPayload.series.recurrence ||
                                      "Cadence unavailable"}
                                  </p>
                                  <ul className="mt-1 max-h-36 overflow-y-auto" data-popup-series-windows="">
                                    {seriesPayload.windows.map((window) => (
                                      <li key={window.eventId}>
                                        <button
                                          type="button"
                                          className="flex w-full flex-col px-1 py-1 text-left text-[11px] text-[#3f3832] hover:bg-[#efe8df] dark:text-[#d8d0c6] dark:hover:bg-[#221e1a]"
                                          onClick={() => selectSeriesWindow(window)}
                                          data-popup-series-window={window.eventId}
                                          data-popup-series-window-status={window.status || ""}
                                        >
                                          <span>
                                            {formatWindowStamp(window.startAt)} – {formatWindowStamp(window.endAt)}
                                          </span>
                                          <span className="capitalize text-[#6f675e]">{window.status}</span>
                                        </button>
                                      </li>
                                    ))}
                                  </ul>
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                  {titleFilled && marketMenuOpen && strikeMenuOffset ? (
                    <StrikeMarketMenu
                      markets={venueMarkets}
                      selectedIndexes={selectedIndexes}
                      onSelect={toggleMarket}
                      left={strikeMenuOffset.left}
                      top={strikeMenuOffset.top}
                    />
                  ) : null}
                  {showTitleStrike ? (
                    canPickMarket ? (
                      <span className="relative inline-flex shrink-0" ref={strikeWrapRef}>
                        <button
                          ref={strikePillRef}
                          type="button"
                          className="inline-flex items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] py-0.5 pl-2 pr-3 hover:bg-[#e4d3bf] dark:border-[#3a342e] dark:bg-[#221e1a] dark:hover:bg-[#322c27]"
                          aria-expanded={marketMenuOpen}
                          aria-haspopup="listbox"
                          data-popup-strike-toggle=""
                          data-popup-strike-pill=""
                          onClick={() => {
                            setEventMenuOpen(false);
                            setMarketMenuOpen((open) => !open);
                          }}
                        >
                          <PopupStrikeMark strike={titleStrike} beside />
                          {selectedIndexes.length > 1 ? (
                            <span className="ml-1 text-[11px] font-medium" data-popup-selected-extra="">
                              +{selectedIndexes.length - 1}
                            </span>
                          ) : null}
                        </button>
                        {marketMenuOpen && strikeMenuOffset ? (
                          <StrikeMarketMenu
                            markets={venueMarkets}
                            selectedIndexes={selectedIndexes}
                            onSelect={toggleMarket}
                            left={strikeMenuOffset.left}
                            top={strikeMenuOffset.top}
                          />
                        ) : null}
                      </span>
                    ) : (
                      <PopupStrikeMark strike={titleStrike} beside />
                    )
                  ) : null}
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2" data-popup-title-controls="">
                  <div className="flex items-center gap-1.5" data-popup-overlay-chips="">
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
                  <div className="flex shrink-0 items-center gap-1.5" data-popup-outcome-switch="">
                    <span className={cn("text-[12px] font-medium", chartOutcome === "yes" ? "text-[#1c1916] dark:text-[#f4efe8]" : "text-[#6f675e] dark:text-[#9a9288]")}>
                      {outcomeLabels.yes}
                    </span>
                    <Switch
                      checked={chartOutcome === "no"}
                      onCheckedChange={(checked) => setChartOutcome(checked ? "no" : "yes")}
                      aria-label={chartOutcome === "no" ? `Showing ${outcomeLabels.no}` : `Showing ${outcomeLabels.yes}`}
                      className="h-5 w-9 border-0 data-[state=checked]:bg-[#1c1916] data-[state=unchecked]:bg-[#ddd4c8] dark:data-[state=checked]:bg-[#f4efe8] dark:data-[state=unchecked]:bg-[#3a342e] [&>span]:size-4 [&>span]:bg-white [&>span]:data-[state=checked]:translate-x-4 dark:[&>span]:bg-[#161310]"
                      data-popup-outcome={chartOutcome}
                    />
                    <span className={cn("text-[12px] font-medium", chartOutcome === "no" ? "text-[#1c1916] dark:text-[#f4efe8]" : "text-[#6f675e] dark:text-[#9a9288]")}>
                      {outcomeLabels.no}
                    </span>
                  </div>
                </div>
              </div>
              {marketEnded && !keptResearch ? (
                <div className="mb-2 rounded-lg border border-[#ddd4c8] bg-[#efe8df] px-3 py-2 text-[12px] text-[#1c1916] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8]" data-popup-ended-banner="">
                  <p data-popup-ended-copy="">This market has ended.</p>
                  {lifecycle?.awaitingResolution ? (
                    <p className="mt-0.5 text-[11px] text-[#5c554c] dark:text-[#c8c0b6]" data-popup-awaiting="">
                      Awaiting resolution
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="text-[11px] font-medium underline-offset-2 hover:underline"
                      data-popup-keep-researching=""
                      onClick={() => {
                        if (!market) return;
                        setKeptResearchIds((prev) => ({ ...prev, [marketIdentity(market)]: true }));
                      }}
                    >
                      Keep researching this market
                    </button>
                    {seriesInfo && nextLookup === "loading" ? (
                      <span className="text-[11px] text-[#5c554c] dark:text-[#c8c0b6]" data-popup-next-loading="">
                        Looking up the next market…
                      </span>
                    ) : null}
                    {seriesInfo && nextLookup === "ready" && nextWindow ? (
                      <button
                        type="button"
                        className="text-[11px] font-medium underline-offset-2 hover:underline"
                        data-popup-next-market=""
                        data-popup-next-status={nextWindow.status || ""}
                        onClick={() => openNextMarket()}
                      >
                        {nextMarketActionLabel(
                          seriesPayload?.series.frequency || seriesPayload?.series.recurrence || seriesInfo.frequency,
                          nextWindow,
                          { startAt: market.openAt, endAt: market.closeAt },
                        )}
                        {nextWindow.status === "upcoming" ? " · Upcoming" : ""}
                      </button>
                    ) : null}
                    {seriesInfo && nextLookup === "ready" && !nextWindow ? (
                      <span className="text-[11px]" data-popup-no-next="">
                        No next market listed yet
                      </span>
                    ) : null}
                    {seriesInfo && nextLookup === "error" ? (
                      <button
                        type="button"
                        className="text-[11px] font-medium underline-offset-2 hover:underline"
                        data-popup-next-retry=""
                        onClick={() => setNextRetry((count) => count + 1)}
                      >
                        Retry
                      </button>
                    ) : null}
                  </div>
                  {nextLookupError ? <p className="mt-1 text-[11px] text-[#5c554c]">{nextLookupError}</p> : null}
                </div>
              ) : null}
              {marketEnded && keptResearch ? (
                <p className="mb-2 text-[11px] font-medium text-[#5c554c] dark:text-[#c8c0b6]" data-popup-ended-status="">
                  Ended
                  {lifecycle?.awaitingResolution ? " · Awaiting resolution" : ""}
                </p>
              ) : null}
              {lifecycle?.phase === "upcoming" ? (
                <p className="mb-2 text-[11px] font-medium text-[#5c554c] dark:text-[#c8c0b6]" data-popup-upcoming="">
                  Upcoming
                </p>
              ) : null}
              <p className="mb-2 flex items-baseline justify-between gap-3 text-[12px] text-[#5c554c] dark:text-[#c8c0b6]">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate" data-popup-contract-label="" data-popup-countdown="" key={marketIdentity(market)}>
                    {closeCountdown}
                  </span>
                  <span className="shrink-0 tabular-nums" data-popup-close-date="">
                    {formatClose(market.closeAt)}
                  </span>
                </span>
              </p>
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
              <div className="flex min-h-[16rem] items-stretch gap-2 lg:min-h-0 lg:flex-1">
                <div
                  className="relative min-h-[16rem] min-w-0 flex-1 self-stretch lg:min-h-[12rem]"
                  data-popup-chart-host=""
                  data-popup-chart-instance={chartInstanceRef.current.id}
                >
                  <SignalMarketLiveChart
                    key={`${marketIdentity(market)}:${chartOutcome}`}
                    market={market}
                    compareMarkets={compareMarkets}
                    outcome={chartOutcome}
                    liveEnabled={!marketEnded && lifecycle?.phase !== "upcoming"}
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
              <div className="mt-3 grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3" data-popup-stats="">
                <div className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]">
                  <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">{outcomeLabels.yes} / {outcomeLabels.no}</p>
                  <p className="mt-0.5 text-[13px] font-medium tabular-nums">
                    {formatPrice(yesPrice)} / {formatPrice(noPrice)}
                  </p>
                </div>
                <div className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]">
                  <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">Volume</p>
                  <p className="mt-0.5 text-[13px] font-medium tabular-nums">{formatVolume(market.volume)}</p>
                </div>
                <div className="rounded-lg bg-[#efe8df] px-3 py-2 dark:bg-[#1c1916]" data-popup-stat="volume-liquidity">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">Volume 24hrs</p>
                    <p className="text-[13px] font-medium tabular-nums">{formatVolume(market.volume24h)}</p>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <p className="text-[10px] uppercase tracking-wide text-[#6f675e] dark:text-[#9a9288]">Liquidity</p>
                    <p className="text-[13px] font-medium tabular-nums">{formatVolume(market.liquidity)}</p>
                  </div>
                </div>
              </div>
            </div>
          ) : lookup != null ? (
            <p className="mt-4 text-[12px] text-[#6f675e] dark:text-[#9a9288]" data-popup-no-market="">
              {lookupError || "No related market for this signal."}
            </p>
          ) : null}
          <div className="mt-3 min-w-0 lg:hidden" data-popup-more-signals="">
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg border border-[#e4ddd4] bg-white px-3 py-2 text-left text-[12px] font-medium text-[#17212E] dark:border-[#2c2824] dark:bg-[#0B0A09] dark:text-[#E6EDF5]"
              aria-expanded={narrowSignalsOpen}
              onClick={() => setNarrowSignalsOpen((open) => !open)}
              data-popup-more-signals-toggle=""
            >
              More {assetLabel(railAsset) || "asset"} signals
            </button>
            {narrowSignalsOpen ? (
              <div className="mt-2 min-w-0 overflow-x-hidden rounded-lg bg-white p-4 text-[#17212E] dark:bg-[#0B0A09] dark:text-[#E6EDF5]" style={{ backgroundColor: railDark ? "#0B0A09" : "#FFFFFF" }} data-popup-more-signals-panel="">
                {relatedPanel()}
              </div>
            ) : null}
          </div>
          </div>
          </div>

          <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2 border-t border-[#e4ddd4] pt-3 dark:border-[#2c2824]" data-popup-trader-row="">
            <div className="flex min-w-0 items-center gap-2" data-popup-trader="">
              <div className="size-12 shrink-0 overflow-hidden rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]" data-popup-trader-avatar="">
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} alt="" className="size-full object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-[12px] font-semibold uppercase text-[#6f675e] dark:text-[#b7b0a6]">
                    {String(traderName).slice(0, 2)}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold leading-4" data-popup-trader-name="">{traderName}</p>
                {handle ? (
                  <p className="truncate text-[12px] leading-4 text-[#6f675e] dark:text-[#9a9288]" data-popup-trader-handle="">
                    {handle}
                  </p>
                ) : null}
                {item.trader?.id ? (
                  <button
                    type="button"
                    className="block text-[11px] font-medium leading-4 text-[#5c554c] underline-offset-2 hover:underline dark:text-[#c8c0b6]"
                    onClick={() => setAboutOpen(true)}
                    data-about-trader=""
                  >
                    Trader Stats
                  </button>
                ) : null}
              </div>
            </div>
            {ticker ? (
              <span
                className="ml-4 inline-flex h-6 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 font-mono text-[10px] text-[#5c554c] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#c8c0b6]"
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
