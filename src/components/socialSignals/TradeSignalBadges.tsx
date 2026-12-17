"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import { cn } from "@/lib/utils";

export type TradeBadgeAsset = {
  symbol?: string | null;
  name?: string | null;
  logoUrl?: string | null;
};

export type PositionMark = {
  positionId: number;
  openPrice?: number | null;
  quoteSymbol?: string | null;
  currentReturnPercentage?: number | null;
  windowReturn?: { window: string; returnPercentage: number } | null;
};

const positionMarkCache = new Map<number, PositionMark>();
const positionMarkInflight = new Map<string, Promise<void>>();

function finiteNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function formatEntryPrice(price?: number | null, quote?: string | null) {
  const value = finiteNumber(price);
  if (value == null) return null;
  const formatted = new Intl.NumberFormat("en", {
    maximumFractionDigits: Math.abs(value) >= 100 ? 2 : 8,
  }).format(value);
  const quoteSymbol = String(quote || "").trim().toUpperCase();
  if (quoteSymbol === "USD" || quoteSymbol === "USDT" || quoteSymbol === "USDC") return `$${formatted}`;
  if (quoteSymbol) return `${formatted} ${quoteSymbol}`;
  return formatted;
}

export function formatPnlPercent(value?: number | null) {
  const number = finiteNumber(value);
  if (number == null) return null;
  const rounded = Math.round(number * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}%`;
}

export async function loadPositionMarks(positionIds: number[], traderIds: number[]) {
  const ids = [...new Set(positionIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
  const missing = ids.filter((id) => !positionMarkCache.has(id));
  if (!missing.length) return;
  const traders = [...new Set(traderIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
  const key = `${missing.join(",")}|${traders.join(",")}`;
  const existing = positionMarkInflight.get(key);
  if (existing) {
    await existing;
    return;
  }
  const job = (async () => {
    const params = new URLSearchParams({ positionIds: missing.join(",") });
    if (traders.length) params.set("traderIds", traders.join(","));
    const response = await fetch(`/api/centaur/positions?${params}`, { cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.success !== true) return;
    for (const row of Array.isArray(body?.data?.results) ? body.data.results : []) {
      const id = Number(row?.positionId);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      positionMarkCache.set(id, {
        positionId: id,
        openPrice: finiteNumber(row?.openPrice),
        quoteSymbol: row?.quoteSymbol ? String(row.quoteSymbol) : null,
        currentReturnPercentage: finiteNumber(row?.currentReturnPercentage),
        windowReturn:
          row?.windowReturn && finiteNumber(row.windowReturn.returnPercentage) != null
            ? {
                window: String(row.windowReturn.window || ""),
                returnPercentage: finiteNumber(row.windowReturn.returnPercentage) as number,
              }
            : null,
      });
    }
  })().finally(() => {
    positionMarkInflight.delete(key);
  });
  positionMarkInflight.set(key, job);
  await job;
}

export function positionMark(positionId?: number | null) {
  const id = Number(positionId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return positionMarkCache.get(id) || null;
}

function AssetLogo({ logoUrl, symbol }: { logoUrl?: string | null; symbol: string }) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      className="size-4 shrink-0 rounded-full object-cover"
      onError={() => setFailed(true)}
    />
  );
}

export function TradeSignalBadgeRow({
  direction,
  asset,
  entryPrice,
  entryQuote,
  pnlPercent,
  pnlWindow,
  retrospective,
  selected,
  onSelect,
}: {
  direction?: string | null;
  asset?: TradeBadgeAsset | null;
  entryPrice?: number | null;
  entryQuote?: string | null;
  pnlPercent?: number | null;
  pnlWindow?: string | null;
  retrospective?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const side = String(direction || "").trim().toLowerCase();
  const symbol = String(asset?.symbol || "").trim();
  const entry = formatEntryPrice(entryPrice, entryQuote);
  const pnl = formatPnlPercent(pnlPercent);
  const positive = (finiteNumber(pnlPercent) || 0) >= 0;
  if (side !== "long" && side !== "short" && !symbol && !entry && !pnl) return null;

  return (
    <li className="flex flex-wrap items-center gap-1.5" data-trade-badge-row="">
      {onSelect && (side === "long" || side === "short" || symbol) ? (
        <button
          type="button"
          data-asset-chip={symbol || side}
          data-asset-chip-selected={selected ? "true" : "false"}
          aria-pressed={selected}
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-1 py-0.5",
            selected ? "ring-1 ring-violet-400" : "",
          )}
        >
          {side === "long" || side === "short" ? (
            <span
              data-trade-direction={side}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold",
                side === "long" ? "bg-emerald-950 text-emerald-300" : "bg-rose-950 text-rose-300",
              )}
            >
              {side === "long" ? "Long" : "Short"}
              {side === "long" ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
            </span>
          ) : null}
          {symbol ? (
            <span
              data-trade-asset={symbol}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-2.5 py-1 text-[12px] font-semibold text-zinc-100"
            >
              <AssetLogo logoUrl={asset?.logoUrl} symbol={symbol} />
              {symbol}
            </span>
          ) : null}
        </button>
      ) : (
        <>
          {side === "long" || side === "short" ? (
            <span
              data-trade-direction={side}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold",
                side === "long" ? "bg-emerald-950 text-emerald-300" : "bg-rose-950 text-rose-300",
              )}
            >
              {side === "long" ? "Long" : "Short"}
              {side === "long" ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
            </span>
          ) : null}
          {symbol ? (
            <span
              data-trade-asset={symbol}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-2.5 py-1 text-[12px] font-semibold text-zinc-100"
            >
              <AssetLogo logoUrl={asset?.logoUrl} symbol={symbol} />
              {symbol}
            </span>
          ) : null}
        </>
      )}
      {entry ? (
        <span
          data-trade-entry=""
          className="inline-flex items-center rounded-full bg-zinc-900 px-2.5 py-1 text-[12px] font-medium text-zinc-200"
        >
          Entry: {entry}
        </span>
      ) : null}
      {pnl ? (
        <span
          data-trade-pnl=""
          className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-2.5 py-1 text-[12px] font-medium text-zinc-200"
        >
          <span className={cn("size-1.5 rounded-full", positive ? "bg-emerald-400" : "bg-rose-400")} aria-hidden />
          <span>
            P&amp;L{pnlWindow ? ` ${pnlWindow}` : ""}:{" "}
            <span className={cn("font-semibold", positive ? "text-emerald-300" : "text-rose-300")}>{pnl}</span>
          </span>
        </span>
      ) : null}
      {retrospective ? (
        <span className="rounded-full bg-zinc-800 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-zinc-200">
          Retrospective
        </span>
      ) : null}
    </li>
  );
}

export function usePositionMarks(positionIds: number[], traderIds: number[]) {
  const key = `${positionIds.join(",")}|${traderIds.join(",")}`;
  const [marks, setMarks] = useState(() => new Map(positionIds.map((id) => [id, positionMark(id)])));
  useEffect(() => {
    let cancelled = false;
    void loadPositionMarks(positionIds, traderIds).then(() => {
      if (cancelled) return;
      setMarks(new Map(positionIds.map((id) => [id, positionMark(id)])));
    });
    return () => {
      cancelled = true;
    };
    // positionIds and traderIds are represented by key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return marks;
}
