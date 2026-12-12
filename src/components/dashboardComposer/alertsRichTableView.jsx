"use client";

import { VenueTag } from "@/components/warRoom/VenueTag";
import { cn } from "@/lib/utils";
import { sheetTradeAlertVenue } from "@/components/dashboardComposer/sheetTradeAlertsLogic";

const SIDE_CLASS = {
  BUY: "text-emerald-700 dark:text-emerald-300",
  SELL: "text-rose-700 dark:text-rose-300",
};

const COLUMNS = [
  { id: "time", label: "Time", className: "whitespace-nowrap px-2 py-1.5 font-mono text-[12px] tabular-nums text-muted-foreground" },
  { id: "venue", label: "Venue", className: "px-2 py-1.5" },
  { id: "side", label: "Side", className: "px-2 py-1.5 font-mono text-[12px]" },
  { id: "outcome", label: "Out", className: "px-2 py-1.5 font-mono text-[12px]" },
  { id: "price", label: "Price", className: "px-2 py-1.5 text-right font-mono text-[12px] tabular-nums" },
  { id: "count", label: "Qty", className: "px-2 py-1.5 text-right font-mono text-[12px] tabular-nums" },
  { id: "market", label: "Market", className: "px-2 py-1.5" },
  { id: "source", label: "Sheet", className: "px-2 py-1.5 text-muted-foreground" },
];

/**
 * Holder / activity-style rich table for the Alerts panel (not a Glide sheet).
 * @param {{ records?: object[] | null }} props
 */
export function AlertsRichTableView({ records }) {
  const rows = Array.isArray(records) ? records : [];
  if (!rows.length) {
    return <p className="px-3 py-2 text-[12px] text-muted-foreground">New trades will land here.</p>;
  }

  return (
    <div data-visual-table="" data-alerts-rich-table="" className="flex min-h-0 flex-1 flex-col px-3 pb-3">
      <div data-visual-scroll="" className="min-h-0 flex-1 overflow-auto overscroll-contain">
        <table className="w-max min-w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-[1] bg-background text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              {COLUMNS.map((column) => (
                <th
                  key={column.id}
                  className={cn(
                    "px-2 py-1.5 font-medium whitespace-nowrap",
                    (column.id === "price" || column.id === "count") && "text-right",
                  )}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const id = String(row?.id || row?.trade_id || index);
              const venueHint = sheetTradeAlertVenue(row?.venue);
              const side = String(row?.side || "").toUpperCase();
              return (
                <tr key={id} className="border-t border-border/60">
                  <td className={COLUMNS[0].className}>{row?.time || "—"}</td>
                  <td className={COLUMNS[1].className}>
                    {venueHint ? (
                      <VenueTag venue={venueHint} className="px-1.5 py-0.5 text-[10px]" />
                    ) : (
                      <span className="text-muted-foreground">{row?.venue || "—"}</span>
                    )}
                  </td>
                  <td className={cn(COLUMNS[2].className, SIDE_CLASS[side])}>{side || "—"}</td>
                  <td className={COLUMNS[3].className}>{row?.outcome || "—"}</td>
                  <td className={COLUMNS[4].className}>{row?.price || "—"}</td>
                  <td className={COLUMNS[5].className}>{row?.count || "—"}</td>
                  <td className={COLUMNS[6].className}>
                    <span className="max-w-[14rem] truncate block" title={row?.market || undefined}>
                      {row?.market || "—"}
                    </span>
                  </td>
                  <td className={COLUMNS[7].className}>
                    <span className="max-w-[10rem] truncate block" title={row?.source || undefined}>
                      {row?.source || "—"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
