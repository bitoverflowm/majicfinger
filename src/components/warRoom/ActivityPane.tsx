"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { formatAge, venueLabel } from "./format";
import { useWarRoomTheme } from "./useWarRoomTheme";

export type ActivityRow = {
  id: string;
  kind: string;
  venue?: string | null;
  marketId?: string | null;
  title: string;
  summary?: string | null;
  occurredAt?: string | null;
  region?: string | null;
  geometry?: { type: string; coordinates: [number, number] } | null;
  sourceUrl?: string | null;
  data?: {
    notionalUsd?: number | null;
    publisher?: string | null;
    markets?: Array<Record<string, unknown>>;
    snippet?: string | null;
    traderId?: string | null;
    price?: number | null;
    fillPrice?: number | null;
    size?: number | null;
    sizeUnit?: string | null;
    action?: string | null;
    outcome?: string | null;
    traderName?: string | null;
    avatarUrl?: string | null;
  } | null;
}

const YES_COLOR = "oklch(72.3% 0.219 149.579)";
const NO_COLOR = "oklch(63.7% 0.237 25.331)";

function outcomeTone(outcome: string | null | undefined) {
  const value = String(outcome || "").trim().toLowerCase();
  if (value === "yes") return YES_COLOR;
  if (value === "no") return NO_COLOR;
  return null;
}

function outcomeWord(outcome: string | null | undefined) {
  const value = String(outcome || "").trim();
  if (!value) return null;
  const lower = value.toLowerCase();
  // Yes/No markets keep that wording. Other markets keep the venue outcome.
  if (lower === "yes") return "Yes";
  if (lower === "no") return "No";
  return value;
}

function actionWord(action: string | null | undefined) {
  const value = String(action || "").trim().toLowerCase();
  if (value === "buy") return "Buy";
  if (value === "sell") return "Sell";
  return null;
}

function formatTradeSize(size: number | null | undefined, unit: string | null | undefined, venue: string | null | undefined) {
  if (size == null || !Number.isFinite(Number(size)) || Number(size) <= 0) return null;
  const n = Number(size);
  const text = n.toLocaleString("en-US", { maximumFractionDigits: 6 });
  const shares = String(unit || "").toLowerCase() === "shares" || String(venue || "").toLowerCase() === "polymarket";
  const noun = shares ? (n === 1 ? "share" : "shares") : n === 1 ? "contract" : "contracts";
  return `${text} ${noun}`;
}

function formatTradePrice(price: number | null | undefined) {
  if (price == null || !Number.isFinite(Number(price))) return null;
  return `${Math.round(Number(price) * 100)}¢`;
}

function traderInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = (parts[0]?.[0] || "") + (parts[1]?.[0] || "");
  return (letters || name.slice(0, 2)).toUpperCase();
};

function KindBadge({ kind, dark }: { kind: string; dark: boolean }) {
  const news = kind === "headline";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded px-1 py-px text-[9px] font-semibold uppercase tracking-wide",
        news
          ? dark
            ? "bg-violet-400/20 text-violet-200"
            : "bg-violet-500/15 text-violet-700"
          : dark
            ? "bg-amber-400/15 text-amber-200"
            : "bg-amber-500/15 text-amber-800",
      )}
    >
      {news ? "News" : "Trade"}
    </span>
  );
}

export function ActivityPane({
  rows,
  selectedId,
  onSelect,
  namedTrades = false,
}: {
  rows: ActivityRow[];
  selectedId?: string | null;
  onSelect: (row: ActivityRow) => void;
  /** Homepage demo: buy/sell + yes/no, contracts, trader name. Standalone War Room keeps the TRADE row. */
  namedTrades?: boolean;
}) {
  const { dark } = useWarRoomTheme();
  const seenRef = useRef<Set<string>>(new Set());
  const [fresh, setFresh] = useState<Record<string, true>>({});

  useEffect(() => {
    const nextFresh: Record<string, true> = {};
    const seen = seenRef.current;
    const firstPaint = seen.size === 0;
    for (const row of rows) {
      if (!seen.has(row.id)) {
        if (!firstPaint) nextFresh[row.id] = true;
        seen.add(row.id);
      }
    }
    // Drop ids that fell out of the capped feed so reappearance can flash again.
    const live = new Set(rows.map((row) => row.id));
    for (const id of [...seen]) {
      if (!live.has(id)) seen.delete(id);
    }
    if (!Object.keys(nextFresh).length) return;
    setFresh(nextFresh);
    const timer = window.setTimeout(() => setFresh({}), 1100);
    return () => window.clearTimeout(timer);
  }, [rows]);

  if (!rows.length) {
    return (
      <div
        className={cn(
          "px-2.5 py-6 text-[11px] leading-snug",
          dark ? "text-slate-500" : "text-muted-foreground",
        )}
      >
        Waiting for live trades and headlines…
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ul className="flex flex-col">
        {rows.map((row) => {
          const selected = row.id === selectedId;
          const isTrade = row.kind === "fill";
          const isFresh = Boolean(fresh[row.id]);
          const tradeSummary =
            isTrade && row.summary && row.summary !== row.title ? row.summary : null;
          const primary = isTrade ? row.title : row.summary || row.title;
          const named = namedTrades && isTrade;
          const action = named ? actionWord(row.data?.action) : null;
          const outcome = named ? outcomeWord(row.data?.outcome) : null;
          const tone = named ? outcomeTone(row.data?.outcome) : null;
          const price = named ? formatTradePrice(row.data?.fillPrice ?? row.data?.price) : null;
          const contracts = named ? formatTradeSize(row.data?.size, row.data?.sizeUnit, row.venue) : null;
          const rawTrader = named ? String(row.data?.traderName || "").trim() : "";
          const traderName = rawTrader && !/0x[0-9a-fA-F]{4,}/i.test(rawTrader) ? rawTrader : null;
          const avatarUrl = named ? String(row.data?.avatarUrl || "").trim() || null : null;
          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onSelect(row)}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "flex w-full items-start gap-2 border-b px-2.5 py-1.5 text-left transition duration-300",
                  dark ? "border-white/[0.04]" : "border-border/60",
                  selected
                    ? dark
                      ? "bg-white/[0.08]"
                      : "bg-muted"
                    : dark
                      ? "hover:bg-white/[0.04]"
                      : "hover:bg-muted/60",
                  isFresh && row.kind === "headline" && "animate-in fade-in slide-in-from-right-1 bg-violet-400/15",
                  isFresh && row.kind !== "headline" && "animate-in fade-in slide-in-from-right-1 bg-amber-400/15",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {named ? (
                      action || outcome ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold tracking-wide">
                          {action ? (
                            <span className={dark ? "text-slate-200" : "text-foreground"}>{action}</span>
                          ) : null}
                          {outcome ? (
                            <span style={tone ? { color: tone } : undefined} className={tone ? undefined : dark ? "text-slate-300" : "text-foreground"}>
                              {outcome}
                            </span>
                          ) : null}
                        </span>
                      ) : null
                    ) : (
                      <KindBadge kind={row.kind} dark={dark} />
                    )}
                    <span
                      className={cn(
                        "truncate text-[11px] font-medium leading-tight",
                        dark ? "text-slate-200" : "text-foreground",
                      )}
                    >
                      {primary}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px]",
                      dark ? "text-slate-500" : "text-muted-foreground",
                    )}
                  >
                    {named ? (
                      <>
                        {price ? <span className={dark ? "text-slate-300" : "text-foreground"}>{price}</span> : null}
                        {price && contracts ? <span>·</span> : null}
                        {contracts ? <span>{contracts}</span> : null}
                        <span>·</span>
                        <span>{venueLabel(row.venue)}</span>
                        {row.occurredAt ? (
                          <>
                            <span>·</span>
                            <span>{formatAge(row.occurredAt)}</span>
                          </>
                        ) : null}
                      </>
                    ) : (
                      <>
                        {tradeSummary ? (
                          <>
                            <span className={cn("truncate", dark ? "text-slate-400" : "text-muted-foreground")}>
                              {tradeSummary}
                            </span>
                            <span>·</span>
                          </>
                        ) : null}
                        <span>{venueLabel(row.venue)}</span>
                        {row.region ? (
                          <>
                            <span>·</span>
                            <span className="truncate">{row.region}</span>
                          </>
                        ) : null}
                        {row.occurredAt ? <span>{formatAge(row.occurredAt)}</span> : null}
                      </>
                    )}
                  </div>
                  {traderName ? (
                    <div
                      className={cn(
                        "mt-0.5 flex min-w-0 items-center gap-1.5 text-[10px]",
                        dark ? "text-slate-400" : "text-muted-foreground",
                      )}
                    >
                      {avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatarUrl} alt="" className="size-3.5 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span
                          aria-hidden
                          className={cn(
                            "inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-[7px] font-semibold",
                            dark ? "bg-white/10 text-slate-200" : "bg-muted text-foreground",
                          )}
                        >
                          {traderInitials(traderName)}
                        </span>
                      )}
                      <span className="truncate font-medium">{traderName}</span>
                    </div>
                  ) : null}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
