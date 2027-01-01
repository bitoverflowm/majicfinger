import { DATASET_TYPES } from "./datasetDescriptor.js";
import { PRESETS, presetViews, visualPresentationLabel } from "./presetRegistry.js";
import { PRESENTATION_HANDBOOK_VERSION, PRESENTATION_OVERRIDES } from "./presentationOverrides.js";

export function buildPresentationHandbook() {
  return {
    handbookVersion: PRESENTATION_HANDBOOK_VERSION,
    canonicalSources: [
      "src/lib/visualizations/datasetDescriptor.js",
      "src/lib/visualizations/presetRegistry.js",
      "src/lib/visualizations/sheetCharts.js",
      "src/lib/visualizations/nativePlacement.js",
      "src/components/dashboardComposer/integrationRunSheets.js",
      "src/lib/visualizations/presentationOverrides.js",
    ],
    founderEdits: {
      defaults: "Change PRESETS or FIELD_NEEDS in src/lib/visualizations/presetRegistry.js, then add a targeted test.",
      descriptors: "Change ENDPOINTS field/unit mappings in src/lib/visualizations/datasetDescriptor.js.",
      chartSpecs: "Change chartSpecsForSheet in src/lib/visualizations/sheetCharts.js.",
      overrides: "Change PRESENTATION_OVERRIDES in src/lib/visualizations/presentationOverrides.js.",
      regenerate: "npm run jarvis:presentation-handbook && npm run jarvis:parity-gate",
    },
    datasetTypes: DATASET_TYPES,
    presets: PRESETS,
    presetViews: [...new Set(presetViews())],
    overrides: PRESENTATION_OVERRIDES,
    rules: [
      "Manual integration revealRunSheets and Jarvis sheets.create both use nativePlacement helpers: layoutRunSheets, stampDataset, presentationForRunSheet, nativeChartBlocksForSheet/chartSpecsForSheet, and layoutRunCharts.",
      "Jarvis sheets.create stamps integrationId, table, pull, dataset, and presentation from the owned dataset catalog id.",
      "Jarvis charts.create without an explicit type uses the sheet's native chart spec. It does not default to a generic line chart.",
      "market-summary stays a market-card on the sheet.",
      "Table-only is valid when chartSpecsForSheet returns no specs.",
      "Saved user chart choices and explicit type/style requests override defaults.",
      `Rich tables follow visualPresentationLabel: markets/events/series with value and trader_activity use ${visualPresentationLabel({ datasetType: "markets" })}.`,
    ],
  };
}

export function renderPresentationHandbookMarkdown(handbook = buildPresentationHandbook()) {
  const presetLines = Object.entries(handbook.presets).map(
    ([key, preset]) => `- \`${key}\` → **${preset.view}** (${preset.label || preset.view})`,
  );
  return [
    `# Jarvis presentation handbook ${handbook.handbookVersion}`,
    "",
    "This handbook is generated from the canonical visualization registry plus founder-editable overrides. Do not maintain a second copy of executable defaults.",
    "",
    "## Where to edit",
    "",
    `- Defaults: ${handbook.founderEdits.defaults}`,
    `- Descriptors: ${handbook.founderEdits.descriptors}`,
    `- Chart specs: ${handbook.founderEdits.chartSpecs}`,
    `- Overrides: ${handbook.founderEdits.overrides}`,
    `- Verify: \`${handbook.founderEdits.regenerate}\``,
    "",
    "## Canonical sources",
    "",
    ...handbook.canonicalSources.map((path) => `- \`${path}\``),
    "",
    "## Dataset types",
    "",
    handbook.datasetTypes.map((type) => `\`${type}\``).join(", "),
    "",
    "## Preset map",
    "",
    ...presetLines,
    "",
    "## Placement rules",
    "",
    ...handbook.rules.map((rule) => `- ${rule}`),
    "",
    "## Founder notes",
    "",
    ...handbook.overrides.notes.map((note) => `- ${note}`),
    "",
  ].join("\n");
}
