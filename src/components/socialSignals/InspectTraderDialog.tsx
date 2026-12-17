"use client";

import { useEffect, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
  slug?: string | null;
  avatarUrl?: string | null;
  source?: SourceIdentity | null;
};

type WindowStats = {
  averageReturnPercentage?: number | null;
  medianReturnPercentage?: number | null;
  winRatePercentage?: number | null;
  sharpeRatio?: number | null;
  positionsCount?: number | null;
};

type TraderStats = {
  tags?: { category?: string; name?: string }[];
  summary?: {
    timeBasedPerformances?: Record<string, WindowStats | undefined>;
    assetFocus?: unknown;
    directionBias?: {
      label?: string | null;
      longCount?: number | null;
      shortCount?: number | null;
      longPercentage?: number | null;
      shortPercentage?: number | null;
    } | null;
  } | null;
};

function present(value: unknown) {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

function formatNumber(value: unknown, suffix = "") {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const rounded = Math.round(number * 10) / 10;
  return `${rounded}${suffix}`;
}

function Row({ label, value }: { label: string; value?: string | number | null }) {
  if (!present(value)) return null;
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/60 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

export function InspectTraderDialog({
  open,
  onOpenChange,
  traderId,
  fallbackName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  traderId?: number | null;
  fallbackName?: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trader, setTrader] = useState<TraderIdentity | null>(null);
  const [stats, setStats] = useState<TraderStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !traderId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTrader(null);
    setStats(null);
    setStatsError(null);
    void fetch(`/api/centaur/trader?traderId=${traderId}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || body?.success !== true) {
          throw new Error(body?.error?.message || "Could not load trader.");
        }
        if (cancelled) return;
        setTrader(body?.data?.trader || null);
        setStats(body?.data?.stats || null);
        setStatsError(body?.data?.statsError || null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load trader.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, traderId]);

  const source = trader?.source || null;
  const name = trader?.name || source?.displayName || fallbackName || "Trader";
  const avatar = trader?.avatarUrl || source?.avatarUrl || null;
  const performances = stats?.summary?.timeBasedPerformances || {};
  const bias = stats?.summary?.directionBias || null;
  const focus = Array.isArray(stats?.summary?.assetFocus) ? stats.summary.assetFocus : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto bg-background text-foreground" data-inspect-trader-modal="">
        <DialogHeader>
          <DialogTitle>Inspect Trader</DialogTitle>
          <DialogDescription>Trader fields returned by Centaur for this post.</DialogDescription>
        </DialogHeader>
        {loading ? <p className="text-sm text-muted-foreground">Loading trader…</p> : null}
        {error ? <p className="text-sm text-foreground">{error}</p> : null}
        {!loading && !error ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="size-12 overflow-hidden rounded-full border border-border bg-muted">
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatar} alt="" className="size-full object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-xs font-semibold text-muted-foreground">
                    {String(name).slice(0, 2)}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{name}</p>
                {source?.handle ? <p className="truncate text-sm text-muted-foreground">@{String(source.handle).replace(/^@/, "")}</p> : null}
              </div>
            </div>
            <div>
              <Row label="Trader id" value={trader?.id ?? traderId ?? null} />
              <Row label="Slug" value={trader?.slug || null} />
              <Row label="Source name" value={source?.displayName || null} />
              <Row label="Platform" value={source?.platform || null} />
              <Row label="Handle" value={source?.handle || null} />
              <Row label="Audience" value={source?.audienceCount ?? null} />
              {source?.profileUrl ? (
                <div className="flex items-start justify-between gap-3 border-b border-border/60 py-1.5 text-sm">
                  <span className="text-muted-foreground">Profile</span>
                  <a href={source.profileUrl} target="_blank" rel="noreferrer" className="truncate text-right font-medium text-foreground underline-offset-2 hover:underline">
                    {source.profileUrl}
                  </a>
                </div>
              ) : null}
            </div>
            {statsError ? <p className="text-sm text-foreground">{statsError}</p> : null}
            {stats ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Trader stats</p>
                {(["1D", "7D", "30D"] as const).map((window) => {
                  const row = performances[window];
                  if (!row) return null;
                  const parts = [
                    formatNumber(row.averageReturnPercentage, "%") ? `avg ${formatNumber(row.averageReturnPercentage, "%")}` : null,
                    formatNumber(row.medianReturnPercentage, "%") ? `median ${formatNumber(row.medianReturnPercentage, "%")}` : null,
                    formatNumber(row.winRatePercentage, "%") ? `win ${formatNumber(row.winRatePercentage, "%")}` : null,
                    formatNumber(row.sharpeRatio) ? `Sharpe ${formatNumber(row.sharpeRatio)}` : null,
                    row.positionsCount != null ? `${row.positionsCount} positions` : null,
                  ].filter(Boolean);
                  if (!parts.length) return null;
                  return <Row key={window} label={window} value={parts.join(" · ")} />;
                })}
                {bias?.label || bias?.longPercentage != null || bias?.shortPercentage != null ? (
                  <Row
                    label="Direction bias"
                    value={[
                      bias.label,
                      formatNumber(bias.longPercentage, "%") ? `long ${formatNumber(bias.longPercentage, "%")}` : null,
                      formatNumber(bias.shortPercentage, "%") ? `short ${formatNumber(bias.shortPercentage, "%")}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ) : null}
                {focus.length ? (
                  <Row
                    label="Asset focus"
                    value={focus
                      .map((item) => {
                        if (!item || typeof item !== "object") return null;
                        const record = item as Record<string, unknown>;
                        const assetId = Number(record.assetId);
                        if (!Number.isSafeInteger(assetId) || assetId <= 0) return null;
                        const share = formatNumber(record.sharePercentage, "%");
                        return share ? `asset ${assetId} (${share})` : `asset ${assetId}`;
                      })
                      .filter(Boolean)
                      .join(", ")}
                  />
                ) : null}
                {Array.isArray(stats.tags) && stats.tags.length ? (
                  <Row
                    label="Tags"
                    value={stats.tags
                      .map((tag) => [tag.category, tag.name].filter(Boolean).join(": "))
                      .filter(Boolean)
                      .join(", ")}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
