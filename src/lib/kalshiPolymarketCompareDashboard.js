import { createEmptyDashboardLayout } from "@/lib/dashboardLayoutDefaults";

export const KALSHI_POLYMARKET_COMPARE_LAYOUT_KIND = "kalshi-vs-polymarket-compare";
export const KALSHI_POLYMARKET_COMPARE_NARRATIVE_ROW_ID = "kalshi-poly-compare-narrative";
export const KALSHI_POLYMARKET_COMPARE_DEFAULT_NAME = "Kalshi vs Polymarket";
export const KALSHI_POLYMARKET_COMPARE_DEFAULT_SUBHEADING = "Live odds comparison dashboard.";

export function isKalshiPolymarketCompareLayout(layout) {
  return Boolean(
    layout &&
      typeof layout === "object" &&
      layout.kind === KALSHI_POLYMARKET_COMPARE_LAYOUT_KIND,
  );
}

export function compareNarrativeBody(pair = null) {
  const kalshiTitle = String(pair?.kalshiTitle || "").trim();
  const polyTitle = String(pair?.polyTitle || "").trim();
  if (kalshiTitle && polyTitle) {
    return `Live Kalshi vs Polymarket comparison of ${kalshiTitle} and ${polyTitle}.`;
  }
  return "Live Kalshi vs Polymarket comparison dashboard. Pick matching markets, then save and publish this workspace.";
}

export function compareDashboardTitle(pair = null) {
  const kalshiTitle = String(pair?.kalshiTitle || "").trim();
  const polyTitle = String(pair?.polyTitle || "").trim();
  if (kalshiTitle && polyTitle) return `${kalshiTitle} vs ${polyTitle}`;
  return KALSHI_POLYMARKET_COMPARE_DEFAULT_NAME;
}

export function createKalshiPolymarketCompareLayout(pair = null) {
  return {
    ...createEmptyDashboardLayout(),
    kind: KALSHI_POLYMARKET_COMPARE_LAYOUT_KIND,
    compare: { pair: pair || null },
    rows: [
      {
        id: KALSHI_POLYMARKET_COMPARE_NARRATIVE_ROW_ID,
        type: "text",
        textVariant: "paragraph",
        body: compareNarrativeBody(pair),
      },
    ],
  };
}

export function readComparePairFromLayout(layout) {
  if (!isKalshiPolymarketCompareLayout(layout)) return null;
  const pair = layout?.compare?.pair;
  if (!pair || typeof pair !== "object") return null;
  if (!pair.kalshiTicker || !pair.polyMarket) return null;
  return pair;
}

export function isCompareNarrativeRow(row) {
  return row?.id === KALSHI_POLYMARKET_COMPARE_NARRATIVE_ROW_ID;
}

/**
 * Keep extra composer rows (charts, text, card grids) when the live pair changes.
 */
export function applyComparePairToLayout(layout, pair = null) {
  const next = createKalshiPolymarketCompareLayout(pair);
  const extra = Array.isArray(layout?.rows)
    ? layout.rows.filter((row) => row && !isCompareNarrativeRow(row))
    : [];
  return {
    ...(layout && typeof layout === "object" ? layout : {}),
    ...next,
    rows: [next.rows[0], ...extra],
  };
}

export function applyComparePairToDraft(draft, pair = null) {
  const cur = draft && typeof draft === "object" ? draft : {};
  const titled = compareDashboardTitle(pair);
  const heading = String(cur.page_heading || "").trim();
  const name = String(cur.dashboard_name || "").trim();
  const sub = String(cur.page_subheading || "").trim();
  const keepHeading = heading && heading !== KALSHI_POLYMARKET_COMPARE_DEFAULT_NAME;
  const keepName = name && name !== KALSHI_POLYMARKET_COMPARE_DEFAULT_NAME;
  const keepSub =
    sub &&
    sub !== KALSHI_POLYMARKET_COMPARE_DEFAULT_SUBHEADING &&
    !sub.startsWith("Live Kalshi vs Polymarket comparison");
  return {
    ...cur,
    layout: applyComparePairToLayout(cur.layout, pair),
    dashboard_name: keepName ? cur.dashboard_name : titled,
    page_heading: keepHeading ? cur.page_heading : titled,
    page_subheading: keepSub ? cur.page_subheading : compareNarrativeBody(pair),
  };
}

/**
 * Entry for Kalshi vs Polymarket: blank dashboard canvas + fast-track modal.
 * Does **not** open Connect home (`connect-home-scroll`) or the legacy right
 * editor panel (Headings / Design / Layers). `pair` is unused — Place collects
 * the live pair inside the fast-track flow.
 * @param {object} ctx
 * @param {object | null} [_pair]
 */
export function startKalshiPolymarketCompareDashboard(ctx, _pair = null) {
  if (!ctx) return;
  ctx.setViewing?.("welcome");
  ctx.setRightPanelOpen?.(false);
  ctx.setConnectHomeAnalyzeActive?.(false);
  ctx.setActiveChartDashboardId?.(null);
  ctx.providerValue?.setPolymarketLiveDashboardActive?.(false);
  if (typeof window === "undefined") return;
  window.setTimeout(() => {
    window.dispatchEvent(new CustomEvent("lychee:kalshi-vs-polymarket-fast-track"));
  }, 0);
}
