/**
 * Helpers for the post-Place realtime vs snapshot dialog.
 */

import { sheetMarketClosed } from "@/lib/markets/marketLife";
import { realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";

/**
 * Place sheets often lack `type` until `layoutRunSheets` stamps `type: "sheet"`.
 * Treat non-chart blocks as sheets so post-Place feed detection still works.
 * @param {object | null | undefined} sheet
 */
export function asPlaceSheetBlock(sheet) {
  if (!sheet || sheet.type === "chart") return null;
  if (sheet.type === "sheet") return sheet;
  return { ...sheet, type: "sheet" };
}

/**
 * Sheets that can open a live pull after Place.
 * @param {object[] | null | undefined} sheets
 */
export function realtimeCapablePlaceSheets(sheets) {
  return (Array.isArray(sheets) ? sheets : []).filter((sheet) => {
    const block = asPlaceSheetBlock(sheet);
    return Boolean(block?.id) && realtimeTargetForBlock(block) && !sheetMarketClosed(block);
  });
}

/**
 * Readable feed name for the dialog list (e.g. "Kalshi · Trades · Giants win").
 * @param {object | null | undefined} sheet
 */
export function realtimePlaceFeedLabel(sheet) {
  const block = asPlaceSheetBlock(sheet) || sheet;
  const title = String(block?.title || "").trim();
  if (title) return title;
  const def = realtimeTargetForBlock(block);
  const venue =
    /poly/i.test(String(block?.integrationId || block?.pull?.venue || ""))
      ? "Polymarket"
      : /kalshi/i.test(String(block?.integrationId || block?.pull?.venue || ""))
        ? "Kalshi"
        : "";
  const endpoint = String(def?.title || block?.table || "Live data").trim();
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
