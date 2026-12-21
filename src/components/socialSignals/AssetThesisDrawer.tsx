"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";

import { thesisAuthorLine } from "@/lib/centaur/theses";
import { thesisResponseIsCurrent } from "@/lib/socialSignals/thesisAsset";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_TONE = "bg-[#e4ddd4] dark:bg-[#2a2622]";
const CLIENT_CACHE_TTL_MS = 25_000;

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

type LoadState =
  | { status: "idle" | "loading" }
  | { status: "choose" }
  | { status: "unavailable"; message: string }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ThesisPayload };

const clientCache = new Map<number, { at: number; data: ThesisPayload }>();

function cacheGet(assetId: number) {
  const hit = clientCache.get(assetId);
  if (!hit) return null;
  if (Date.now() - hit.at > CLIENT_CACHE_TTL_MS) {
    clientCache.delete(assetId);
    return null;
  }
  return hit.data;
}

function formatAsOf(value?: string | null) {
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
        <p key={`${index}-${part.slice(0, 24)}`} className="text-[15px] leading-[1.6] text-[#1c1916] dark:text-[#f4efe8]">
          {part}
        </p>
      ))}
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
  const requestSeq = useRef(0);
  const currentAssetIdRef = useRef<number | null>(null);
  const [load, setLoad] = useState<LoadState>({ status: "idle" });
  const [retryTick, setRetryTick] = useState(0);

  const assetId = asset?.id ?? null;
  currentAssetIdRef.current = assetId;
  const symbol = asset?.symbol || asset?.name || (assetId ? `Asset ${assetId}` : null);

  useEffect(() => {
    if (!open) return;
    headingRef.current?.focus();
  }, [open, stacked]);

  useEffect(() => {
    if (!open) return undefined;
    if (!assetId) {
      setLoad(needsSelector ? { status: "choose" } : { status: "unavailable", message: "Thesis unavailable for this asset." });
      return undefined;
    }
    const cached = cacheGet(assetId);
    if (cached) {
      setLoad(cached.theses?.length ? { status: "ready", data: cached } : { status: "empty" });
      return undefined;
    }
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    const controller = new AbortController();
    setLoad({ status: "loading" });
    void (async () => {
      try {
        const response = await fetch(`/api/centaur/theses?assetId=${assetId}`, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        const body = await response.json().catch(() => null);
        if (!thesisResponseIsCurrent(assetId, currentAssetIdRef.current, seq, requestSeq.current)) return;
        if (response.status === 401 || response.status === 403 || body?.error?.code === "THESIS_UNAVAILABLE") {
          setLoad({ status: "unavailable", message: "Thesis unavailable for this asset." });
          return;
        }
        if (!response.ok || body?.success !== true) {
          setLoad({
            status: "error",
            message: body?.error?.message || "Could not load the thesis.",
          });
          return;
        }
        const data = (body.data || {}) as ThesisPayload;
        if (Number(data.assetId) !== assetId) return;
        clientCache.set(assetId, { at: Date.now(), data });
        setLoad(Array.isArray(data.theses) && data.theses.length ? { status: "ready", data } : { status: "empty" });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (!thesisResponseIsCurrent(assetId, currentAssetIdRef.current, seq, requestSeq.current)) return;
        setLoad({
          status: "error",
          message: error instanceof Error ? error.message : "Could not load the thesis.",
        });
      }
    })();
    return () => controller.abort();
  }, [open, assetId, needsSelector, retryTick]);

  if (!open) return null;

  const ready = load.status === "ready" ? load.data : null;
  const lead = ready?.lead || ready?.theses?.[0] || null;
  const extra = (ready?.theses || []).filter((row) => row.id !== lead?.id);
  const author = thesisAuthorLine(ready?.backers);
  const asOf = formatAsOf(ready?.generation?.asOfDay || lead?.lastSupportAt);
  const sourceBits = [author, asOf ? `As of ${asOf}` : null].filter(Boolean);

  return (
    <aside
      className={cn(
        "flex min-h-0 flex-col rounded-[22px] border border-[#e4ddd4] bg-[#f7f4ef] text-[#1c1916] shadow-2xl dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8]",
        stacked
          ? "absolute inset-0 z-10 min-h-[80vh] w-full overflow-hidden p-4 sm:p-5"
          : "thesis-drawer-slide h-[min(80vh,calc(100dvh-6vh))] w-[400px] max-w-[420px] shrink-0 self-start overflow-hidden p-4 sm:p-5",
      )}
      data-thesis-drawer=""
      data-thesis-asset={assetId || ""}
      data-thesis-stacked={stacked ? "true" : "false"}
      role="dialog"
      aria-labelledby={headingId}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {stacked ? (
            <button
              type="button"
              className="mb-3 inline-flex h-8 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium text-[#1c1916] hover:bg-[#e7dfd4] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8] dark:hover:bg-[#2a2520]"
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
              Thesis
            </h2>
            {symbol ? (
              <span
                className="inline-flex h-6 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-2 font-mono text-[11px] text-[#5c554c] dark:border-[#34302b] dark:bg-[#24201c] dark:text-[#c8c0b6]"
                data-thesis-asset-chip=""
              >
                {symbol}
              </span>
            ) : null}
          </div>
          {sourceBits.length ? (
            <p className="mt-2 text-[13px] leading-5 text-[#6f675e] dark:text-[#9a9288]" data-thesis-source="">
              {sourceBits.join(" · ")}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-[#ddd4c8] text-[#5c554c] dark:border-[#3a342e] dark:text-[#c8c0b6]"
          aria-label="Close thesis"
          onClick={onClose}
          data-thesis-close=""
        >
          <X className="size-4" />
        </button>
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
                  active
                    ? "border-[#1c1916] bg-[#1c1916] text-[#f7f4ef] dark:border-[#f4efe8] dark:bg-[#f4efe8] dark:text-[#161310]"
                    : "border-[#ddd4c8] bg-[#efe8df] text-[#1c1916] dark:border-[#3a342e] dark:bg-[#221e1a] dark:text-[#f4efe8]",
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

      <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1" data-thesis-body="">
        {load.status === "loading" || load.status === "idle" ? (
          <div className="space-y-3" data-thesis-skeleton="" aria-busy="true">
            <Skeleton className={cn("h-4 w-2/3", SKELETON_TONE)} />
            <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
            <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
            <Skeleton className={cn("h-3 w-4/5", SKELETON_TONE)} />
            <Skeleton className={cn("h-3 w-full", SKELETON_TONE)} />
          </div>
        ) : null}

        {load.status === "choose" ? (
          <p className="text-[15px] leading-[1.6] text-[#3f3832] dark:text-[#d8d0c6]" data-thesis-choose="">
            Choose an asset to read its thesis.
          </p>
        ) : null}

        {load.status === "unavailable" ? (
          <p className="text-[15px] leading-[1.6] text-[#3f3832] dark:text-[#d8d0c6]" data-thesis-unavailable="">
            {load.message}
          </p>
        ) : null}

        {load.status === "empty" ? (
          <p className="text-[15px] leading-[1.6] text-[#3f3832] dark:text-[#d8d0c6]" data-thesis-empty="">
            No live thesis for this asset.
          </p>
        ) : null}

        {load.status === "error" ? (
          <div data-thesis-error="">
            <p className="text-[15px] leading-[1.6] text-[#3f3832] dark:text-[#d8d0c6]">{load.message}</p>
            <button
              type="button"
              className="mt-3 inline-flex h-8 items-center rounded-full border border-[#ddd4c8] bg-[#efe8df] px-3 text-[12px] font-medium dark:border-[#3a342e] dark:bg-[#221e1a]"
              onClick={() => {
                if (assetId) clientCache.delete(assetId);
                setRetryTick((value) => value + 1);
              }}
              data-thesis-retry=""
            >
              Retry
            </button>
          </div>
        ) : null}

        {load.status === "ready" && lead ? (
          <article className="space-y-5" data-thesis-ready="" data-thesis-id={lead.id}>
            {lead.title ? (
              <h3 className="text-[16px] font-semibold leading-6 text-[#1c1916] dark:text-[#f4efe8]">{lead.title}</h3>
            ) : null}
            <p className="text-[13px] leading-5 text-[#6f675e] dark:text-[#9a9288]">
              {[sideLabel(lead.side), lead.category, lead.status].filter(Boolean).join(" · ")}
            </p>
            <Paragraphs parts={lead.statementParagraphs} />
            {lead.mustBeTrueParagraphs?.length ? (
              <section className="space-y-2">
                <h4 className="text-[14px] font-semibold text-[#1c1916] dark:text-[#f4efe8]">Must be true</h4>
                <Paragraphs parts={lead.mustBeTrueParagraphs} />
              </section>
            ) : null}
            {lead.wrongIfParagraphs?.length ? (
              <section className="space-y-2">
                <h4 className="text-[14px] font-semibold text-[#1c1916] dark:text-[#f4efe8]">Wrong if</h4>
                <Paragraphs parts={lead.wrongIfParagraphs} />
              </section>
            ) : null}
            {ready?.contextNote?.paragraphs?.length ? (
              <section className="space-y-2" data-thesis-context="">
                <h4 className="text-[14px] font-semibold text-[#1c1916] dark:text-[#f4efe8]">Latest check</h4>
                <Paragraphs parts={ready.contextNote.paragraphs} />
                {ready.contextNote.citations?.length ? (
                  <ul className="space-y-1.5">
                    {ready.contextNote.citations.map((citation, index) => (
                      <li key={`${citation.url || citation.title || index}`} className="text-[14px] leading-[1.6]">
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
              <section className="space-y-5 border-t border-[#e4ddd4] pt-5 dark:border-[#2c2824]" data-thesis-more="">
                {extra.map((row) => (
                  <article key={row.id} className="space-y-3">
                    {row.title ? (
                      <h3 className="text-[16px] font-semibold leading-6 text-[#1c1916] dark:text-[#f4efe8]">{row.title}</h3>
                    ) : null}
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

      {postUrl ? (
        <a
          href={postUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex h-8 items-center gap-1 text-[13px] font-medium text-[#1c1916] hover:underline dark:text-[#f4efe8]"
          data-thesis-original-post=""
        >
          View original post
          <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      ) : null}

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
