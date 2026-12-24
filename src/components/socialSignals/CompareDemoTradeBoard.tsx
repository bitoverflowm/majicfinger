"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import "@glideapps/glide-data-grid/dist/index.css";

import { CrossVenueMarketSummaryCard } from "@/components/dashboardComposer/crossVenueMarketSummaryCard";
import { resolveCrossVenueTradeMarkets, pullCrossVenueRecentTrades } from "@/components/dashboardComposer/crossVenueTradesPull";
import { resolveSummaryForVenue } from "@/components/dashboardComposer/resolveCrossVenueSummary";
import { HubKalshiLiveDemoTradesLiveline } from "@/components/hubs/kalshiLiveDemo/HubKalshiLiveDemoTradesLiveline";
import { bodyFontFamily, glideThemeFor } from "@/components/dashboardComposer/glideTheme";
import { useHtmlDarkClass } from "@/hooks/use-html-dark-class";

/** Dashboard Kalshi vs Polymarket Place: trade-line charts 460px, trade sheets 520px, gap 28px. */
const PLACE_CHART_HEIGHT = 460;
const PLACE_SHEET_HEIGHT = 520;

const DataEditor = dynamic(
  () => import("@glideapps/glide-data-grid").then((mod) => mod.DataEditor),
  { ssr: false },
);

export type ComparePlacePayload = {
  sourceVenue: "kalshi" | "polymarket";
  seed: Record<string, unknown>;
  match: Record<string, unknown>;
  joinIds: string[];
  polyOutcome?: { tokenId?: string; outcome?: string } | null;
};

type TradeTape = {
  venue: "kalshi" | "polymarket";
  label: string;
  columns: { id?: string; name?: string; title?: string; type?: string }[] | string[];
  rows: Record<string, unknown>[];
  error?: string;
};

const KALSHI_GREEN = "#28CC95";
const POLYMARKET_BLUE = "#2E5CFF";

function columnId(column: TradeTape["columns"][number]) {
  if (typeof column === "string") return column;
  return String(column.id || column.name || column.title || "").trim();
}

function columnTitle(column: TradeTape["columns"][number], id: string) {
  if (typeof column === "string") return column;
  return String(column.title || column.name || column.id || id).trim() || id;
}

function columnType(column: TradeTape["columns"][number]) {
  if (!column || typeof column === "string") return "";
  return String(column.type || "").trim();
}

/** Same default widths as dashboard Place Glide sheets. */
function columnWidth(column: TradeTape["columns"][number], id: string) {
  if (id === "title" || id === "question" || id === "market_title") return 240;
  if (columnType(column) === "date") return 168;
  if (/(_at|_time|timestamp|created_time|observed_at)$/i.test(id) || id === "time") return 168;
  return 128;
}

function cellText(value: unknown) {
  if (value == null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function asSummarySource(value: unknown, fallback: Record<string, unknown>): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return fallback;
}

function asMarket(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function price01(value: unknown) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

function chartRows(tape: TradeTape) {
  if (tape.venue === "kalshi") return tape.rows;
  return tape.rows.map((row) => ({
    created_time: row.observed_at || row.timestamp || row.created_time,
    yes_price_dollars: price01(row.price ?? row.yes_price_dollars),
  }));
}

function TradeGrid({ tape }: { tape: TradeTape }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: PLACE_SHEET_HEIGHT });
  const columns = tape.columns
    .map((column) => {
      const id = columnId(column);
      if (!id) return null;
      return { id, title: columnTitle(column, id), width: columnWidth(column, id) };
    })
    .filter((column): column is { id: string; title: string; width: number } => Boolean(column));
  const rows = tape.rows;
  const dark = useHtmlDarkClass();
  const theme = useMemo(() => glideThemeFor(dark, bodyFontFamily()), [dark]);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const apply = () => {
      setSize({
        width: Math.max(0, Math.round(el.clientWidth)),
        height: Math.max(0, Math.round(el.clientHeight)),
      });
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!columns.length) {
    return <p className="px-3 py-4 text-[12px] text-muted-foreground">No trade columns yet.</p>;
  }
  return (
    <div
      ref={hostRef}
      className="overflow-hidden"
      style={{ height: PLACE_SHEET_HEIGHT }}
      data-compare-trades={tape.venue}
    >
      {size.width > 0 && size.height > 0 ? (
        <DataEditor
          columns={columns}
          rows={rows.length}
          getCellContent={([col, row]) => {
            const id = columns[col]?.id || "";
            const text = cellText(rows[row]?.[id]);
            return {
              kind: "text" as never,
              data: text,
              displayData: text,
              allowOverlay: false,
              readonly: true,
            };
          }}
          width={size.width}
          height={size.height}
          rowMarkers="number"
          headerHeight={32}
          rowHeight={28}
          minColumnWidth={64}
          maxColumnWidth={1600}
          smoothScrollX
          smoothScrollY
          theme={theme}
        />
      ) : null}
    </div>
  );
}

export function CompareDemoTradeBoard({ place }: { place: ComparePlacePayload }) {
  const [summaries, setSummaries] = useState<Record<string, Record<string, unknown> | null>>({});
  const [tapes, setTapes] = useState<TradeTape[]>([]);
  const [status, setStatus] = useState("Loading markets and trades");
  const [error, setError] = useState("");

  useEffect(() => {
    const ac = new AbortController();
    setStatus("Loading markets and trades");
    setError("");
    setTapes([]);
    (async () => {
      try {
        const resolved = resolveCrossVenueTradeMarkets({
          sourceVenue: place.sourceVenue,
          seed: place.seed,
          match: place.match,
        });
        const [kalshiSummary, polySummary] = await Promise.all([
          resolveSummaryForVenue(
            "kalshi",
            place.sourceVenue === "kalshi"
              ? place.seed
              : { ticker: place.match.ticker, title: place.match.title, ...(place.match as object) },
            ac.signal,
          ),
          resolveSummaryForVenue(
            "polymarket",
            place.sourceVenue === "polymarket" ? place.seed : asSummarySource(place.match.pick, place.match),
            ac.signal,
          ),
        ]);
        if (ac.signal.aborted) return;
        setSummaries({
          kalshi: asMarket(kalshiSummary.market),
          polymarket: asMarket(polySummary.market),
        });
        setStatus("Pulling trades");
        const pullArgs = {
          polyPick: asMarket(resolved.polyPick),
          kalshiMeta: asMarket(resolved.kalshiMeta),
          recentLimit: 200,
          venueOrder: place.sourceVenue === "kalshi" ? ["kalshi", "polymarket"] : ["polymarket", "kalshi"],
          onProgress: (text: string) => {
            if (!ac.signal.aborted) setStatus(text);
          },
        };
        const pulled = await pullCrossVenueRecentTrades(pullArgs);
        if (ac.signal.aborted) return;
        setTapes(
          (Array.isArray(pulled) ? pulled : []).flatMap((item) => {
            const row = item as {
              venue?: string;
              label?: string;
              columns?: TradeTape["columns"];
              rows?: Record<string, unknown>[];
              error?: string;
            };
            if (row.venue !== "kalshi" && row.venue !== "polymarket") return [];
            return [
              {
                venue: row.venue,
                label: String(row.label || row.venue),
                columns: row.columns || [],
                rows: Array.isArray(row.rows) ? row.rows : [],
                error: row.error,
              },
            ];
          }),
        );
        setStatus("Ready");
      } catch (err) {
        if (ac.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Could not place the comparison");
        setStatus("Failed");
      }
    })();
    return () => ac.abort();
  }, [place]);

  const order: Array<"kalshi" | "polymarket"> =
    place.sourceVenue === "polymarket" ? ["polymarket", "kalshi"] : ["kalshi", "polymarket"];

  return (
    <div className="flex min-h-[32rem] flex-col gap-7" data-compare-demo-board="" data-compare-board-status={status}>
      <p className="text-[12px] text-muted-foreground">{error || status}</p>
      <div className="grid gap-7 lg:grid-cols-2">
        {order.map((venue) => (
          <section
            key={`summary-${venue}`}
            className="overflow-hidden rounded-xl border border-border/70 bg-card"
            data-compare-summary={venue}
          >
            <p className="border-b border-border/70 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {venue === "kalshi" ? "Kalshi" : "Polymarket"} · market summary
            </p>
            {summaries[venue] ? (
              <CrossVenueMarketSummaryCard market={summaries[venue]} live={false} className="" />
            ) : (
              <p className="px-4 py-6 text-[12px] text-muted-foreground">Loading market summary</p>
            )}
          </section>
        ))}
      </div>
      <div className="grid gap-7 lg:grid-cols-2">
        {order.map((venue) => {
          const tape = tapes.find((item) => item.venue === venue);
          return (
            <section
              key={`chart-${venue}`}
              className="overflow-hidden rounded-xl border border-border/70 bg-card"
              data-compare-trades-chart={venue}
            >
              <p className="border-b border-border/70 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {venue === "kalshi" ? "Kalshi" : "Polymarket"} · trades chart
              </p>
              <div className="px-2 py-2" style={{ height: PLACE_CHART_HEIGHT }}>
                <HubKalshiLiveDemoTradesLiveline
                  series={[
                    {
                      id: venue,
                      label: venue === "kalshi" ? "Kalshi" : "Polymarket",
                      color: venue === "kalshi" ? KALSHI_GREEN : POLYMARKET_BLUE,
                      trades: tape ? chartRows(tape) : [],
                    },
                  ]}
                  loading={!tape && !error}
                  fill
                  persistHistory
                  fullHistory
                  formatValue={(value) => `${value.toFixed(1)}¢`}
                  className="h-full min-h-0"
                />
              </div>
              {tape?.error ? <p className="px-4 pb-3 text-[12px] text-rose-600">{tape.error}</p> : null}
            </section>
          );
        })}
      </div>
      <div className="grid gap-7 lg:grid-cols-2">
        {order.map((venue) => {
          const tape = tapes.find((item) => item.venue === venue);
          return (
            <section key={`tape-${venue}`} className="overflow-hidden rounded-xl border border-border/70 bg-card">
              <p className="border-b border-border/70 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {venue === "kalshi" ? "Kalshi" : "Polymarket"} · trades
                {tape ? ` · ${tape.rows.length}` : ""}
              </p>
              {tape ? <TradeGrid tape={tape} /> : <p className="px-4 py-6 text-[12px] text-muted-foreground">Loading trades</p>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
