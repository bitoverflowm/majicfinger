"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { sourceText } from "@/lib/centaur/sourceText";
import { PostContext } from "@/components/socialSignals/PostContext";
import { actionPriceLabel, finiteNumber, priceQualifier } from "@/lib/socialSignals/enrichment";
import { cn } from "@/lib/utils";
import { formatAge } from "@/components/warRoom/format";
import { NumberTicker } from "@/components/motion/number-ticker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InspectTraderDialog } from "@/components/socialSignals/InspectTraderDialog";

export type FeedAsset = {
  id?: number;
  name?: string;
  symbol?: string;
  slug?: string | null;
  logoUrl?: string | null;
  assetClass?: string | null;
  resolvedAssetClass?: string | null;
  className?: string | null;
};

export type FeedEvent = {
  id?: number;
  type?: string;
  direction?: string;
  price?: number | null;
  priceStatus?: string | null;
  quoteSymbol?: string | null;
  assumed?: boolean;
  retrospective?: boolean;
  positionId?: number;
  traderId?: number;
  assetId?: number;
  asset?: FeedAsset | null;
  /** Curated feed event time. Distinct from the group's writtenAt post time. */
  timeOfEvent?: string | null;
};

export type FeedView = {
  id?: number;
  direction?: string;
  traderId?: number;
  assetId?: number;
  asset?: FeedAsset | null;
};

export type FeedItem = {
  id?: string;
  writtenAt?: string;
  trader?: { id?: number; name?: string; slug?: string; avatarUrl?: string | null } | null;
  source?: {
    platform?: string;
    url?: string | null;
    text?: string | null;
    identity?: {
      displayName?: string;
      handle?: string;
      avatarUrl?: string | null;
      profileUrl?: string | null;
    } | null;
    attachments?: Array<{ type?: string | null; url?: string | null }> | null;
    x?: {
      urls?: Array<{
        url?: string | null;
        displayUrl?: string | null;
        attachmentUrls?: string[] | null;
      }> | null;
      quote?: {
        status?: string | null;
        tweetId?: string | null;
        url?: string | null;
        post?: {
          tweetId?: string | null;
          url?: string | null;
          writtenAt?: string | null;
          text?: string | null;
          identity?: {
            displayName?: string | null;
            handle?: string | null;
          } | null;
        } | null;
      } | null;
      replyTo?: {
        tweetId?: string | null;
        userId?: string | null;
        handle?: string | null;
      } | null;
    } | null;
  } | null;
  events?: FeedEvent[];
  views?: FeedView[];
};

export type PositionEnrichment = {
  positionId: number;
  open?: boolean;
  openPrice?: number | null;
  currentPrice?: number | null;
  currentReturnPercentage?: number | null;
  return30d?: number | null;
  quoteSymbol?: string | null;
};

export type TraderEnrichment = {
  rank?: number | null;
  scoredPositionsCount?: number | null;
  averageReturnPercentage?: number | null;
  medianReturnPercentage?: number | null;
  winRatePercentage?: number | null;
  sharpeRatio?: number | null;
};

export type AssetRankEnrichment = {
  rank?: number | null;
  metricValue?: number | null;
  scoredPositionsCount?: number | null;
};

export type SignalEnrichment = {
  positions: Record<string, PositionEnrichment>;
  traders: Record<string, TraderEnrichment>;
  assets: Record<string, Record<string, AssetRankEnrichment>>;
};

type SourceKind = "x" | "telegram" | "other";

const animatedNumbers = new Set<string>();

function sourceKind(platform?: string | null): SourceKind {
  const p = String(platform || "")
    .trim()
    .toUpperCase();
  if (p === "X" || p === "TWITTER") return "x";
  if (p === "TELEGRAM") return "telegram";
  return "other";
}

function platformLabel(platform?: string | null) {
  const kind = sourceKind(platform);
  if (kind === "x") return "X";
  if (kind === "telegram") return "Telegram";
  const raw = String(platform || "").trim();
  return raw || "Source";
}

function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <path
        className="fill-[#f7f4ef] dark:fill-[#1c1916]"
        d="M5.4 11.7 16.9 7.3c.5-.2 1 .1.8.9l-2 9.2c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9Z"
      />
    </svg>
  );
}

function formatPriceNumber(value: number) {
  const abs = Math.abs(value);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: abs >= 1 ? 2 : 0,
    maximumFractionDigits: digits,
  }).format(value);
}

function formatSignedPercent(value: number) {
  const abs = Math.abs(value);
  const digits = abs > 0 && abs < 1 ? 2 : abs >= 10 ? 0 : 1;
  const factor = 10 ** digits;
  let rounded = Math.round(value * factor) / factor;
  if (rounded === 0 && value !== 0) rounded = value > 0 ? 1 / factor : -1 / factor;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}`;
}

function quotePrefix(quote?: string | null) {
  const quoteSymbol = String(quote || "")
    .trim()
    .toUpperCase();
  if (quoteSymbol === "USD" || quoteSymbol === "USDT" || quoteSymbol === "USDC") return "$";
  return "";
}

function quoteSuffix(quote?: string | null) {
  const quoteSymbol = String(quote || "")
    .trim()
    .toUpperCase();
  if (!quoteSymbol || quoteSymbol === "USD" || quoteSymbol === "USDT" || quoteSymbol === "USDC") return "";
  return ` ${quoteSymbol}`;
}

function formatMoney(value: number, quote?: string | null) {
  return `${quotePrefix(quote)}${formatPriceNumber(value)}${quoteSuffix(quote)}`;
}

function markForEvent(event: FeedEvent, enrichment: SignalEnrichment | null) {
  const positionId = Number(event.positionId);
  if (!Number.isSafeInteger(positionId) || positionId <= 0) return null;
  return enrichment?.positions?.[positionId] || enrichment?.positions?.[String(positionId)] || null;
}

function eventVerb(type?: string | null) {
  const kind = String(type || "")
    .trim()
    .toLowerCase();
  if (kind === "open") return "Opened";
  if (kind === "increase" || kind === "add") return "Added";
  if (kind === "decrease" || kind === "trim") return "Trimmed";
  if (kind === "close") return "Closed";
  return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : "Traded";
}

function eventHeadline(event: FeedEvent) {
  const side = String(event.direction || "")
    .trim()
    .toLowerCase();
  const verb = eventVerb(event.type);
  if (side === "long" || side === "short") return `${verb} ${side}`;
  return verb;
}

function OnceNumber({
  animationKey,
  value,
  format,
  suffix,
  animate,
}: {
  animationKey: string;
  value: number;
  format: (value: number) => string;
  suffix?: string;
  animate: boolean;
}) {
  const [useTicker] = useState(() => animate && !animatedNumbers.has(animationKey));
  const [settled, setSettled] = useState(!useTicker);
  useEffect(() => {
    animatedNumbers.add(animationKey);
    if (!useTicker) return undefined;
    const timer = window.setTimeout(() => setSettled(true), 700);
    return () => window.clearTimeout(timer);
  }, [animationKey, useTicker]);
  if (settled) {
    return (
      <span className="tabular-nums">
        {format(value)}
        {suffix || ""}
      </span>
    );
  }
  return (
    <NumberTicker value={value} format={format} suffix={suffix} startOnView={false} duration={0.55} />
  );
}

type SignalChip = {
  key: string;
  direction?: string | null;
  asset?: FeedAsset | null;
};

function signalSide(direction?: string | null) {
  const side = String(direction || "")
    .trim()
    .toLowerCase();
  return side === "long" || side === "short" ? side : null;
}

function signalChips(events: FeedEvent[], views: FeedView[]): SignalChip[] {
  const chips: SignalChip[] = [];
  const seen = new Set<string>();
  const add = (key: string, direction?: string | null, asset?: FeedAsset | null) => {
    const side = signalSide(direction);
    const symbol = String(asset?.symbol || "").trim();
    if (!side && !symbol) return;
    const dedupe = `${side || ""}|${symbol.toUpperCase()}`;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    chips.push({ key, direction, asset });
  };
  events.forEach((event, index) => {
    add(`e-${event.id ?? `${event.asset?.symbol || "asset"}-${index}`}`, event.direction, event.asset);
  });
  views.forEach((view, index) => {
    add(`v-${view.id ?? `${view.asset?.symbol || "asset"}-${index}`}`, view.direction, view.asset);
  });
  return chips;
}

function AssetLogo({ logoUrl }: { logoUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      className="size-3.5 shrink-0 rounded-full object-cover"
      onError={() => setFailed(true)}
    />
  );
}

function SignalChipGroup({ chip }: { chip: SignalChip }) {
  const side = signalSide(chip.direction);
  const symbol = String(chip.asset?.symbol || "").trim();
  return (
    <span className="inline-flex shrink-0 items-center gap-1" data-signal-chip-group={chip.key}>
      {side ? (
        <span
          data-trade-direction={side}
          className={cn(
            "inline-flex h-6 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-semibold",
            side === "long"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
          )}
        >
          {side === "long" ? "Long" : "Short"}
          {side === "long" ? (
            <ArrowUpRight className="size-3" aria-hidden />
          ) : (
            <ArrowDownRight className="size-3" aria-hidden />
          )}
        </span>
      ) : null}
      {symbol ? (
        <span
          data-trade-asset={symbol}
          className="inline-flex h-6 items-center gap-1 rounded-full bg-[#efe8df] px-1.5 text-[11px] font-semibold text-[#1c1916] dark:bg-[#24201c] dark:text-[#f4efe8]"
        >
          <AssetLogo logoUrl={chip.asset?.logoUrl} />
          {symbol}
        </span>
      ) : null}
    </span>
  );
}

function SignalTopPills({ chips, onMore }: { chips: SignalChip[]; onMore: () => void }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(chips.length);
  const [moreFits, setMoreFits] = useState(false);

  useLayoutEffect(() => {
    const host = hostRef.current;
    const measure = measureRef.current;
    if (!host || !measure) return undefined;
    const fit = () => {
      const available = host.clientWidth;
      const groups = [...measure.querySelectorAll<HTMLElement>("[data-signal-chip-group]")];
      const more = measure.querySelector<HTMLElement>("[data-more-measure]");
      const gap = 4;
      const widths = groups.map((group) => group.getBoundingClientRect().width);
      const moreWidth = more?.getBoundingClientRect().width ?? 52;
      const allWidth = widths.reduce((sum, width, index) => sum + width + (index ? gap : 0), 0);
      if (allWidth <= available + 0.5) {
        setVisibleCount((current) => (current === chips.length ? current : chips.length));
        setMoreFits(false);
        return;
      }
      const fitCount = (reserveMore: boolean) => {
        let used = 0;
        let next = 0;
        for (let i = 0; i < widths.length; i += 1) {
          const trial = used + (next ? gap : 0) + widths[i];
          const remaining = chips.length - (i + 1);
          const reserve = reserveMore && remaining > 0 ? gap + moreWidth : 0;
          if (trial + reserve > available + 0.5) break;
          used = trial;
          next = i + 1;
        }
        return { next, used };
      };
      const withMore = fitCount(true);
      const withoutMore = withMore.next > 0 ? withMore : fitCount(false);
      let next = withoutMore.next;
      let used = withoutMore.used;
      if (next === 0 && widths[0] != null && widths[0] <= available + 0.5) {
        next = 1;
        used = widths[0];
      }
      const hiddenAfter = chips.length - next;
      const canShowMore = hiddenAfter > 0 && used + gap + moreWidth <= available + 0.5;
      setVisibleCount((current) => (current === next ? current : next));
      setMoreFits((current) => (current === canShowMore ? current : canShowMore));
    };
    fit();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    observer?.observe(host);
    observer?.observe(measure);
    return () => observer?.disconnect();
  }, [chips]);

  if (!chips.length) return <div className="min-w-0 flex-1" />;

  const hidden = Math.max(0, chips.length - visibleCount);

  return (
    <div ref={hostRef} className="relative ml-auto min-w-0 flex-1" data-signal-top-pills="">
      <div
        ref={measureRef}
        className="pointer-events-none absolute right-0 top-0 flex items-center gap-1 opacity-0"
        aria-hidden
      >
        {chips.map((chip) => (
          <SignalChipGroup key={`measure-${chip.key}`} chip={chip} />
        ))}
        <span className="shrink-0 text-[11px]" data-more-measure="">
          {`+${Math.max(1, chips.length - 1)} more`}
        </span>
      </div>
      <div className="flex items-center justify-end gap-1 overflow-hidden">
        {chips.slice(0, visibleCount).map((chip) => (
          <SignalChipGroup key={chip.key} chip={chip} />
        ))}
        {hidden > 0 && moreFits ? (
          <button
            type="button"
            className="shrink-0 text-[11px] text-[#6f675e] hover:text-[#1c1916] dark:text-[#9a9288] dark:hover:text-[#f4efe8]"
            onClick={onMore}
            data-more-events=""
          >
            {`+${hidden} more`}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function TradeLine({
  event,
  mark,
  enriching,
  messageId,
  animateNumbers,
}: {
  event: FeedEvent;
  mark: PositionEnrichment | null;
  enriching: boolean;
  messageId: string;
  animateNumbers: boolean;
}) {
  const symbol = String(event.asset?.symbol || "").trim();
  const price = finiteNumber(event.price);
  const priceLabel = actionPriceLabel(event.type);
  const qualifier = priceQualifier(event);
  const quote = event.quoteSymbol || mark?.quoteSymbol;
  const openReturn = mark?.open ? finiteNumber(mark.currentReturnPercentage) : null;
  const windowReturn = mark && !mark.open ? finiteNumber(mark.return30d) : null;
  const rawReturn = openReturn ?? windowReturn;
  const returnValue = rawReturn != null && rawReturn !== 0 ? rawReturn : null;
  const returnLabel = returnValue == null ? null : openReturn != null ? "Open return" : "30D return";
  const waitingReturn = Boolean(event.positionId && enriching && !mark);
  const priceKey = `${messageId}:price:${event.id ?? event.positionId ?? symbol}`;
  const returnKey = `${messageId}:return:${event.id ?? event.positionId ?? symbol}`;

  return (
    <p
      className="line-clamp-2 min-h-[2rem] text-[11px] leading-4 text-[#5c554c] dark:text-[#c4bdb3]"
      data-trade-line=""
      data-trade-entry={price != null ? "" : undefined}
      data-trade-return={returnLabel || undefined}
    >
      <span>{eventHeadline(event)}</span>
      {symbol ? <span>{` · ${symbol}`}</span> : null}
      {price != null && priceLabel ? (
        <span data-trade-price="">
          {` · ${priceLabel} `}
          <OnceNumber
            animationKey={priceKey}
            value={price}
            format={(n) => formatMoney(n, quote)}
            animate={animateNumbers}
          />
          {qualifier ? <span className="uppercase tracking-wide text-[#6f675e] dark:text-[#8f887e]">{` ${qualifier}`}</span> : null}
        </span>
      ) : null}
      {waitingReturn || (returnValue != null && returnLabel) ? <span aria-hidden> · </span> : null}
      <span className="align-baseline" data-return-slot="">
        {waitingReturn ? (
          <span className="text-[#6f675e] dark:text-[#6f6962]" data-return-skeleton="">
            <span className="inline-block h-2.5 w-16 translate-y-[1px] rounded-sm bg-[#e4ddd4] dark:bg-[#2c2824]" />
          </span>
        ) : null}
        {returnValue != null && returnLabel ? (
          <span className={returnValue >= 0 ? "text-emerald-700 dark:text-[#9dccb0]" : "text-rose-700 dark:text-[#d7a0a0]"}>
            {`${returnLabel} `}
            <OnceNumber
              animationKey={returnKey}
              value={returnValue}
              format={formatSignedPercent}
              suffix="%"
              animate={animateNumbers}
            />
          </span>
        ) : null}
      </span>
    </p>
  );
}

export function SocialSignalCard({
  item,
  enrichment,
  enriching,
  animateNumbers = true,
  onBeforeInspect,
  onAfterInspect,
  onOpenPopup,
}: {
  item: FeedItem;
  enrichment: SignalEnrichment | null;
  enriching: boolean;
  animateNumbers?: boolean;
  onBeforeInspect: (opener: HTMLElement) => void;
  onAfterInspect: () => void;
  onOpenPopup?: () => void;
}) {
  const identity = item.source?.identity;
  const traderName = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const age = formatAge(item.writtenAt);
  const events = useMemo(() => (Array.isArray(item.events) ? item.events : []), [item.events]);
  const views = useMemo(() => (Array.isArray(item.views) ? item.views : []), [item.views]);
  const chips = useMemo(() => signalChips(events, views), [events, views]);
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;
  const kind = sourceKind(item.source?.platform);
  const designation = platformLabel(item.source?.platform);
  const traderId = Number(item.trader?.id);
  const stats =
    enrichment?.traders && Number.isSafeInteger(traderId) && traderId > 0
      ? enrichment.traders[traderId] || enrichment.traders[String(traderId)] || null
      : null;
  const traderRank = stats?.rank != null && Number.isFinite(Number(stats.rank)) ? Math.round(Number(stats.rank)) : null;
  const messageId = String(item.id || `${item.writtenAt || ""}-${traderId || ""}`);
  const leadEvent = events[0] || null;
  const extraCount = Math.max(0, chips.length - 1);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [clamped, setClamped] = useState(false);
  const [lineClamp, setLineClamp] = useState(6);
  const textRef = useRef<HTMLDivElement | null>(null);
  const textBoxRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const box = textBoxRef.current;
    const node = textRef.current;
    if (!box || !node) return undefined;
    const measure = () => {
      const styles = getComputedStyle(box);
      const pad = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const lineHeight = parseFloat(getComputedStyle(node).lineHeight) || 18;
      const reserved = [...box.querySelectorAll<HTMLElement>("[data-post-reply], [data-post-quote], [data-post-media], [data-post-image-chip]")].reduce(
        (sum, extra) => {
          const extraStyle = getComputedStyle(extra);
          return (
            sum +
            extra.getBoundingClientRect().height +
            (parseFloat(extraStyle.marginTop) || 0) +
            (parseFloat(extraStyle.marginBottom) || 0)
          );
        },
        0,
      );
      const available = Math.max(lineHeight, box.clientHeight - pad - reserved);
      const nextClamp = Math.max(1, Math.floor(available / lineHeight));
      setLineClamp((current) => (current === nextClamp ? current : nextClamp));
      const fullHeight = node.scrollHeight;
      setClamped(fullHeight > nextClamp * lineHeight + 1 || node.scrollHeight > node.clientHeight + 1);
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(box);
    observer?.observe(node);
    const context = box.querySelector("[data-post-context]");
    if (context) observer?.observe(context);
    return () => observer?.disconnect();
  }, [text, lineClamp, item.source]);

  const openDetail = () => setDetailOpen(true);
  const openFromCard = () => {
    if (onOpenPopup) {
      onOpenPopup();
      return;
    }
    openDetail();
  };

  return (
    <div
      className="flex h-full min-w-0 flex-col"
      data-social-signal-card=""
      data-source-kind={kind}
      data-source-message-id={messageId}
      data-trader-name={traderName}
      data-post-length={text.length > 180 ? "long" : "short"}
      data-event-count={events.length}
      data-has-rank={traderRank != null ? "true" : "false"}
    >
      <article
        className="flex h-[31.25rem] cursor-pointer flex-col overflow-hidden rounded-[18px] border border-[#e4ddd4] bg-white px-4 pb-3.5 pt-3.5 dark:border-[#2c2824] dark:bg-[#1c1916]"
        data-signal-tile=""
        onClick={openFromCard}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openFromCard();
          }
        }}
        role="button"
        tabIndex={0}
      >
        <div className="flex items-center gap-1.5" data-signal-top-row="">
          <div className="flex shrink-0 items-center gap-1.5">
            {age ? (
              <span
                className="inline-flex h-6 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 text-[10px] font-medium uppercase tracking-[0.08em] text-[#5c554c] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#c8c0b6]"
                data-signal-age=""
              >
                {age}
              </span>
            ) : null}
            <span
              className="inline-flex h-6 items-center gap-1 rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 text-[10px] font-medium text-[#5c554c] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#c8c0b6]"
              data-source-designation={designation}
              title={designation}
              aria-label={designation}
            >
              {kind === "telegram" ? <TelegramIcon className="size-3" /> : null}
              {kind === "x" ? <XLogo className="size-3" /> : null}
              {kind === "x" || kind === "telegram" ? <span className="sr-only">{designation}</span> : designation}
            </span>
          </div>
          <SignalTopPills
            chips={chips}
            onMore={() => {
              openFromCard();
            }}
          />
        </div>

        <div
          ref={textBoxRef}
          className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain pt-3"
          data-signal-text=""
          onWheel={(event) => {
            if (event.currentTarget.scrollHeight > event.currentTarget.clientHeight + 1) event.stopPropagation();
          }}
        >
          <div className="my-auto w-full shrink-0" data-signal-text-center="">
            <PostContext
              source={item.source}
              variant="grid"
              textRef={textRef}
              textClassName="w-full overflow-hidden text-left text-[12px] leading-[18px] text-[#1c1916] dark:text-[#f7f3ee]"
              textStyle={{
                display: "-webkit-box",
                WebkitBoxOrient: "vertical",
                WebkitLineClamp: lineClamp,
              }}
            />
          </div>
        </div>
        <div className="h-4 shrink-0" data-signal-trade-gap="" aria-hidden />

        <div className="mt-auto min-h-[3.25rem]" data-signal-trade-slot="">
          {leadEvent ? (
            <TradeLine
              event={leadEvent}
              mark={markForEvent(leadEvent, enrichment)}
              enriching={enriching}
              messageId={messageId}
              animateNumbers={animateNumbers}
            />
          ) : (
            <p className="h-8 text-[11px] leading-4 text-transparent" aria-hidden>
              &nbsp;
            </p>
          )}
          <div className="mt-0.5 flex h-5 items-center gap-3 text-[11px] text-[#6f675e] dark:text-[#9a9288]">
            {clamped ? (
              <button
                type="button"
                className="hover:text-[#1c1916] dark:hover:text-[#f4efe8]"
                onClick={(event) => {
                  event.stopPropagation();
                  openFromCard();
                }}
                data-read-more=""
              >
                Read more
              </button>
            ) : null}
            {extraCount > 0 ? (
              <button
                type="button"
                className="hover:text-[#1c1916] dark:hover:text-[#f4efe8]"
                onClick={(event) => {
                  event.stopPropagation();
                  openFromCard();
                }}
                data-more-events=""
              >
                {`+${extraCount} more`}
              </button>
            ) : null}
          </div>
        </div>
      </article>

      <div className="mt-2.5 flex min-h-[2.75rem] items-center gap-2.5 px-0.5" data-trader-caption="">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          onClick={(event) => {
            event.stopPropagation();
            if (!item.trader?.id) return;
            onBeforeInspect(event.currentTarget);
            setInspectOpen(true);
          }}
          disabled={!item.trader?.id}
        >
          <div className="size-8 shrink-0 overflow-hidden rounded-full bg-[#e4ddd4] dark:bg-[#2a2622]">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-[#6f675e] dark:text-[#b7b0a6]">
                {String(traderName).slice(0, 2)}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <p className="truncate text-[13px] font-bold text-[#1c1916] dark:text-[#f4efe8]">{traderName}</p>
              {traderRank != null ? (
                <>
                  <span className="shrink-0 text-[12px] font-normal text-[#6f675e] dark:text-[#9a9288]">Centaur trader rank</span>
                  <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#1c1916] dark:text-[#f4efe8]" data-trader-rank="">
                    {`#${traderRank}`}
                  </span>
                </>
              ) : null}
            </div>
            {handle ? <p className="mt-0.5 truncate text-[12px] text-[#6f675e] dark:text-[#9a9288]">{handle}</p> : null}
          </div>
        </button>
      </div>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent
          className="max-h-[85vh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto border-[#e4ddd4] bg-[#f7f4ef] p-5 text-[#1c1916] dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8]"
          data-signal-detail=""
        >
          <DialogHeader>
            <DialogTitle className="text-base text-[#1c1916] dark:text-[#f4efe8]">{traderName}</DialogTitle>
            <DialogDescription className="text-[#6f675e] dark:text-[#9a9288]">
              {[age, designation].filter(Boolean).join(" · ")}
            </DialogDescription>
          </DialogHeader>
          <p className="whitespace-pre-wrap break-words text-left text-[14px] leading-6 text-[#1c1916] dark:text-[#f4efe8]">{text}</p>
          {events.length ? (
            <div className="space-y-1.5" data-signal-detail-events="">
              {events.map((event) => (
                <TradeLine
                  key={`detail-${event.id ?? `${event.asset?.symbol}-${event.type}`}`}
                  event={event}
                  mark={markForEvent(event, enrichment)}
                  enriching={enriching}
                  messageId={`${messageId}:detail`}
                  animateNumbers={false}
                />
              ))}
            </div>
          ) : null}
          {views.length ? (
            <div className="flex flex-wrap items-center gap-1.5" data-signal-detail-views="">
              {views.map((view, index) => (
                <SignalChipGroup
                  key={`detail-view-${view.id ?? `${view.asset?.symbol || "asset"}-${index}`}`}
                  chip={{
                    key: `detail-view-${index}`,
                    direction: view.direction,
                    asset: view.asset,
                  }}
                />
              ))}
            </div>
          ) : null}
          {item.source?.url ? (
            <a
              href={item.source.url}
              target="_blank"
              rel="noreferrer"
              className="text-[12px] text-[#5c554c] underline-offset-2 hover:underline dark:text-[#c8c0b6]"
            >
              Open source post
            </a>
          ) : null}
        </DialogContent>
      </Dialog>

      <InspectTraderDialog
        open={inspectOpen}
        onOpenChange={(open) => {
          setInspectOpen(open);
          if (!open) onAfterInspect();
        }}
        traderId={item.trader?.id}
        fallbackName={traderName}
        rankSnapshot={stats}
      />
    </div>
  );
}
