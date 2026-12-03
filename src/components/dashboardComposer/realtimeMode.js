import { sheetMarketClosed } from "@/lib/markets/marketLife";
import { realtimeSessionKey, realtimeTargetForBlock } from "@/lib/realtime/sheetRealtime";

/** Sheets on a tab that can open a live pull. Charts follow the sheet they are attached to. */
export function realtimeSheets(blocks) {
  return (blocks || []).filter((block) => block?.type === "sheet" && realtimeTargetForBlock(block));
}

/** Closed markets have no live pull. A tab can play only when one of these is still trading. */
export function tabHasLiveMarket(blocks) {
  return realtimeSheets(blocks).some((block) => !sheetMarketClosed(block));
}

/**
 * The arrow menu shows up once realtime is still running on a tab you are not looking at.
 * On the tab where it was turned on, the play control itself becomes stop.
 * @param {{ current?: boolean, on?: boolean }[]} tabs
 */
export function showRealtimeMenu(tabs) {
  const list = Array.isArray(tabs) ? tabs : [];
  return list.some((tab) => tab?.on && !tab?.current);
}

const LIVE_STATUS = /receiv|pulling|loading trade|connected/i;
const WAIT_STATUS = /reconnect|starting|waiting|paused|loading/i;
const ERROR_STATUS = /fail|error|need a browser|stream closed|too many|request failed|not have columns/i;

/**
 * Health of one sheet session for chrome / side-panel dots.
 * @param {{ running?: boolean, closed?: boolean, status?: string } | null | undefined} session
 * @returns {"live" | "paused" | "error" | "idle"}
 */
export function feedSessionTone(session) {
  if (!session) return "idle";
  if (session.closed) return "paused";
  const status = String(session.status || "").trim();
  if (session.running) {
    if (/reconnect/i.test(status) || /waiting/i.test(status) || status === "Starting") return "paused";
    if (LIVE_STATUS.test(status) || !status) return "live";
    if (WAIT_STATUS.test(status)) return "paused";
    return "live";
  }
  if (status && ERROR_STATUS.test(status)) return "error";
  if (status && !/^market closed$/i.test(status)) return "error";
  return "idle";
}

/**
 * Aggregate chrome tone for the current tab.
 * live (green pulse) > error (red) > paused (amber) > idle.
 * @param {{
 *   modeOn?: boolean,
 *   canStart?: boolean,
 *   sessions?: Array<{ running?: boolean, closed?: boolean, status?: string } | null | undefined>,
 * }} args
 * @returns {"live" | "paused" | "error" | "idle"}
 */
export function pageRealtimeChromeTone({ modeOn = false, canStart = false, sessions = [] } = {}) {
  const tones = (Array.isArray(sessions) ? sessions : []).map(feedSessionTone);
  // Surface failures first; otherwise pulse green while any feed is healthy.
  if (tones.includes("error")) return "error";
  if (tones.includes("live")) return "live";
  if (modeOn || tones.includes("paused") || (canStart && !modeOn)) return "paused";
  return "idle";
}

/**
 * Realtime-capable sheets on one page with their session tone (for the side panel list).
 * @param {string} pageId
 * @param {object[] | null | undefined} blocks
 * @param {Record<string, { running?: boolean, closed?: boolean, status?: string }> | null | undefined} realtimeById
 */
export function pageRealtimeFeeds(pageId, blocks, realtimeById) {
  const page = String(pageId || "");
  return realtimeSheets(blocks).map((sheet) => {
    const key = realtimeSessionKey(page, sheet.id);
    const session = realtimeById?.[key] || realtimeById?.[sheet.id] || null;
    const def = realtimeTargetForBlock(sheet);
    return {
      id: sheet.id,
      pageId: page,
      title: sheet.title || "Data sheet",
      detail: def?.title || "Live pull",
      closed: sheetMarketClosed(sheet),
      session,
      tone: feedSessionTone(session),
      running: !!session?.running,
      status: String(session?.status || (sheetMarketClosed(sheet) ? "Market closed" : "")).trim(),
    };
  });
}
