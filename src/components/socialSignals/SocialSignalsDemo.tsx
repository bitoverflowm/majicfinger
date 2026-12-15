"use client";

import { useCallback, useEffect, useState } from "react";

import { sourceText } from "@/lib/centaur/sourceText";
import { cn } from "@/lib/utils";
import { formatAge } from "@/components/warRoom/format";

const FILTERS = [
  { id: "all", label: "All", assetClass: null as string | null },
  { id: "crypto", label: "Crypto", assetClass: "crypto" },
  { id: "stocks", label: "Stocks", assetClass: "stocks" },
  { id: "indices", label: "Indices", assetClass: "indices" },
  { id: "commodities", label: "Commodities", assetClass: "commodities" },
  { id: "fx", label: "FX", assetClass: "fx" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

type FeedAttachment = { type?: string; url?: string };
type FeedAsset = { id?: number; name?: string; symbol?: string; slug?: string; logoUrl?: string | null };
type FeedEvent = {
  id?: number;
  type?: string;
  direction?: string;
  price?: number | null;
  quoteSymbol?: string | null;
  retrospective?: boolean;
  asset?: FeedAsset | null;
};
type FeedView = {
  id?: number;
  direction?: string;
  asset?: FeedAsset | null;
};
type FeedItem = {
  id?: string;
  writtenAt?: string;
  trader?: { id?: number; name?: string; slug?: string; avatarUrl?: string | null } | null;
  source?: {
    platform?: string;
    url?: string | null;
    text?: string | null;
    attachments?: FeedAttachment[];
    identity?: {
      displayName?: string;
      handle?: string;
      avatarUrl?: string | null;
      profileUrl?: string | null;
    } | null;
  } | null;
  events?: FeedEvent[];
  views?: FeedView[];
};

type FeedState =
  | { status: "loading" }
  | { status: "ready"; items: FeedItem[]; requestId?: string | null }
  | { status: "empty"; requestId?: string | null }
  | { status: "error"; message: string; code?: string };

function platformLabel(platform?: string | null) {
  const p = String(platform || "").toUpperCase();
  if (p === "X" || p === "TWITTER") return "X";
  if (p === "TELEGRAM") return "Telegram";
  return platform || "Source";
}

function eventVerb(type?: string | null) {
  switch (String(type || "").toLowerCase()) {
    case "open":
      return "Opened";
    case "close":
      return "Closed";
    case "increase":
      return "Increased";
    case "decrease":
      return "Reduced";
    default:
      return type || "Trade";
  }
}

function formatPrice(price?: number | null, quote?: string | null) {
  if (price == null || !Number.isFinite(Number(price))) return null;
  const formatted = new Intl.NumberFormat("en", { maximumFractionDigits: 8 }).format(Number(price));
  return quote ? `${formatted} ${quote}` : formatted;
}

function SignalCard({ item }: { item: FeedItem }) {
  const identity = item.source?.identity;
  const traderName = item.trader?.name || identity?.displayName || identity?.handle || "Trader";
  const handle = identity?.handle ? `@${String(identity.handle).replace(/^@/, "")}` : null;
  const text = sourceText(item.source?.text) || "Source text is unavailable.";
  const age = formatAge(item.writtenAt);
  const sourceUrl = item.source?.url || null;
  const events = Array.isArray(item.events) ? item.events : [];
  const views = Array.isArray(item.views) ? item.views : [];
  const avatar = item.trader?.avatarUrl || identity?.avatarUrl || null;

  return (
    <article className="border-b border-border/60 px-4 py-3.5 last:border-b-0 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="size-full object-cover" />
          ) : (
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {String(traderName).slice(0, 2)}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="truncate text-sm font-medium text-foreground">{traderName}</span>
            {handle ? <span className="truncate text-[11px] text-muted-foreground">{handle}</span> : null}
            <span className="text-[11px] text-muted-foreground">·</span>
            <span className="text-[11px] font-medium text-muted-foreground">
              {platformLabel(item.source?.platform)}
            </span>
            {age ? (
              <>
                <span className="text-[11px] text-muted-foreground">·</span>
                <span className="text-[11px] text-muted-foreground">{age}</span>
              </>
            ) : null}
          </div>

          <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/90">{text}</p>

          {(events.length > 0 || views.length > 0) && (
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {events.map((event) => {
                const price = formatPrice(event.price, event.quoteSymbol);
                return (
                  <li
                    key={`e-${event.id ?? `${event.asset?.symbol}-${event.type}`}`}
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-muted/70 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-semibold tabular-nums text-foreground">
                      {event.asset?.symbol || event.asset?.name || "Asset"}
                    </span>
                    <span className="text-muted-foreground">
                      {eventVerb(event.type)} {event.direction || ""}
                    </span>
                    {price ? <span className="tabular-nums text-foreground/80">{price}</span> : null}
                    {event.retrospective ? (
                      <span className="rounded bg-background/80 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Retrospective
                      </span>
                    ) : null}
                  </li>
                );
              })}
              {views.map((view) => (
                <li
                  key={`v-${view.id ?? `${view.asset?.symbol}-${view.direction}`}`}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="font-semibold tabular-nums text-foreground">
                    {view.asset?.symbol || view.asset?.name || "Asset"}
                  </span>
                  <span className="text-muted-foreground">View · {view.direction || "—"}</span>
                </li>
              ))}
            </ul>
          )}

          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 inline-flex text-[11px] font-medium text-foreground/70 underline-offset-2 hover:text-foreground hover:underline"
            >
              Read original
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function LoadingRows() {
  return (
    <div className="flex flex-col gap-0" aria-busy="true" aria-label="Loading social signals">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="animate-pulse border-b border-border/50 px-4 py-4 sm:px-5">
          <div className="flex gap-3">
            <div className="size-9 rounded-full bg-muted" />
            <div className="flex-1 space-y-2 pt-1">
              <div className="h-3 w-40 rounded bg-muted" />
              <div className="h-3 w-full max-w-xl rounded bg-muted/80" />
              <div className="h-3 w-3/4 max-w-lg rounded bg-muted/70" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Landing `#demo` Social Signals surface — Centaur curated partner feed POC.
 */
export function SocialSignalsDemo({ className }: { className?: string }) {
  const [filterId, setFilterId] = useState<FilterId>("all");
  const [state, setState] = useState<FeedState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  const active = FILTERS.find((f) => f.id === filterId) || FILTERS[0];

  const load = useCallback(async (assetClass: string | null, signal: AbortSignal) => {
    setState({ status: "loading" });
    try {
      const params = new URLSearchParams({ limit: "40" });
      if (assetClass) params.set("assetClass", assetClass);
      const response = await fetch(`/api/centaur/feed?${params}`, {
        signal,
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (!response.ok || body?.success !== true) {
        setState({
          status: "error",
          code: body?.error?.code,
          message:
            body?.error?.message ||
            (response.status === 503
              ? "Centaur REST is not configured on this environment."
              : "Could not load social signals."),
        });
        return;
      }
      const items = Array.isArray(body?.data?.results) ? (body.data.results as FeedItem[]) : [];
      if (!items.length) {
        setState({ status: "empty", requestId: body?.requestId });
        return;
      }
      setState({ status: "ready", items, requestId: body?.requestId });
    } catch (error) {
      if (signal.aborted) return;
      setState({
        status: "error",
        message: error instanceof Error ? error.message : "Could not load social signals.",
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(active.assetClass, controller.signal);
    return () => controller.abort();
  }, [active.assetClass, load, reloadKey]);

  return (
    <div
      className={cn(
        "flex h-full min-h-[max(32rem,min(88svh,58rem))] w-full flex-col bg-[#f5f5f5] dark:bg-[#161616]",
        className,
      )}
      data-social-signals-demo=""
    >
      <div className="sticky top-0 z-10 border-b border-border/70 bg-[#f5f5f5]/95 backdrop-blur dark:bg-[#161616]/95">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Social Signals
            </p>
            <p className="mt-0.5 text-sm text-foreground/80">Centaur curated partner feed · new signals</p>
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((n) => n + 1)}
            className="rounded-full bg-foreground px-3.5 py-1.5 text-[12px] font-medium text-background transition hover:bg-foreground/90"
          >
            Refresh
          </button>
        </div>
        <div
          role="tablist"
          aria-label="Asset class filters"
          className={cn(
            "flex min-w-0 gap-1.5 overflow-x-auto px-4 pb-3 sm:px-5",
            "[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
        >
          {FILTERS.map((filter) => {
            const selected = filter.id === filterId;
            return (
              <button
                key={filter.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilterId(filter.id)}
                className={cn(
                  "inline-flex shrink-0 items-center rounded-full px-3.5 py-1.5 text-[12px] font-medium transition sm:text-sm",
                  selected
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-background/80">
        {state.status === "loading" ? <LoadingRows /> : null}

        {state.status === "error" ? (
          <div className="flex flex-col items-start gap-3 px-5 py-10 sm:px-8">
            <p className="text-sm font-medium text-foreground">Signals unavailable</p>
            <p className="max-w-lg text-[13px] leading-relaxed text-muted-foreground">{state.message}</p>
            {state.code === "NOT_CONFIGURED" ? (
              <p className="max-w-lg text-[12px] text-muted-foreground">
                Add <code className="rounded bg-muted px-1 py-0.5 text-[11px]">CENTAUR_REST_DEV</code> to
                the server environment, then refresh.
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => setReloadKey((n) => n + 1)}
              className="rounded-full border border-border bg-background px-3.5 py-1.5 text-[12px] font-medium text-foreground transition hover:bg-muted"
            >
              Try again
            </button>
          </div>
        ) : null}

        {state.status === "empty" ? (
          <div className="px-5 py-10 text-[13px] text-muted-foreground sm:px-8">
            No new signals for this filter. Try All, or refresh in a moment.
          </div>
        ) : null}

        {state.status === "ready" ? (
          <div className="mx-auto w-full max-w-3xl">
            {state.items.map((item) => (
              <SignalCard key={item.id || `${item.writtenAt}-${item.trader?.id}`} item={item} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
