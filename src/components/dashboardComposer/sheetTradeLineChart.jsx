"use client";

import { useMemo } from "react";
import { HubKalshiLiveDemoTradesChart } from "@/components/hubs/kalshiLiveDemo/HubKalshiLiveDemoTradesChart";
import { normalizeTradeRowForShadcnLine } from "@/components/dashboardComposer/sheetTradeLineNormalize";

export { normalizeTradeRowForShadcnLine };

function rowsFromSheet(sheet) {
  if (Array.isArray(sheet?.records) && sheet.records.length) {
    return sheet.records.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }
  if (Array.isArray(sheet?.rows) && sheet.rows.length) {
    return sheet.rows.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }
  return [];
}

/**
 * Shadcn ChartContainer live-line for a canvas trade sheet (Place path).
 * Not Spectrum MarketChart and not the npm `liveline` package.
 */
export function SheetTradeLineChart({ sheet, live = false, rows }) {
  const trades = useMemo(() => {
    const list = Array.isArray(rows) && rows.length ? rows : rowsFromSheet(sheet);
    return list.map(normalizeTradeRowForShadcnLine).filter(Boolean);
  }, [rows, sheet]);

  const label =
    String(sheet?.title || "")
      .replace(/\s+chart$/i, "")
      .trim() || (sheet?.integrationId === "polymarket" ? "Polymarket" : "Kalshi");

  const series = useMemo(
    () => [
      {
        key: sheet?.integrationId === "polymarket" ? "poly" : "kalshi",
        label,
        // chart-3 ≈ Polymarket blue, chart-1 ≈ Kalshi green in the demo tokens.
        colorToken: sheet?.integrationId === "polymarket" ? "chart-3" : "chart-1",
        trades,
      },
    ],
    [label, sheet?.integrationId, trades],
  );

  return (
    <HubKalshiLiveDemoTradesChart
      series={series}
      livePulse={Boolean(live)}
      emphasizeLiveDots={Boolean(live)}
      showDots={!live}
      animate={false}
      className="min-h-0 flex-1"
    />
  );
}
