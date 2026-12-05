/**
 * Pending "Rerun for other markets" handoff: after Kalshi vs Polymarket Place
 * finishes on a new tab, bring over Function/calculation sheets from the source.
 *
 * `targetTabId` pins Place/reveal onto the blank Duplicate tab even if the active
 * workspace tab drifts during a long pull (otherwise sheets land elsewhere and
 * the Duplicate tab stays an empty blank canvas).
 */

import { pageIdForTab, tabIdFromPage } from "@/lib/workspaceDashboardDocument";

/** @type {null | {
 *   sourceBlocks: object[],
 *   preferredJoinIds: string[],
 *   targetTabId: string,
 * }} */
let pending = null;

function nextPaint() {
  if (typeof requestAnimationFrame !== "function") {
    return new Promise((resolve) => setTimeout(resolve, 16));
  }
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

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

/**
 * Switch onto `pageId` and wait until the canvas provider is actually viewing it.
 * Duplicate → Rerun creates a blank tab then Place starts immediately; without this
 * paint sync, reveals write to the copy tab while the UI still shows the old/empty
 * view — a long blank wait, then a dump when requestTab finally lands.
 * @param {{ getPageId?: () => string, pageId?: string, requestTab?: Function } | null | undefined} canvas
 * @param {string} pageId
 * @param {{ realtimeLeave?: "keep" | "stop" | "ask", timeoutMs?: number }} [options]
 */
export async function ensureWorkspaceCanvasPage(canvas, pageId, options = {}) {
  const target = String(pageId || "").trim();
  if (!target || !canvas) return false;
  const tabId = tabIdFromPage(target);
  const leave = options.realtimeLeave || "keep";
  if (tabId && typeof canvas.requestTab === "function") {
    canvas.requestTab(tabId, undefined, { realtimeLeave: leave });
  }
  const livePage = () =>
    String((typeof canvas.getPageId === "function" ? canvas.getPageId() : canvas.pageId) || "").trim();
  if (livePage() === target) {
    await nextPaint();
    return livePage() === target;
  }
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 2500;
  const deadline = Date.now() + Math.max(0, timeoutMs);
  while (Date.now() < deadline) {
    await nextPaint();
    if (livePage() === target) return true;
  }
  return livePage() === target;
}

function cloneSourceBlocks(blocks) {
  if (!Array.isArray(blocks)) return [];
  return blocks.map((block) => {
    if (!block || typeof block !== "object") return block;
    try {
      if (typeof structuredClone === "function") return structuredClone(block);
    } catch {
      /* fall through */
    }
    try {
      return JSON.parse(JSON.stringify(block));
    } catch {
      return { ...block };
    }
  });
}

export function armKalshiVsPolymarketDuplicateRerun({
  sourceBlocks,
  preferredJoinIds,
  targetTabId,
} = {}) {
  // Deep-clone so later tab clears / Place reveals cannot strip Function cells/role
  // from the armed handoff before remap runs.
  pending = {
    sourceBlocks: cloneSourceBlocks(sourceBlocks),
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
