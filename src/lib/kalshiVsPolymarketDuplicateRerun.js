/**
 * Pending "Rerun for other markets" handoff: after Kalshi vs Polymarket Place
 * finishes on a new tab, bring over Function/calculation sheets from the source.
 *
 * `targetTabId` pins Place/reveal onto the blank Duplicate tab even if the active
 * workspace tab drifts during a long pull (otherwise sheets land elsewhere and
 * the Duplicate tab stays an empty blank canvas).
 */

import { pageIdForTab } from "@/lib/workspaceDashboardDocument";

/** @type {null | {
 *   sourceBlocks: object[],
 *   preferredJoinIds: string[],
 *   targetTabId: string,
 * }} */
let pending = null;

/**
 * Resolve the canvas page Place must write to.
 * Prefers the armed Duplicate blank-tab id over whatever tab is active now.
 * @param {{ targetTabId?: string } | null | undefined} duplicateRerun
 * @param {{ getPageId?: () => string, pageId?: string } | null | undefined} canvas
 */
export function resolveKalshiVsPolymarketPlacePageId(duplicateRerun, canvas) {
  const pinnedTabId = String(duplicateRerun?.targetTabId || "").trim();
  if (pinnedTabId) return pageIdForTab(pinnedTabId);
  if (typeof canvas?.getPageId === "function") {
    const live = String(canvas.getPageId() || "").trim();
    if (live) return live;
  }
  return String(canvas?.pageId || "").trim();
}

export function armKalshiVsPolymarketDuplicateRerun({
  sourceBlocks,
  preferredJoinIds,
  targetTabId,
} = {}) {
  pending = {
    sourceBlocks: Array.isArray(sourceBlocks) ? sourceBlocks : [],
    preferredJoinIds: Array.isArray(preferredJoinIds) ? preferredJoinIds.map(String) : [],
    targetTabId: String(targetTabId || "").trim(),
  };
}

export function peekKalshiVsPolymarketDuplicateRerun() {
  return pending;
}

export function takeKalshiVsPolymarketDuplicateRerun() {
  const next = pending;
  pending = null;
  return next;
}

export function clearKalshiVsPolymarketDuplicateRerun() {
  pending = null;
}
