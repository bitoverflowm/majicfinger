"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const WINDOWS = ["1D", "7D", "30D"] as const;
const WINDOW_DAYS: Record<(typeof WINDOWS)[number], number> = { "1D": 1, "7D": 7, "30D": 30 };

type SourceIdentity = {
  platform?: string | null;
  displayName?: string | null;
  handle?: string | null;
  avatarUrl?: string | null;
  profileUrl?: string | null;
  audienceCount?: number | null;
};

type TraderIdentity = {
  id?: number;
  name?: string | null;
  avatarUrl?: string | null;
  source?: SourceIdentity | null;
};

type WindowStats = {
  averageReturnPercentage?: number | null;
  medianReturnPercentage?: number | null;
  winRatePercentage?: number | null;
  sharpeRatio?: number | null;
  coverage?: {
    sampledPositionsCount?: number | null;
    scoredPositionsCount?: number | null;
  } | null;
};

type AssetFocus = {
  assetId?: number | null;
  sharePercentage?: number | null;
};

type TraderStats = {
  tags?: { name?: string | null }[];
  summary?: {
    timeBasedPerformances?: Record<string, WindowStats | undefined>;
    assetFocus?: AssetFocus[];
    directionBias?: {
      label?: string | null;
      longPercentage?: number | null;
      shortPercentage?: number | null;
    } | null;
  } | null;
};

type ListedAsset = {
  id: number;
  symbol: string;
  name: string;
  logoUrl?: string | null;
};

type SampleRange = {
  startTime?: string | null;
  endTime?: string | null;
};

type RecentCall = {
  key: string;
  asset: string;
  kind: "trade" | "view";
  action: string;
  direction: string | null;
  writtenAt: string | null;
  url: string | null;
};

function finite(value: unknown) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatMetric(value: unknown, suffix = "") {
  const number = finite(value);
  if (number == null) return "—";
  const rounded = Math.round(number * 10) / 10;
  const sign = suffix === "%" && rounded > 0 ? "+" : "";
  return `${sign}${rounded}${suffix}`;
}

function formatPercentPlain(value: unknown) {
  const number = finite(value);
  if (number == null) return "—";
  return `${Math.round(number * 10) / 10}%`;
}

function compactAudience(value: unknown) {
  const number = finite(value);
  if (number == null || number < 0) return null;
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(number);
}

function platformLabel(platform: unknown) {
  const value = String(platform || "").trim().toUpperCase();
  if (value === "X" || value === "TWITTER") return "X";
  if (value === "TELEGRAM") return "Telegram";
  return value || null;
}

function formatWhen(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatRange(range: SampleRange | null) {
  if (!range) return null;
  const start = range.startTime ? new Date(range.startTime) : null;
  const end = range.endTime ? new Date(range.endTime) : null;
  const startOk = start && !Number.isNaN(start.getTime());
  const endOk = end && !Number.isNaN(end.getTime());
  if (!startOk && !endOk) return null;
  const fmt = (date: Date) =>
    date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (startOk && endOk) return `${fmt(start)} – ${fmt(end)}`;
  return startOk ? fmt(start) : endOk ? fmt(end) : null;
}

function callRows(item: Record<string, unknown>, index: number): RecentCall[] {
  const writtenAt = item.writtenAt ? String(item.writtenAt) : null;
  const source = item.source && typeof item.source === "object" ? (item.source as Record<string, unknown>) : null;
  const url = source?.url ? String(source.url) : null;
  const rows: RecentCall[] = [];
  const events = Array.isArray(item.events) ? item.events : [];
  const views = Array.isArray(item.views) ? item.views : [];
  events.forEach((event, eventIndex) => {
    if (!event || typeof event !== "object") return;
    const record = event as Record<string, unknown>;
    const asset = record.asset && typeof record.asset === "object" ? (record.asset as Record<string, unknown>) : null;
    const symbol = String(asset?.symbol || "").trim();
    if (!symbol) return;
    rows.push({
      key: `${index}-trade-${eventIndex}`,
      asset: symbol,
      kind: "trade",
      action: String(record.type || record.action || "Trade"),
      direction: record.direction ? String(record.direction) : null,
      writtenAt,
      url,
    });
  });
  views.forEach((view, viewIndex) => {
    if (!view || typeof view !== "object") return;
    const record = view as Record<string, unknown>;
    const asset = record.asset && typeof record.asset === "object" ? (record.asset as Record<string, unknown>) : null;
    const symbol = String(asset?.symbol || "").trim();
    if (!symbol) return;
    rows.push({
      key: `${index}-view-${viewIndex}`,
      asset: symbol,
      kind: "view",
      action: "View",
      direction: record.direction ? String(record.direction) : null,
      writtenAt,
      url,
    });
  });
  return rows;
}

export function InspectTraderDialog({
  open,
  onOpenChange,
  traderId,
  fallbackName,
  rankSnapshot,
  elevated = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  traderId?: number | null;
  fallbackName?: string | null;
  elevated?: boolean;
  rankSnapshot?: {
    rank?: number | null;
    scoredPositionsCount?: number | null;
    averageReturnPercentage?: number | null;
    medianReturnPercentage?: number | null;
    winRatePercentage?: number | null;
    sharpeRatio?: number | null;
  } | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trader, setTrader] = useState<TraderIdentity | null>(null);
  const [stats, setStats] = useState<TraderStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [sampleRange, setSampleRange] = useState<SampleRange | null>(null);
  const [windowId, setWindowId] = useState<(typeof WINDOWS)[number]>("30D");
  const [assets, setAssets] = useState<ListedAsset[]>([]);
  const [callsOpen, setCallsOpen] = useState(false);
  const [callsLoading, setCallsLoading] = useState(false);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [calls, setCalls] = useState<RecentCall[] | null>(null);
  const loadSeq = useRef(0);
  const callsSeq = useRef(0);
  const callsLoadedFor = useRef<number | null>(null);

  useEffect(() => {
    if (!open || !traderId) return undefined;
    const seq = ++loadSeq.current;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setTrader(null);
    setStats(null);
    setStatsError(null);
    setSampleRange(null);
    setWindowId("30D");
    setAssets([]);
    setCallsOpen(false);
    setCallsLoading(false);
    setCallsError(null);
    setCalls(null);
    callsSeq.current += 1;
    callsLoadedFor.current = null;

    void fetch(`/api/centaur/trader?traderId=${traderId}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || body?.success !== true) {
          throw new Error(body?.error?.message || "Could not load trader.");
        }
        if (controller.signal.aborted || seq !== loadSeq.current) return;
        const nextStats = (body?.data?.stats || null) as TraderStats | null;
        setTrader(body?.data?.trader || null);
        setStats(nextStats);
        setStatsError(body?.data?.statsError || null);
        setSampleRange(body?.data?.sampleRange || null);
        const focus = Array.isArray(nextStats?.summary?.assetFocus) ? nextStats.summary.assetFocus : [];
        const ids = focus
          .map((item) => Number(item?.assetId))
          .filter((id) => Number.isSafeInteger(id) && id > 0)
          .slice(0, 5);
        if (!ids.length) return;
        const assetResponse = await fetch(`/api/centaur/assets?assetIds=${ids.join(",")}&limit=5`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const assetBody = await assetResponse.json().catch(() => null);
        if (controller.signal.aborted || seq !== loadSeq.current) return;
        if (!assetResponse.ok || assetBody?.success !== true) {
          setAssets([]);
          return;
        }
        const results = Array.isArray(assetBody?.data?.results) ? assetBody.data.results : [];
        setAssets(
          results
            .map((row: Record<string, unknown>) => ({
              id: Number(row.id),
              symbol: String(row.symbol || "").trim(),
              name: String(row.name || "").trim(),
              logoUrl: row.logoUrl ? String(row.logoUrl) : null,
            }))
            .filter((row: ListedAsset) => Number.isSafeInteger(row.id) && row.id > 0 && row.symbol),
        );
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || seq !== loadSeq.current) return;
        setError(err instanceof Error ? err.message : "Could not load trader.");
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === loadSeq.current) setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, traderId]);

  useEffect(() => {
    if (!open || !callsOpen || !traderId) return undefined;
    if (callsLoadedFor.current === traderId && calls) return undefined;
    const seq = ++callsSeq.current;
    const controller = new AbortController();
    setCallsLoading(true);
    setCallsError(null);
    setCalls(null);
    void fetch(`/api/centaur/feed?traderIds=${traderId}&kinds=trade,view&limit=3`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || body?.success !== true) {
          throw new Error(body?.error?.message || "Could not load recent calls.");
        }
        if (controller.signal.aborted || seq !== callsSeq.current) return;
        const results = Array.isArray(body?.data?.results) ? body.data.results : [];
        setCalls(results.flatMap((item: Record<string, unknown>, index: number) => callRows(item, index)));
        callsLoadedFor.current = traderId;
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || seq !== callsSeq.current) return;
        setCallsError(err instanceof Error ? err.message : "Could not load recent calls.");
        setCalls([]);
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === callsSeq.current) setCallsLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [open, callsOpen, traderId, calls]);

  const source = trader?.source || null;
  const name = trader?.name || source?.displayName || fallbackName || "Trader";
  const avatar = trader?.avatarUrl || source?.avatarUrl || null;
  const platform = platformLabel(source?.platform);
  const handle = source?.handle ? `@${String(source.handle).replace(/^@/, "")}` : null;
  const audience = compactAudience(source?.audienceCount);
  const viewLabel = platform === "Telegram" ? "View on Telegram" : platform === "X" ? "View on X" : null;
  const performances = stats?.summary?.timeBasedPerformances || {};
  const selected = performances[windowId] || null;
  const coverage = selected?.coverage || null;
  const scored = finite(coverage?.scoredPositionsCount);
  const sampled = finite(coverage?.sampledPositionsCount);
  const bias = stats?.summary?.directionBias || null;
  const longPct = finite(bias?.longPercentage);
  const shortPct = finite(bias?.shortPercentage);
  const rangeLabel = formatRange(sampleRange);
  const tags = (Array.isArray(stats?.tags) ? stats.tags : [])
    .map((tag) => String(tag?.name || "").trim())
    .filter(Boolean);
  const focus = useMemo(() => {
    const rows = Array.isArray(stats?.summary?.assetFocus) ? stats.summary.assetFocus : [];
    const byId = new Map(assets.map((asset) => [asset.id, asset]));
    return rows
      .slice(0, 5)
      .map((item) => {
        const assetId = Number(item?.assetId);
        const asset = byId.get(assetId);
        if (!asset) return null;
        return {
          id: assetId,
          symbol: asset.symbol,
          name: asset.name,
          logoUrl: asset.logoUrl || null,
          sharePercentage: finite(item?.sharePercentage),
        };
      })
      .filter(Boolean) as Array<{
      id: number;
      symbol: string;
      name: string;
      logoUrl: string | null;
      sharePercentage: number | null;
    }>;
  }, [assets, stats]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName={elevated ? "z-[70]" : undefined}
        className={
          elevated
            ? "z-[70] max-h-[90vh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto border-zinc-800 bg-zinc-950 p-5 text-zinc-50 [&>button]:text-zinc-300 [&>button]:opacity-100"
            : "max-h-[90vh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto border-zinc-800 bg-zinc-950 p-5 text-zinc-50 [&>button]:text-zinc-300 [&>button]:opacity-100"
        }
        data-inspect-trader-modal=""
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>Public signals tracked by Centaur.</DialogDescription>
        </DialogHeader>
        {loading ? <p className="text-sm text-zinc-400">Loading trader…</p> : null}
        {error ? <p className="text-sm text-zinc-100">{error}</p> : null}
        {!loading && !error ? (
          <div className="space-y-5">
            <div className="flex items-start gap-3 pr-8">
              <div className="size-12 shrink-0 overflow-hidden rounded-full border border-zinc-700 bg-zinc-900">
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} alt="" className="size-full object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-xs font-semibold text-zinc-400">
                    {String(name).slice(0, 2)}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold text-zinc-50">{name}</p>
                <p className="text-sm leading-snug text-zinc-400">
                  {[platform, handle, audience ? `${audience} followers` : null].filter(Boolean).join(" · ")}
                </p>
                {viewLabel && source?.profileUrl ? (
                  <a
                    href={source.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex rounded-full border border-zinc-600 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-900"
                  >
                    {viewLabel}
                  </a>
                ) : null}
              </div>
            </div>

            {rankSnapshot &&
            (rankSnapshot.rank != null ||
              rankSnapshot.sharpeRatio != null ||
              rankSnapshot.medianReturnPercentage != null ||
              rankSnapshot.winRatePercentage != null) ? (
              <section className="space-y-2" data-inspect-rank-snapshot="">
                <h3 className="text-sm font-semibold text-zinc-50">Current Centaur rank</h3>
                <div className="grid grid-cols-2 gap-2">
                  {rankSnapshot.rank != null ? (
                    <Metric label="30D rank" value={`#${Math.round(rankSnapshot.rank)}`} />
                  ) : null}
                  {rankSnapshot.sharpeRatio != null ? (
                    <Metric label="Sharpe" value={String(Math.round(rankSnapshot.sharpeRatio * 100) / 100)} />
                  ) : null}
                  {rankSnapshot.medianReturnPercentage != null ? (
                    <Metric label="Median return" value={formatMetric(rankSnapshot.medianReturnPercentage, "%")} />
                  ) : null}
                  {rankSnapshot.winRatePercentage != null ? (
                    <Metric label="Win rate" value={formatPercentPlain(rankSnapshot.winRatePercentage)} />
                  ) : null}
                </div>
                <p className="text-xs leading-relaxed text-zinc-500">
                  Rank uses 30-day average return among traders with at least 10 scored positions. Sharpe, median
                  return, and win rate come from that same ranking sample.
                </p>
              </section>
            ) : null}

            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-zinc-50">Signal track record</h3>
                <div className="flex rounded-full bg-zinc-900 p-0.5">
                  {WINDOWS.map((window) => (
                    <button
                      key={window}
                      type="button"
                      onClick={() => setWindowId(window)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        windowId === window ? "bg-violet-500 text-white" : "text-zinc-400"
                      }`}
                    >
                      {window}
                    </button>
                  ))}
                </div>
              </div>
              {statsError ? <p className="text-sm text-zinc-300">{statsError}</p> : null}
              {!stats && !statsError ? <p className="text-sm text-zinc-400">No track record returned.</p> : null}
              {stats ? (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="grid grid-cols-3 gap-2">
                        <Metric label="Avg. return" value={formatMetric(selected?.averageReturnPercentage, "%")} />
                        <Metric label="Win rate" value={formatPercentPlain(selected?.winRatePercentage)} />
                        <Metric
                          label="Positions scored"
                          value={scored != null && sampled != null ? `${scored} of ${sampled}` : "—"}
                        />
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>Return measured {WINDOW_DAYS[windowId]} days after open.</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : null}
              {stats ? (
                <p className="text-xs text-zinc-400">
                  Median {formatMetric(selected?.medianReturnPercentage, "%")} · Sharpe{" "}
                  {finite(selected?.sharpeRatio) == null ? "—" : Math.round(Number(selected?.sharpeRatio) * 10) / 10}
                </p>
              ) : null}
              {rangeLabel ? <p className="text-xs text-zinc-500">Sample {rangeLabel}</p> : null}
              {tags.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span key={tag} className="rounded-full border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-300">
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-zinc-50">Direction</h3>
                <span className="text-xs capitalize text-zinc-300">{bias?.label || "—"}</span>
              </div>
              <p className="text-xs text-zinc-500">Sample split, not current exposure.</p>
              <div className="flex h-2 overflow-hidden rounded-full bg-zinc-800">
                <div className="bg-emerald-400" style={{ width: `${longPct == null ? 0 : Math.max(0, Math.min(100, longPct))}%` }} />
                <div className="bg-rose-400" style={{ width: `${shortPct == null ? 0 : Math.max(0, Math.min(100, shortPct))}%` }} />
              </div>
              <div className="flex justify-between text-xs text-zinc-300">
                <span>Long {formatPercentPlain(longPct)}</span>
                <span>Short {formatPercentPlain(shortPct)}</span>
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-zinc-50">Asset focus</h3>
              {focus.length ? (
                <div className="flex flex-wrap gap-2">
                  {focus.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                      title={asset.name}
                    >
                      {asset.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={asset.logoUrl} alt="" className="size-4 rounded-full object-cover" />
                      ) : null}
                      <span className="font-medium">{asset.symbol}</span>
                      <span className="text-zinc-400">{formatPercentPlain(asset.sharePercentage)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">No resolved asset focus.</p>
              )}
            </section>

            <section className="space-y-2">
              <button
                type="button"
                className="text-sm font-medium text-zinc-100"
                onClick={() => setCallsOpen((value) => !value)}
              >
                {callsOpen ? "Hide recent calls" : "View recent calls →"}
              </button>
              {callsOpen ? (
                <div className="space-y-2">
                  {callsLoading ? <p className="text-xs text-zinc-400">Loading recent calls…</p> : null}
                  {callsError ? <p className="text-xs text-zinc-300">{callsError}</p> : null}
                  {!callsLoading && calls && calls.length === 0 && !callsError ? (
                    <p className="text-xs text-zinc-400">No recent calls in Centaur’s feed.</p>
                  ) : null}
                  {calls?.map((call) => (
                    <div key={call.key} className="rounded-lg border border-zinc-800 px-3 py-2 text-xs text-zinc-200">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-zinc-50">
                          {call.kind === "view" ? "View" : call.action} · {call.asset}
                          {call.direction ? ` · ${call.direction}` : ""}
                        </span>
                        {call.url ? (
                          <a href={call.url} target="_blank" rel="noreferrer" className="text-zinc-400 underline-offset-2 hover:underline">
                            Post
                          </a>
                        ) : null}
                      </div>
                      {formatWhen(call.writtenAt) ? <p className="mt-1 text-zinc-500">{formatWhen(call.writtenAt)}</p> : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            <p className="text-xs italic text-zinc-500">Based on public signals tracked by Centaur. Not account P&amp;L.</p>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-zinc-900 px-2 py-3 text-center">
      <p className="text-lg font-semibold text-zinc-50">{value}</p>
      <p className="mt-1 text-[11px] text-zinc-400">{label}</p>
    </div>
  );
}
