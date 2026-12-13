/**
 * Helpers for the post-Place realtime vs snapshot dialog.
 */

import { sheetMarketClosed } from "@/lib/markets/marketLife";
import { realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";

/**
 * Sheets that can open a live pull after Place.
 * @param {object[] | null | undefined} sheets
 */
export function realtimeCapablePlaceSheets(sheets) {
  return (Array.isArray(sheets) ? sheets : []).filter(
    (sheet) =>
      sheet &&
      sheet.type !== "chart" &&
      Boolean(sheet.id) &&
      realtimeTargetForBlock(sheet) &&
      !sheetMarketClosed(sheet),
  );
}

/**
 * Readable feed name for the dialog list (e.g. "Kalshi · Trades · Giants win").
 * @param {object | null | undefined} sheet
 */
export function realtimePlaceFeedLabel(sheet) {
  const title = String(sheet?.title || "").trim();
  if (title) return title;
  const def = realtimeTargetForBlock(sheet);
  const venue =
    /poly/i.test(String(sheet?.integrationId || sheet?.pull?.venue || ""))
      ? "Polymarket"
      : /kalshi/i.test(String(sheet?.integrationId || sheet?.pull?.venue || ""))
        ? "Kalshi"
        : "";
  const endpoint = String(def?.title || sheet?.table || "Live data").trim();
  return [venue, endpoint].filter(Boolean).join(" · ") || "Live data";
}

/**
 * @param {object[] | null | undefined} sheets
 * @returns {Array<{ id: string, label: string, wantLive: boolean }>}
 */
export function buildRealtimePlaceFeeds(sheets) {
  return realtimeCapablePlaceSheets(sheets).map((sheet) => ({
    id: String(sheet.id),
    label: realtimePlaceFeedLabel(sheet),
    // Default on — matches Kalshi↔Poly Place auto-live; user can snapshot any/all.
    wantLive: true,
  }));
}
