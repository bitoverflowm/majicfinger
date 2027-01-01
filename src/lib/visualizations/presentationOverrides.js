/**
 * Founder-editable presentation overrides.
 *
 * These rules sit on top of the canonical registry in:
 *   - src/lib/visualizations/datasetDescriptor.js
 *   - src/lib/visualizations/presetRegistry.js
 *   - src/lib/visualizations/sheetCharts.js
 *
 * Do not copy executable defaults into a second registry. Change a default in
 * the canonical file, or add a targeted override here, then run:
 *   npm run jarvis:presentation-handbook
 *   npm run jarvis:parity-gate
 *
 * Verify with:
 *   node --import ./scripts/register-alias.mjs --test src/lib/visualizations/nativePlacement.node.test.js
 */

export const PRESENTATION_HANDBOOK_VERSION = "1.0.0";

export const PRESENTATION_OVERRIDES = Object.freeze({
  version: PRESENTATION_HANDBOOK_VERSION,
  /**
   * Force a chart view for a dataset type when the founder wants a different
   * native default. Empty means the registry decides.
   * Example: { "trades:one": "trade-line" }
   */
  forcedViews: Object.freeze({}),
  /**
   * Dataset types that must stay table-only even if a chart could be drawn.
   */
  tableOnlyDatasetTypes: Object.freeze([]),
  /**
   * Pulse briefing composition. Manual Place already uses charts-first for
   * Kalshi vs Polymarket. Pulse findings use the same helper.
   */
  pulseChartsFirst: true,
  notes: [
    "trades:one maps to trade-line; trades:many maps to trade-volume.",
    "market-summary is a market-card presentation on the sheet, not a chart block.",
    "Quote, midpoint, last-trade, and spread snapshots use the existing stat-card path.",
    "Holder, portfolio, and activity views come from presetRegistry and holder helpers.",
    "Saved user chart choices and explicit Jarvis chart type/style requests win over these defaults.",
  ],
});

export function forcedViewForDataset(dataset) {
  if (!dataset) return "";
  const type = String(dataset.datasetType || "");
  const key =
    type === "trades"
      ? dataset.seriesCount > 1
        ? "trades:many"
        : "trades:one"
      : type;
  return String(PRESENTATION_OVERRIDES.forcedViews[key] || PRESENTATION_OVERRIDES.forcedViews[type] || "").trim();
}

export function isTableOnlyDatasetType(datasetType) {
  return PRESENTATION_OVERRIDES.tableOnlyDatasetTypes.includes(String(datasetType || ""));
}
