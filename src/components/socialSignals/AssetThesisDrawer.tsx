"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";

import { InspectTraderDialog } from "@/components/socialSignals/InspectTraderDialog";
import { thesisAuthorLine } from "@/lib/centaur/theses";
import { researchResponseIsCurrent } from "@/lib/centaur/assetResearch";
import { thesisResponseIsCurrent } from "@/lib/socialSignals/thesisAsset";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_TONE = "bg-[#D6DEE7] dark:bg-[#2B3746]";
const CLIENT_CACHE_TTL_MS = 25_000;
const TABS = ["positioning", "theses", "traders"] as const;
type ResearchTab = (typeof TABS)[number];

const SHELL = "bg-[#EDF1F5] text-[#17212E] dark:bg-[#171E27] dark:text-[#E6EDF5]";
const INSET = "bg-[#F8FAFC] dark:bg-[#202A36]";
const DIVIDER = "border-[#D6DEE7] dark:border-[#2B3746]";
const SECONDARY = "text-[#526174] dark:text-[#A7B4C4]";
const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17212E] dark:focus-visible:outline-[#E6EDF5]";

type ThesisAsset = {
  id: number;
  symbol?: string | null;
  name?: string | null;
};

type ThesisSummary = {
  id: number;
  title?: string | null;
  statementParagraphs?: string[];
  mustBeTrueParagraphs?: string[];
  wrongIfParagraphs?: string[];
  side?: string | null;
  status?: string | null;
  category?: string | null;
  lastSupportAt?: string | null;
};

type ThesisPayload = {
  assetId: number;
  generation?: { asOfDay?: string | null } | null;
  theses?: ThesisSummary[];
  lead?: ThesisSummary | null;
  backers?: { traderName?: string | null }[];
  contextNote?: {
    paragraphs?: string[];
    checkedAt?: string | null;
    citations?: { title?: string | null; url?: string | null }[];
  } | null;
};

type PositioningPayload = {
  status: "ready" | "empty" | "missing";
  assetId: number;
  openLongPositionsCount?: number | null;
  openShortPositionsCount?: number | null;
  totalOpenPositionsCount?: number | null;
  distinctHoldersCount?: number | null;
  longPercentage?: number | null;
  shortPercentage?: number | null;
  dataComputedAt?: string | null;
  fetchedAt?: string | null;
};

type SmartMoneyPayload = {
  status: "ready" | "unranked";
  assetId: number;
  gap?: number | null;
  smart?: { netPercent: number | null; eligibleCount: number | null; direction?: string | null };
  crowd?: { netPercent: number | null; eligibleCount: number | null; direction?: string | null };
  calculationAt?: string | null;
  fetchedAt?: string | null;
};

type RankedTrader = {
  traderId: number;
  rank?: number | null;
  name?: string | null;
  avatarUrl?: string | null;
  evaluatedPositions?: number | null;
  medianReturnPercentage?: number | null;
  winRatePercentage?: number | null;
};

type LoadState<T> =
  | { status: "idle" | "loading" }
  | { status: "choose" }
  | { status: "unavailable"; message: string }
  | { status: "empty"; message?: string }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

const thesisCache = new Map<number, { at: number; data: ThesisPayload }>();
const positioningCache = new Map<number, { at: number; data: PositioningPayload }>();
const smartMoneyCache = new Map<number, { at: number; data: SmartMoneyPayload }>();
const rankingsCache = new Map<number, { at: number; data: RankedTrader[] }>();
const inflight = new Map<string, Promise<{ status: number; body: any }>>();

function readResearch(url: string) {
  const pending = inflight.get(url);
  if (pending) return pending;
  const task = fetch(url, { method: "GET", headers: { Accept: "application/json" } })
    .then(async (response) => ({ status: response.status, body: await response.json().catch(() => null) }))
    .finally(() => {
      inflight.delete(url);
    });
  inflight.set(url, task);
  return task;
}

function cacheGet<T>(cache: Map<number, { at: number; data: T }>, assetId: number) {
  const hit = cache.get(assetId);
  if (!hit) return null;
  if (Date.now() - hit.at > CLIENT_CACHE_TTL_MS) {
    cache.delete(assetId);
    return null;
  }
  return hit.data;
}

function formatWhen(value?: string | null) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    }
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatPct(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return `${rounded}%`;
}

function formatSignedPct(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded}%`;
}

function formatCount(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString();
}

function sideLabel(side?: string | null) {
  const value = String(side || "").trim().toLowerCase();
  if (value === "long") return "Long";
  if (value === "short") return "Short";
  if (value === "both") return "Both sides";
  return null;
}

function Paragraphs({ parts }: { parts?: string[] }) {
  if (!parts?.length) return null;
  return (
    <div className="space-y-3">
      {parts.map((part, index) => (
        <p key={`${index}-${part.slice(0, 24)}`} className="text-[14px] leading-[21px] text-[#17212E] dark:text-[#E6EDF5]">
          {part}
        </p>
      ))}
    </div>
  );
}

function Methodology({ children }: { children: string }) {
  return (
    <details className="mt-4" data-research-method="">
      <summary className={cn("cursor-pointer text-[12px] leading-4", SECONDARY, FOCUS)}>How it’s measured</summary>
      <p className={cn("mt-2 text-[12px] leading-[18px]", SECONDARY)}>{children}</p>
    </details>
  );
}

function NetScale({ value }: { value: number }) {
  const clamped = Math.max(-100, Math.min(100, value));
  const left = ((clamped + 100) / 200) * 100;
  return (
    <div className="relative mt-2 h-2 rounded-full bg-[#D6DEE7] dark:bg-[#2B3746]" aria-hidden>
      <div className="absolute left-1/2 top-0 h-full w-px bg-[#526174] dark:bg-[#A7B4C4]" />
      <div
        className={cn(
          "absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full",
          value >= 0 ? "bg-emerald-600 dark:bg-emerald-400" : "bg-rose-600 dark:bg-rose-400",
        )}
        style={{ left: `${left}%` }}
      />
    </div>
  );
}

function CohortRow({
  label,
  netPercent,
  eligibleCount,
}: {
  label: string;
  netPercent: number | null;
  eligibleCount: number | null;
}) {
  const side = netPercent == null ? null : netPercent > 0 ? "Long" : netPercent < 0 ? "Short" : "Flat";
  return (
    <div className="py-3" data-research-cohort={label}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[14px] font-medium leading-[21px]">{label}</p>
        <p className="text-[14px] tabular-nums leading-[21px]">
          {side ? `${side} ${formatSignedPct(netPercent)}` : formatSignedPct(netPercent)}
        </p>
      </div>
      <p className={cn("mt-0.5 text-[12px] leading-4", SECONDARY)}>
        {eligibleCount == null ? "Sample size unavailable" : `${formatCount(eligibleCount)} eligible positions`}
      </p>
      {netPercent != null ? <NetScale value={netPercent} /> : null}
    </div>
  );
}

function ResearchSkeleton({ kind }: { kind: ResearchTab }) {
  return (
    <div className="space-y-4" data-research-skeleton={kind} aria-busy="true">
      {kind === "positioning" ? (
        <>
          <div className="flex justify-between">
            <Skeleton className={cn("h-8 w-24", SKELETON_TONE)} />
            <Skeleton className={cn("h-8 w-24", SKELETON_TONE)} />
          </div>
          <Skeleton className={cn("h-2 w-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-4 w-2/3", SKELETON_TONE)} />
          <Skeleton className={cn("h-4 w-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-4 w-5/6", SKELETON_TONE)} />
        </>
      ) : null}
      {kind === "theses" ? (
        <>
          <Skeleton className={cn("h-4 w-2/3", SKELETON_TONE)} />
          <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
          <Skeleton className={cn("h-3 w-4/5", SKELETON_TONE)} />
        </>
      ) : null}
      {kind === "traders" ? (
        <>
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center justify-between gap-3">
              <Skeleton className={cn("h-8 w-40", SKELETON_TONE)} />
              <Skeleton className={cn("h-4 w-12", SKELETON_TONE)} />
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
}

function StatusBlock({
  message,
  retry,
  onRetry,
  tone,
}: {
  message: string;
  retry?: boolean;
  onRetry?: () => void;
  tone: string;
}) {
  return (
    <div data-research-status={tone}>
      <p className="text-[14px] leading-[21px] text-[#17212E] dark:text-[#E6EDF5]">{message}</p>
      {retry ? (
        <button
          type="button"
          className={cn("mt-3 inline-flex h-8 items-center rounded-full border px-3 text-[12px] font-medium", DIVIDER, INSET, FOCUS)}
          onClick={onRetry}
          data-research-retry=""
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function AssetThesisDrawer({
  open,
  asset,
  candidates,
  needsSelector,
  selectedAssetId,
  onSelectAsset,
  postUrl,
  stacked,
  onClose,
}: {
  open: boolean;
  asset: ThesisAsset | null;
  candidates: ThesisAsset[];
  needsSelector: boolean;
  selectedAssetId: number | null;
  onSelectAsset: (assetId: number) => void;
  postUrl: string;
  stacked: boolean;
  onClose: () => void;
}) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const requestSeq = useRef(0);
  const currentKeyRef = useRef("");
  const [tab, setTab] = useState<ResearchTab>("positioning");
  const [positioning, setPositioning] = useState<LoadState<PositioningPayload>>({ status: "idle" });
  const [smartMoney, setSmartMoney] = useState<LoadState<SmartMoneyPayload>>({ status: "idle" });
  const [theses, setTheses] = useState<LoadState<ThesisPayload>>({ status: "idle" });
  const [traders, setTraders] = useState<LoadState<RankedTrader[]>>({ status: "idle" });
  const [retryTick, setRetryTick] = useState(0);
  const [inspect, setInspect] = useState<{ id: number; name: string } | null>(null);

  const assetId = asset?.id ?? null;
  const requestKey = `${assetId || ""}:${tab}`;
  currentKeyRef.current = open ? requestKey : "";
  const symbol = asset?.symbol || (assetId ? `Asset ${assetId}` : null);
  const assetName = asset?.name && asset.name !== asset.symbol && asset.name !== symbol ? asset.name : null;
  const topTradersLabel = asset?.name || asset?.symbol || (assetId ? `asset ${assetId}` : "this asset");

  useEffect(() => {
    if (!open) return;
    setTab("positioning");
    headingRef.current?.focus();
  }, [open, stacked]);

  useEffect(() => {
    setPositioning({ status: "idle" });
    setSmartMoney({ status: "idle" });
    setTheses({ status: "idle" });
    setTraders({ status: "idle" });
    setInspect(null);
  }, [assetId]);

  useEffect(() => {
    if (!open) return undefined;
    if (!assetId) {
      const choose = needsSelector ? ({ status: "choose" } as const) : null;
      setPositioning(choose || { status: "unavailable", message: "Coverage unavailable." });
      setSmartMoney(choose || { status: "unavailable", message: "Divergence unavailable." });
      setTheses(choose || { status: "unavailable", message: "Thesis unavailable for this asset." });
      setTraders(choose || { status: "unavailable", message: "Trader rankings unavailable for this asset." });
      return undefined;
    }

    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const key = `${assetId}:${tab}`;
    const controller = new AbortController();

    async function read(url: string) {
      const result = await readResearch(url);
      if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
      return { response: { ok: result.status >= 200 && result.status < 300, status: result.status }, body: result.body };
    }

    function stale() {
      return !researchResponseIsCurrent(key, currentKeyRef.current, seq, requestSeq.current);
    }

    function failureMessage(status: number, fallback: string) {
      if (status === 429) return "Too many requests. Try again.";
      return fallback;
    }

    if (tab === "positioning") {
      const cachedPositioning = cacheGet(positioningCache, assetId);
      const cachedSmart = cacheGet(smartMoneyCache, assetId);
      if (cachedPositioning) {
        if (cachedPositioning.status === "ready") setPositioning({ status: "ready", data: cachedPositioning });
        else if (cachedPositioning.status === "empty") setPositioning({ status: "empty", message: "No open positions tracked." });
        else setPositioning({ status: "unavailable", message: "Coverage unavailable." });
      } else {
        setPositioning({ status: "loading" });
        void read(`/api/centaur/positioning?assetId=${assetId}`)
          .then(({ response, body }) => {
            if (stale()) return;
            if (response.status === 401 || response.status === 403) {
              setPositioning({ status: "unavailable", message: "Positioning is unavailable for this asset." });
              return;
            }
            if (!response.ok || body?.success !== true) {
              setPositioning({ status: "error", message: failureMessage(response.status, "Could not load positioning.") });
              return;
            }
            const data = body.data as PositioningPayload;
            if (Number(data.assetId) !== assetId) return;
            positioningCache.set(assetId, { at: Date.now(), data });
            if (data.status === "ready") setPositioning({ status: "ready", data });
            else if (data.status === "empty") setPositioning({ status: "empty", message: "No open positions tracked." });
            else setPositioning({ status: "unavailable", message: "Coverage unavailable." });
          })
          .catch((error) => {
            if (controller.signal.aborted || stale()) return;
            setPositioning({
              status: "error",
              message: error instanceof Error ? "Could not load positioning." : "Could not load positioning.",
            });
          });
      }

      if (cachedSmart) {
        setSmartMoney(
          cachedSmart.status === "ready"
            ? { status: "ready", data: cachedSmart }
            : { status: "empty", message: "Not ranked for divergence." },
        );
      } else {
        setSmartMoney({ status: "loading" });
        void read(`/api/centaur/smart-money?assetId=${assetId}`)
          .then(({ response, body }) => {
            if (stale()) return;
            if (!response.ok || body?.success !== true) {
              setSmartMoney({ status: "unavailable", message: "Divergence unavailable." });
              return;
            }
            const data = body.data as SmartMoneyPayload;
            if (Number(data.assetId) !== assetId) return;
            smartMoneyCache.set(assetId, { at: Date.now(), data });
            if (data.status === "ready") setSmartMoney({ status: "ready", data });
            else setSmartMoney({ status: "empty", message: "Not ranked for divergence." });
          })
          .catch(() => {
            if (controller.signal.aborted || stale()) return;
            setSmartMoney({ status: "unavailable", message: "Divergence unavailable." });
          });
      }
    }

    if (tab === "theses") {
      const cached = cacheGet(thesisCache, assetId);
      if (cached) {
        setTheses(cached.theses?.length ? { status: "ready", data: cached } : { status: "empty", message: "No live thesis for this asset." });
      } else {
        setTheses({ status: "loading" });
        void read(`/api/centaur/theses?assetId=${assetId}`)
          .then(({ response, body }) => {
            if (stale() || !thesisResponseIsCurrent(assetId, assetId, seq, requestSeq.current)) return;
            if (response.status === 401 || response.status === 403 || body?.error?.code === "THESIS_UNAVAILABLE") {
              setTheses({ status: "unavailable", message: "Thesis unavailable for this asset." });
              return;
            }
            if (!response.ok || body?.success !== true) {
              setTheses({ status: "error", message: failureMessage(response.status, "Could not load the thesis.") });
              return;
            }
            const data = (body.data || {}) as ThesisPayload;
            if (Number(data.assetId) !== assetId) return;
            thesisCache.set(assetId, { at: Date.now(), data });
            setTheses(
              Array.isArray(data.theses) && data.theses.length
                ? { status: "ready", data }
                : { status: "empty", message: "No live thesis for this asset." },
            );
          })
          .catch(() => {
            if (controller.signal.aborted || stale()) return;
            setTheses({ status: "error", message: "Could not load the thesis." });
          });
      }
    }

    if (tab === "traders") {
      const cached = cacheGet(rankingsCache, assetId);
      if (cached) {
        setTraders(cached.length ? { status: "ready", data: cached } : { status: "empty", message: "No qualifying traders for this asset." });
      } else {
        setTraders({ status: "loading" });
        void read(`/api/centaur/rankings?assetId=${assetId}`)
          .then(({ response, body }) => {
            if (stale()) return;
            if (response.status === 401 || response.status === 403) {
              setTraders({ status: "unavailable", message: "Trader rankings are unavailable for this asset." });
              return;
            }
            if (!response.ok || body?.success !== true) {
              setTraders({ status: "error", message: failureMessage(response.status, "Could not load trader rankings.") });
              return;
            }
            const rows = Array.isArray(body?.data?.traders) ? (body.data.traders as RankedTrader[]) : [];
            if (Number(body?.data?.assetId) !== assetId) return;
            rankingsCache.set(assetId, { at: Date.now(), data: rows });
            setTraders(rows.length ? { status: "ready", data: rows } : { status: "empty", message: "No qualifying traders for this asset." });
          })
          .catch(() => {
            if (controller.signal.aborted || stale()) return;
            setTraders({ status: "error", message: "Could not load trader rankings." });
          });
      }
    }

    return () => controller.abort();
  }, [open, assetId, needsSelector, tab, retryTick]);

  if (!open) return null;

  const readyThesis = theses.status === "ready" ? theses.data : null;
  const lead = readyThesis?.lead || readyThesis?.theses?.[0] || null;
  const extra = (readyThesis?.theses || []).filter((row) => row.id !== lead?.id);
  const author = thesisAuthorLine(readyThesis?.backers);
  const thesisAsOf = formatWhen(readyThesis?.generation?.asOfDay || lead?.lastSupportAt);
  const thesisSource = [author, thesisAsOf ? `As of ${thesisAsOf}` : null].filter(Boolean);

  function moveTab(nextIndex: number) {
    const index = (nextIndex + TABS.length) % TABS.length;
    setTab(TABS[index]);
    tabRefs.current[index]?.focus();
  }

  return (
    <aside
      className={cn(
        "flex min-h-0 flex-col rounded-[22px] border shadow-2xl",
        DIVIDER,
        SHELL,
        stacked
          ? "absolute inset-0 z-10 h-full w-full overflow-hidden p-4 sm:p-5"
          : "thesis-drawer-slide h-full w-[min(400px,36%)] max-w-[400px] shrink min-w-0 self-stretch overflow-hidden p-5",
      )}
      data-thesis-drawer=""
      data-research-drawer=""
      data-thesis-asset={assetId || ""}
      data-thesis-stacked={stacked ? "true" : "false"}
      data-research-tab={tab}
      role="dialog"
      aria-labelledby={headingId}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {stacked ? (
            <button
              type="button"
              className={cn("mb-3 inline-flex h-8 items-center rounded-full border px-3 text-[12px] font-medium", DIVIDER, INSET, FOCUS)}
              onClick={onClose}
              data-thesis-back=""
            >
              Back
            </button>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="text-[19px] font-semibold leading-6 outline-none"
              data-thesis-heading=""
            >
              Asset Research
            </h2>
            {symbol ? (
              <span
                className={cn("inline-flex h-6 items-center rounded-full border px-2 font-mono text-[11px]", DIVIDER, INSET, SECONDARY)}
                data-thesis-asset-chip=""
              >
                {symbol}
              </span>
            ) : null}
          </div>
          {assetName ? (
            <p className={cn("mt-1 text-[13px] leading-5", SECONDARY)} data-research-asset-name="">
              {assetName}
            </p>
          ) : null}
        </div>
        {stacked ? null : (
          <button
            type="button"
            className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full border", DIVIDER, SECONDARY, FOCUS)}
            aria-label="Close asset research"
            onClick={onClose}
            data-thesis-close=""
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {needsSelector && candidates.length > 1 ? (
        <div className="mt-4 flex flex-wrap gap-1.5" data-thesis-asset-selector="">
          {candidates.map((row) => {
            const active = row.id === selectedAssetId;
            return (
              <button
                key={row.id}
                type="button"
                className={cn(
                  "inline-flex h-7 items-center rounded-full border px-2.5 text-[12px] font-medium",
                  FOCUS,
                  active ? cn(INSET, "border-[#17212E] text-[#17212E] dark:border-[#E6EDF5] dark:text-[#E6EDF5]") : cn(DIVIDER, SECONDARY),
                )}
                onClick={() => onSelectAsset(row.id)}
                data-thesis-asset-option={row.id}
              >
                {row.symbol || row.name || `Asset ${row.id}`}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className={cn("mt-4 grid h-9 grid-cols-3 rounded-full border p-0.5", DIVIDER, "bg-[#EDF1F5] dark:bg-[#171E27]")} role="tablist" aria-label="Asset research" data-research-tabs="">
        {TABS.map((id, index) => {
          const selected = tab === id;
          const label = id === "positioning" ? "Positioning" : id === "theses" ? "Theses" : "Traders";
          return (
            <button
              key={id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`research-tab-${id}`}
              aria-selected={selected}
              aria-controls={`research-panel-${id}`}
              tabIndex={selected ? 0 : -1}
              className={cn(
                "h-8 rounded-full text-[13px] font-medium",
                FOCUS,
                selected ? cn(INSET, "text-[#17212E] dark:text-[#E6EDF5]") : SECONDARY,
              )}
              onClick={() => setTab(id)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  moveTab(index + 1);
                } else if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  moveTab(index - 1);
                } else if (event.key === "Home") {
                  event.preventDefault();
                  moveTab(0);
                } else if (event.key === "End") {
                  event.preventDefault();
                  moveTab(TABS.length - 1);
                }
              }}
              data-research-tab-button={id}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div
        className="mt-4 min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1"
        data-thesis-body=""
        role="tabpanel"
        id={`research-panel-${tab}`}
        aria-labelledby={`research-tab-${tab}`}
      >
        {tab === "positioning" ? (
          <div data-research-positioning="">
            {positioning.status === "loading" || positioning.status === "idle" ? <ResearchSkeleton kind="positioning" /> : null}
            {positioning.status === "choose" ? (
              <p className="text-[14px] leading-[21px]" data-thesis-choose="">
                Choose an asset to see its positioning.
              </p>
            ) : null}
            {positioning.status === "unavailable" || positioning.status === "empty" || positioning.status === "error" ? (
              <StatusBlock
                message={positioning.status === "error" ? positioning.message : positioning.message || "Coverage unavailable."}
                retry={positioning.status === "error"}
                onRetry={() => {
                  if (assetId) {
                    positioningCache.delete(assetId);
                    smartMoneyCache.delete(assetId);
                  }
                  setRetryTick((value) => value + 1);
                }}
                tone={positioning.status}
              />
            ) : null}
            {positioning.status === "ready" ? (
              <section data-research-open-positioning="">
                <p className={cn("text-[12px] leading-4", SECONDARY)}>Open positioning</p>
                <div className="mt-2 flex items-end justify-between gap-3">
                  <p className="text-[24px] font-semibold tabular-nums leading-7 text-emerald-700 dark:text-[#9dccb0]">
                    Long {formatPct(positioning.data.longPercentage)}
                  </p>
                  <p className="text-[24px] font-semibold tabular-nums leading-7 text-rose-700 dark:text-[#d7a0a0]">
                    Short {formatPct(positioning.data.shortPercentage)}
                  </p>
                </div>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-[#D6DEE7] dark:bg-[#2B3746]" aria-hidden>
                  <div
                    className="bg-emerald-600 dark:bg-emerald-400"
                    style={{ width: `${Math.max(0, Math.min(100, positioning.data.longPercentage || 0))}%` }}
                  />
                  <div
                    className="bg-rose-600 dark:bg-rose-400"
                    style={{ width: `${Math.max(0, Math.min(100, positioning.data.shortPercentage || 0))}%` }}
                  />
                </div>
                <p className={cn("mt-2 text-[12px] leading-4", SECONDARY)}>
                  {formatCount(positioning.data.totalOpenPositionsCount)} open positions · {formatCount(positioning.data.distinctHoldersCount)} tracked traders
                </p>
                <p className={cn("mt-1 text-[12px] leading-4", SECONDARY)}>
                  {positioning.data.dataComputedAt
                    ? `As of ${formatWhen(positioning.data.dataComputedAt)}`
                    : positioning.data.fetchedAt
                      ? `Fetched ${formatWhen(positioning.data.fetchedAt)}`
                      : null}
                </p>
              </section>
            ) : null}

            {positioning.status !== "choose" ? (
              <section className={cn("mt-4 border-t pt-4", DIVIDER)} data-research-smart-money="">
                <h3 className="text-[14px] font-semibold leading-[21px]">Smart Money vs Crowd</h3>
                {smartMoney.status === "loading" || smartMoney.status === "idle" ? (
                  <div className="mt-3 space-y-3" aria-busy="true">
                    <Skeleton className={cn("h-4 w-full", SKELETON_TONE)} />
                    <Skeleton className={cn("h-2 w-full", SKELETON_TONE)} />
                    <Skeleton className={cn("h-4 w-5/6", SKELETON_TONE)} />
                  </div>
                ) : null}
                {smartMoney.status === "ready" && smartMoney.data.smart && smartMoney.data.crowd ? (
                  <div className="mt-1">
                    <CohortRow label="Smart Money" netPercent={smartMoney.data.smart.netPercent} eligibleCount={smartMoney.data.smart.eligibleCount} />
                    <div className={cn("border-t", DIVIDER)} />
                    <CohortRow label="Crowd" netPercent={smartMoney.data.crowd.netPercent} eligibleCount={smartMoney.data.crowd.eligibleCount} />
                    {smartMoney.data.gap != null ? (
                      <p className={cn("text-[12px] leading-4", SECONDARY)} data-research-gap="">
                        Gap {Math.round(smartMoney.data.gap * 10) / 10} percentage points
                      </p>
                    ) : null}
                    <p className={cn("mt-1 text-[12px] leading-4", SECONDARY)}>
                      {smartMoney.data.calculationAt
                        ? `As of ${formatWhen(smartMoney.data.calculationAt)}`
                        : smartMoney.data.fetchedAt
                          ? `Fetched ${formatWhen(smartMoney.data.fetchedAt)}`
                          : null}
                    </p>
                  </div>
                ) : null}
                {smartMoney.status === "empty" || smartMoney.status === "unavailable" ? (
                  <p className={cn("mt-2 text-[14px] leading-[21px]", SECONDARY)} data-research-divergence="">
                    {smartMoney.message}
                  </p>
                ) : null}
              </section>
            ) : null}

            {positioning.status === "ready" || positioning.status === "empty" || smartMoney.status === "ready" ? (
              <Methodology>
                Open positioning is the split of eligible open positions, not capital, unique traders by side, or market odds. Smart Money is Centaur’s leader and specialist cohort. Crowd is the remaining eligible cohort. Neither cohort is the entire market. The gap is the difference in net positioning, in percentage points.
              </Methodology>
            ) : null}
          </div>
        ) : null}

        {tab === "theses" ? (
          <div data-research-theses="">
            {theses.status === "loading" || theses.status === "idle" ? <ResearchSkeleton kind="theses" /> : null}
            {theses.status === "choose" ? (
              <p className="text-[14px] leading-[21px]" data-thesis-choose="">
                Choose an asset to read its thesis.
              </p>
            ) : null}
            {theses.status === "unavailable" || theses.status === "empty" || theses.status === "error" ? (
              <StatusBlock
                message={
                  theses.status === "error"
                    ? theses.message
                    : theses.message || (theses.status === "empty" ? "No live thesis for this asset." : "Thesis unavailable for this asset.")
                }
                retry={theses.status === "error"}
                onRetry={() => {
                  if (assetId) thesisCache.delete(assetId);
                  setRetryTick((value) => value + 1);
                }}
                tone={theses.status}
              />
            ) : null}
            {theses.status === "ready" && lead ? (
              <article className="space-y-4" data-thesis-ready="" data-thesis-id={lead.id}>
                {thesisSource.length ? (
                  <p className={cn("text-[12px] leading-4", SECONDARY)} data-thesis-source="">
                    {thesisSource.join(" · ")}
                  </p>
                ) : null}
                {lead.title ? <h3 className="text-[16px] font-semibold leading-6">{lead.title}</h3> : null}
                <p className={cn("text-[12px] leading-4", SECONDARY)}>
                  {[sideLabel(lead.side), lead.category, lead.status].filter(Boolean).join(" · ")}
                </p>
                <Paragraphs parts={lead.statementParagraphs} />
                {lead.mustBeTrueParagraphs?.length ? (
                  <section className="space-y-2">
                    <h4 className="text-[14px] font-semibold">Must be true</h4>
                    <Paragraphs parts={lead.mustBeTrueParagraphs} />
                  </section>
                ) : null}
                {lead.wrongIfParagraphs?.length ? (
                  <section className="space-y-2">
                    <h4 className="text-[14px] font-semibold">Wrong if</h4>
                    <Paragraphs parts={lead.wrongIfParagraphs} />
                  </section>
                ) : null}
                {readyThesis?.contextNote?.paragraphs?.length ? (
                  <section className="space-y-2" data-thesis-context="">
                    <h4 className="text-[14px] font-semibold">Latest check</h4>
                    <Paragraphs parts={readyThesis.contextNote.paragraphs} />
                    {readyThesis.contextNote.citations?.length ? (
                      <ul className="space-y-1.5">
                        {readyThesis.contextNote.citations.map((citation, index) => (
                          <li key={`${citation.url || citation.title || index}`} className="text-[14px] leading-[21px]">
                            {citation.url ? (
                              <a href={citation.url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                                {citation.title || citation.url}
                              </a>
                            ) : (
                              citation.title
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                ) : null}
                {extra.length ? (
                  <section className={cn("space-y-4 border-t pt-4", DIVIDER)} data-thesis-more="">
                    {extra.map((row) => (
                      <article key={row.id} className="space-y-3">
                        {row.title ? <h3 className="text-[16px] font-semibold leading-6">{row.title}</h3> : null}
                        <Paragraphs parts={row.statementParagraphs} />
                        {row.mustBeTrueParagraphs?.length ? (
                          <div className="space-y-2">
                            <h4 className="text-[14px] font-semibold">Must be true</h4>
                            <Paragraphs parts={row.mustBeTrueParagraphs} />
                          </div>
                        ) : null}
                        {row.wrongIfParagraphs?.length ? (
                          <div className="space-y-2">
                            <h4 className="text-[14px] font-semibold">Wrong if</h4>
                            <Paragraphs parts={row.wrongIfParagraphs} />
                          </div>
                        ) : null}
                      </article>
                    ))}
                  </section>
                ) : null}
              </article>
            ) : null}
          </div>
        ) : null}

        {tab === "traders" ? (
          <div data-research-traders="">
            {traders.status === "loading" || traders.status === "idle" ? <ResearchSkeleton kind="traders" /> : null}
            {traders.status === "choose" ? (
              <p className="text-[14px] leading-[21px]" data-thesis-choose="">
                Choose an asset to see its traders.
              </p>
            ) : null}
            {traders.status === "unavailable" || traders.status === "empty" || traders.status === "error" ? (
              <StatusBlock
                message={
                  traders.status === "error"
                    ? traders.message
                    : traders.message || "No qualifying traders for this asset."
                }
                retry={traders.status === "error"}
                onRetry={() => {
                  if (assetId) rankingsCache.delete(assetId);
                  setRetryTick((value) => value + 1);
                }}
                tone={traders.status}
              />
            ) : null}
            {traders.status === "ready" ? (
              <section>
                <h3 className="text-[14px] font-semibold leading-[21px]">Top traders for {topTradersLabel}</h3>
                <ul className="mt-2">
                  {traders.data.map((row, index) => {
                    const name = row.name || `Trader ${row.traderId}`;
                    const positions =
                      row.evaluatedPositions == null ? "Evaluated positions unavailable" : `${formatCount(row.evaluatedPositions)} evaluated positions`;
                    return (
                      <li key={row.traderId} className={cn(index ? cn("border-t", DIVIDER) : "")}>
                        <button
                          type="button"
                          className={cn("flex w-full items-center gap-3 py-3 text-left", FOCUS)}
                          onClick={() => setInspect({ id: row.traderId, name })}
                          data-research-trader={row.traderId}
                        >
                          <span className={cn("w-5 shrink-0 text-[12px] tabular-nums", SECONDARY)}>{row.rank ?? index + 1}</span>
                          {row.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={row.avatarUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" />
                          ) : (
                            <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full border text-[11px]", DIVIDER, INSET)}>
                              {name.slice(0, 1)}
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] font-medium leading-[21px]">{name}</span>
                            <span className={cn("block text-[12px] leading-4", SECONDARY)}>
                              {positions}
                              {row.winRatePercentage != null ? ` · Win rate ${formatPct(row.winRatePercentage)}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 text-[14px] tabular-nums leading-[21px]">{formatSignedPct(row.medianReturnPercentage)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <Methodology>
                  Ranked by 30-day return measured after each position opened. A trader needs at least 10 scored positions. The default lookback for openings is 12 months.
                </Methodology>
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      {postUrl && tab === "theses" ? (
        <a
          href={postUrl}
          target="_blank"
          rel="noreferrer"
          className={cn("mt-4 inline-flex h-8 items-center gap-1 text-[13px] font-medium hover:underline", FOCUS)}
          data-thesis-original-post=""
        >
          View original post
          <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      ) : null}

      <InspectTraderDialog
        open={Boolean(inspect)}
        onOpenChange={(next) => {
          if (!next) setInspect(null);
        }}
        traderId={inspect?.id}
        fallbackName={inspect?.name}
        rankSnapshot={null}
        elevated
      />

      <style>{`
        @keyframes thesis-drawer-in {
          from { transform: translateX(12px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .thesis-drawer-slide { animation: thesis-drawer-in 180ms ease-out; }
        @media (prefers-reduced-motion: reduce) {
          .thesis-drawer-slide { animation: none; }
        }
      `}</style>
    </aside>
  );
}
