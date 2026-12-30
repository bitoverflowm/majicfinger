import { CHART_TYPES, chartOptions } from "../../chartDesign.js";
import {
  CHART_TEXT_FIELDS,
  FORMAT_ONLY_ROLES,
  LABEL_FONT_SIZES,
  LABEL_FONT_WEIGHTS,
  LABEL_FONT_STYLES,
  TEXT_FONTS,
  LABEL_FORMAT_KEYS,
} from "../../../components/dashboardComposer/chartDesign/chartLabelFormat.js";
import { DATASETS, RESEARCH_FLOWS } from "../../mcp/data/flowsCatalog.js";
import { LIVE_FEED_REGISTRY } from "../../liveFeeds/registry.js";
import { TERMINALS, TERMINAL_VIEWS } from "../../workspaceTerminals.js";
import { EXPLORE_FEEDS, CATEGORIES } from "../../markets/exploreCategories.js";
import { HOLDER_FEEDS, HOLDER_PERIODS, HOLDER_CATEGORIES } from "../../../components/terminals/holder/browse/holderBrowseFeeds.js";
import { DATASET_TYPES } from "../../visualizations/datasetDescriptor.js";
import { presetViews } from "../../visualizations/presetRegistry.js";
import { listFormulaEquationsCatalog, FORMULA_FUNCTIONS } from "../../columnFormula.js";
import { SUMMARY_METRIC_OPS, SUMMARY_SCOPES } from "../../sheetOperations/computeSummaryRow.js";
import { MULTI_SHEET_SUMMARY_OPS } from "../../sheetOperations/computeMultiSheetSummary.js";
import { BUCKET_AGG_FILTER_OPERATORS } from "../../sheetOperations/bucketAggFilterOperators.js";
import { BUCKET_TIME_INTERVALS } from "../../sheetOperations/bucketTimeIntervals.js";
import { BAND_PREDICATE_KINDS } from "../../sheetOperations/bandsConfig.js";
import { FORMULA_RECALC_LIVE, FORMULA_RECALC_SNAPSHOT } from "../../sheetFormulaRuntime/formulaModes.js";
import { DEFAULT_PAGE_TITLE_THEME, DEFAULT_PAGE_SUBHEADING_THEME } from "../../pageTitleTheme.js";
import { DEFAULT_FREE_TEXT_HEADING_THEME, DEFAULT_FREE_TEXT_PARAGRAPH_THEME } from "../../dashboardFreeTextTheme.js";
import {
  DEFAULT_CHART_CARD_HEADING_THEME,
  DEFAULT_CHART_CARD_SUBHEADING_THEME,
  DEFAULT_CHART_CARD_MICROTEXT_THEME,
} from "../../chartCardTextTheme.js";
import { WAR_ROOM_OVERLAY_GROUPS } from "../../warRoom/overlayLayers.ts";
import { DESKS, DESK_LABELS } from "../../warRoom/constants.js";
import { centaurAssetClasses } from "../../centaur/config.js";
import { PUBLISH_MODES, PUBLISH_VISIBILITY, PUBLISH_CATEGORIES, PUBLISH_LIMITS } from "../../workspacePublish.js";
import { productControl } from "./control.js";
import { readRepoFile } from "./repo.js";
import {
  extractArrayIds,
  extractBlockTypes,
  extractFormatIds,
  extractIntegrationsFromConfig,
  extractLycheeCallTools,
  extractObjectKeys,
  extractOverlayToggleKeys,
  extractRegisterToolNames,
  extractShellProducts,
} from "./parseSource.js";

const TEXT_FORMAT_FIELDS = ["fontSize", "fontWeight", "fontStyle", "fontFamily", "underline"];

function catalogStatus(status) {
  if (status === "live") return { productStatus: "product_present" };
  if (status === "partial") {
    return { productStatus: "partial", unavailableReason: "Catalog marks this item partial." };
  }
  return {
    productStatus: "unavailable",
    unavailableReason: "Catalog marks this item next, coming soon, or otherwise not live.",
  };
}

function extractCharts() {
  const controls = [];
  for (const chart of CHART_TYPES) {
    controls.push(
      productControl({
        id: `chart.type.${chart.id}`,
        family: "charts",
        kind: "chart_type",
        humanAction: `Create or restyle a ${chart.label}`,
        source: "src/lib/chartDesign.js",
        schema: {
          id: chart.id,
          label: chart.label,
          category: chart.category,
          styles: (chart.styles || []).map((style) => style.id),
          fields: (chart.fields || []).map((field) => field.key),
        },
      }),
    );
    for (const style of chart.styles || []) {
      controls.push(
        productControl({
          id: `chart.style.${chart.id}.${style.id}`,
          family: "charts",
          kind: "chart_style",
          humanAction: `Apply ${chart.label} style ${style.label || style.id}`,
          source: "src/lib/chartDesign.js",
          schema: { type: chart.id, style: style.id, options: style.options || {} },
        }),
      );
    }
    for (const field of chart.fields || []) {
      controls.push(
        productControl({
          id: `chart.field.${chart.id}.${field.key}`,
          family: "charts",
          kind: "chart_mapping_field",
          humanAction: `Map ${chart.label} field ${field.label || field.key}`,
          source: "src/lib/chartDesign.js",
          schema: {
            type: chart.id,
            key: field.key,
            accepts: field.accepts,
            optional: Boolean(field.optional),
            multi: Boolean(field.multi),
          },
        }),
      );
    }
    for (const option of chartOptions(chart.id)) {
      controls.push(
        productControl({
          id: `chart.option.${chart.id}.${option.key}`,
          family: "charts",
          kind: "chart_option",
          humanAction: `Set ${chart.label} option ${option.label || option.key}`,
          source: "src/lib/chartDesign.js",
          schema: {
            type: chart.id,
            key: option.key,
            kind: option.kind,
            group: option.group,
            min: option.min,
            max: option.max,
            choices: (option.choices || []).map((choice) => choice.value ?? choice),
          },
        }),
      );
    }
    controls.push(
      productControl({
        id: `chart.option.${chart.id}.annotations`,
        family: "charts",
        kind: "chart_option",
        humanAction: `Mark ${chart.label} annotations from bound sheet rows`,
        source: "src/lib/chartAnnotations.js",
        schema: { type: chart.id, key: "annotations", kind: "annotations" },
      }),
    );
    controls.push(
      productControl({
        id: `chart.option.${chart.id}.overlays`,
        family: "charts",
        kind: "chart_option",
        humanAction: `Overlay extra charts or annotations on ${chart.label}`,
        source: "src/lib/chartOverlays.js",
        schema: { type: chart.id, key: "overlays", kind: "overlays" },
      }),
    );
  }

  const textRoles = [...CHART_TEXT_FIELDS, ...FORMAT_ONLY_ROLES];
  for (const field of CHART_TEXT_FIELDS) {
    controls.push(
      productControl({
        id: `chart.text.${field.role}`,
        family: "charts",
        kind: "chart_text",
        humanAction: `Edit chart text ${field.label}`,
        source: "src/components/dashboardComposer/chartDesign/chartLabelFormat.js",
        schema: { role: field.role, option: field.option },
      }),
    );
  }
  for (const field of textRoles) {
    for (const formatField of TEXT_FORMAT_FIELDS) {
      controls.push(
        productControl({
          id: `chart.text.format.${field.role}.${formatField}`,
          family: "charts",
          kind: "chart_text_format",
          humanAction: `Set ${field.label} ${formatField}`,
          source: "src/components/dashboardComposer/chartDesign/chartLabelFormat.js",
          schema: {
            role: field.role,
            field: formatField,
            sizes: LABEL_FONT_SIZES,
            weights: LABEL_FONT_WEIGHTS.map((item) => item.value),
            styles: LABEL_FONT_STYLES.map((item) => item.value),
            fonts: TEXT_FONTS.map((item) => item.value),
          },
        }),
      );
    }
  }
  for (const key of LABEL_FORMAT_KEYS) {
    controls.push(
      productControl({
        id: `chart.label_format.${key}`,
        family: "charts",
        kind: "chart_label_format",
        humanAction: `Set legacy chart label format ${key}`,
        source: "src/components/dashboardComposer/chartDesign/chartLabelFormat.js",
        schema: { key, sizes: LABEL_FONT_SIZES },
      }),
    );
  }
  return controls;
}

function extractCatalogs() {
  const controls = [];
  for (const dataset of DATASETS) {
    const status = catalogStatus(dataset.status);
    controls.push(
      productControl({
        id: `dataset.${dataset.id}`,
        family: "data",
        kind: "dataset",
        humanAction: `Use catalog dataset ${dataset.id}`,
        source: "src/lib/mcp/data/flowsCatalog.js",
        ...status,
        schema: { id: dataset.id, status: dataset.status, venue: dataset.venue, tools: dataset.tools || [] },
      }),
    );
  }
  for (const flow of RESEARCH_FLOWS) {
    const status = catalogStatus(flow.status);
    controls.push(
      productControl({
        id: `flow.${flow.id}`,
        family: "research",
        kind: "research_flow",
        humanAction: flow.title,
        source: "src/lib/mcp/data/flowsCatalog.js",
        ...status,
        schema: { id: flow.id, status: flow.status, tools: flow.tools || [] },
      }),
    );
  }

  const integrations = extractIntegrationsFromConfig(
    readRepoFile("src/components/integrationsView/integrationsConfig.js"),
  );
  for (const integration of integrations) {
    const unavailable = !integration.live;
    controls.push(
      productControl({
        id: `integration.${integration.id}`,
        family: "data",
        kind: "integration",
        humanAction: `Connect Data integration ${integration.name}`,
        source: "src/components/integrationsView/integrationsConfig.js",
        productStatus: unavailable ? "unavailable" : "product_present",
        unavailableReason: unavailable
          ? integration.liveDeclared
            ? "integrationsConfig marks this integration live:false."
            : "integrationsConfig omits live:true; treated as coming soon / not live."
          : undefined,
        schema: { id: integration.id, live: integration.live, name: integration.name },
      }),
    );
  }

  for (const [key, def] of Object.entries(LIVE_FEED_REGISTRY)) {
    controls.push(
      productControl({
        id: `livefeed.${key}`,
        family: "datasets",
        kind: "live_feed",
        humanAction: `Attach live feed ${key}`,
        source: "src/lib/liveFeeds/registry.js",
        schema: {
          key,
          integration: def.integration,
          endpoint: def.endpoint,
          transport: def.transport,
          merge: def.merge,
        },
      }),
    );
  }

  const mcpTools = extractRegisterToolNames(readRepoFile("src/lib/mcp/createServer.js"));
  for (const tool of mcpTools) {
    controls.push(
      productControl({
        id: `mcp.${tool}`,
        family: "mcp",
        kind: "mcp_tool",
        humanAction: `Existing MCP tool ${tool}`,
        source: "src/lib/mcp/createServer.js",
        schema: { tool },
      }),
    );
  }
  for (const tool of extractLycheeCallTools(readRepoFile("src/lib/mcp/dispatch.js"))) {
    controls.push(
      productControl({
        id: `mcp.call.${tool}`,
        family: "mcp",
        kind: "mcp_dispatch_tool",
        humanAction: `lychee_call dispatch tool ${tool}`,
        source: "src/lib/mcp/dispatch.js",
        schema: { tool },
      }),
    );
  }
  return controls;
}

function extractSheetsAndWorkspace() {
  const controls = [];
  const blockTypes = extractBlockTypes([
    readRepoFile("src/lib/workspaceDashboardDocument.js"),
    readRepoFile("src/components/dashboardComposer/workspaceCanvas.jsx"),
    readRepoFile("src/components/dashboardComposer/workspaceComposerDock.jsx"),
  ]);
  for (const type of blockTypes) {
    controls.push(
      productControl({
        id: `workspace.block.${type}`,
        family: "blocks",
        kind: "workspace_block",
        humanAction: `Create or edit a ${type} block`,
        source: "src/lib/workspaceDashboardDocument.js",
        schema: { type },
      }),
    );
  }

  for (const op of SUMMARY_METRIC_OPS) {
    controls.push(
      productControl({
        id: `sheet.summary.${op}`,
        family: "sheets",
        kind: "sheet_summary",
        humanAction: `Compute sheet summary ${op}`,
        source: "src/lib/sheetOperations/computeSummaryRow.js",
        schema: { op, scopes: SUMMARY_SCOPES },
      }),
    );
  }
  for (const op of MULTI_SHEET_SUMMARY_OPS) {
    controls.push(
      productControl({
        id: `sheet.multi_summary.${op}`,
        family: "sheets",
        kind: "sheet_multi_summary",
        humanAction: `Compute multi-sheet summary ${op}`,
        source: "src/lib/sheetOperations/computeMultiSheetSummary.js",
        schema: { op },
      }),
    );
  }
  for (const interval of BUCKET_TIME_INTERVALS) {
    controls.push(
      productControl({
        id: `sheet.bucket.interval.${interval.value}`,
        family: "sheets",
        kind: "sheet_bucket_interval",
        humanAction: `Bucket sheet rows by ${interval.label}`,
        source: "src/lib/sheetOperations/bucketTimeIntervals.js",
        schema: { value: interval.value, ms: interval.ms, calendar: interval.calendar },
      }),
    );
  }
  for (const operator of BUCKET_AGG_FILTER_OPERATORS) {
    controls.push(
      productControl({
        id: `sheet.bucket.filter.${operator.value}`,
        family: "sheets",
        kind: "sheet_bucket_filter",
        humanAction: `Filter bucket aggregation with ${operator.label}`,
        source: "src/lib/sheetOperations/bucketAggFilterOperators.js",
        schema: { value: operator.value },
      }),
    );
  }
  for (const kind of BAND_PREDICATE_KINDS) {
    controls.push(
      productControl({
        id: `sheet.band.${kind.value}`,
        family: "sheets",
        kind: "sheet_band",
        humanAction: `Apply band predicate ${kind.label}`,
        source: "src/lib/sheetOperations/bandsConfig.js",
        schema: { value: kind.value },
      }),
    );
  }
  for (const fn of listFormulaEquationsCatalog()) {
    controls.push(
      productControl({
        id: `sheet.formula.${fn.name}`,
        family: "sheets",
        kind: "sheet_formula",
        humanAction: `Use formula ${fn.name}`,
        source: "src/lib/columnFormula.js",
        schema: { name: fn.name, format: fn.format, category: fn.category },
      }),
    );
  }
  for (const fn of FORMULA_FUNCTIONS) {
    controls.push(
      productControl({
        id: `sheet.formula.runtime.${fn.name}`,
        family: "sheets",
        kind: "sheet_formula_runtime",
        humanAction: `Evaluate runtime formula ${fn.name}`,
        source: "src/lib/columnFormula.js",
        schema: { name: fn.name },
      }),
    );
  }
  for (const mode of [FORMULA_RECALC_LIVE, FORMULA_RECALC_SNAPSHOT]) {
    controls.push(
      productControl({
        id: `sheet.formula.mode.${mode}`,
        family: "sheets",
        kind: "sheet_formula_mode",
        humanAction: `Set formula recalc mode ${mode}`,
        source: "src/lib/sheetFormulaRuntime/formulaModes.js",
        schema: { mode },
      }),
    );
  }

  for (const format of extractFormatIds(readRepoFile("src/components/dashboardComposer/blockExport.js"), "SHEET_EXPORT_FORMATS")) {
    controls.push(
      productControl({
        id: `sheet.export.${format}`,
        family: "exports",
        kind: "sheet_export",
        humanAction: `Export sheet as ${format}`,
        source: "src/components/dashboardComposer/blockExport.js",
        schema: { format },
      }),
    );
  }
  for (const format of extractFormatIds(readRepoFile("src/components/dashboardComposer/blockExport.js"), "IMAGE_EXPORT_FORMATS")) {
    controls.push(
      productControl({
        id: `image.export.${format}`,
        family: "exports",
        kind: "image_export",
        humanAction: `Export image as ${format}`,
        source: "src/components/dashboardComposer/blockExport.js",
        schema: { format },
      }),
    );
  }
  for (const format of extractFormatIds(readRepoFile("src/components/dashboardComposer/chartMotionExport.js"), "CHART_EXPORT_FORMATS")) {
    controls.push(
      productControl({
        id: `chart.export.${format}`,
        family: "exports",
        kind: "chart_export",
        humanAction: `Export chart as ${format}`,
        source: "src/components/dashboardComposer/chartMotionExport.js",
        schema: { format },
      }),
    );
  }

  for (const datasetType of DATASET_TYPES) {
    controls.push(
      productControl({
        id: `visualization.dataset.${datasetType}`,
        family: "sheets",
        kind: "dataset_type",
        humanAction: `Visualize dataset type ${datasetType}`,
        source: "src/lib/visualizations/datasetDescriptor.js",
        schema: { datasetType },
      }),
    );
  }
  for (const view of [...new Set(presetViews())]) {
    controls.push(
      productControl({
        id: `visualization.view.${view}`,
        family: "charts",
        kind: "visualization_view",
        humanAction: `Show visualization view ${view}`,
        source: "src/lib/visualizations/presetRegistry.js",
        schema: { view },
      }),
    );
  }
  return controls;
}

function extractText() {
  const controls = [];
  const themes = [
    ["pageTitle", DEFAULT_PAGE_TITLE_THEME, "src/lib/pageTitleTheme.js"],
    ["pageSubheading", DEFAULT_PAGE_SUBHEADING_THEME, "src/lib/pageTitleTheme.js"],
    ["freeTextHeading", DEFAULT_FREE_TEXT_HEADING_THEME, "src/lib/dashboardFreeTextTheme.js"],
    ["freeTextParagraph", DEFAULT_FREE_TEXT_PARAGRAPH_THEME, "src/lib/dashboardFreeTextTheme.js"],
    ["chartCardHeading", DEFAULT_CHART_CARD_HEADING_THEME, "src/lib/chartCardTextTheme.js"],
    ["chartCardSubheading", DEFAULT_CHART_CARD_SUBHEADING_THEME, "src/lib/chartCardTextTheme.js"],
    ["chartCardMicrotext", DEFAULT_CHART_CARD_MICROTEXT_THEME, "src/lib/chartCardTextTheme.js"],
  ];
  for (const [block, theme, source] of themes) {
    for (const field of Object.keys(theme)) {
      controls.push(
        productControl({
          id: `text.theme.${block}.${field}`,
          family: "text",
          kind: "text_theme_field",
          humanAction: `Set ${block} ${field}`,
          source,
          schema: { block, field, default: theme[field] },
        }),
      );
    }
  }
  return controls;
}

function extractTerminals() {
  const controls = [];
  for (const product of extractShellProducts(readRepoFile("src/lib/projectsShellLaunch.js"))) {
    controls.push(
      productControl({
        id: `shell.${product.id}`,
        family: "terminal",
        kind: "shell",
        humanAction: `Open ${product.label}`,
        source: "src/lib/projectsShellLaunch.js",
        schema: { id: product.id, label: product.label },
      }),
    );
  }
  for (const terminal of TERMINALS) {
    controls.push(
      productControl({
        id: `terminal.${terminal.id}`,
        family: "terminal",
        kind: "terminal",
        humanAction: `Open ${terminal.title}`,
        source: "src/lib/workspaceTerminals.js",
        schema: { id: terminal.id, title: terminal.title },
      }),
    );
  }
  for (const view of TERMINAL_VIEWS) {
    controls.push(
      productControl({
        id: `terminal.view.${view}`,
        family: "terminal",
        kind: "terminal_view",
        humanAction: `Switch terminal view ${view}`,
        source: "src/lib/workspaceTerminals.js",
        schema: { view },
      }),
    );
  }

  const holderPanels = extractObjectKeys(
    readRepoFile("src/components/terminals/holder/holderPanels.jsx"),
    "HOLDER_PANELS",
  );
  for (const panel of holderPanels) {
    controls.push(
      productControl({
        id: `terminal.holder.panel.${panel}`,
        family: "terminal",
        kind: "holder_panel",
        humanAction: `Open Holder Terminal panel ${panel}`,
        source: "src/components/terminals/holder/holderPanels.jsx",
        schema: { panel },
      }),
    );
  }
  for (const feed of HOLDER_FEEDS) {
    controls.push(
      productControl({
        id: `terminal.holder.feed.${feed.id}`,
        family: "terminal",
        kind: "holder_feed",
        humanAction: `Rank holders by ${feed.label}`,
        source: "src/components/terminals/holder/browse/holderBrowseFeeds.js",
        schema: { id: feed.id, board: feed.board, sortBy: feed.sortBy },
      }),
    );
  }
  for (const period of HOLDER_PERIODS) {
    controls.push(
      productControl({
        id: `terminal.holder.period.${period.id}`,
        family: "terminal",
        kind: "holder_period",
        humanAction: `Set holder period ${period.label}`,
        source: "src/components/terminals/holder/browse/holderBrowseFeeds.js",
        schema: { id: period.id },
      }),
    );
  }
  for (const category of HOLDER_CATEGORIES) {
    controls.push(
      productControl({
        id: `terminal.holder.category.${category.id}`,
        family: "terminal",
        kind: "holder_category",
        humanAction: `Filter holders by ${category.label}`,
        source: "src/components/terminals/holder/browse/holderBrowseFeeds.js",
        schema: { id: category.id },
      }),
    );
  }
  for (const mode of extractArrayIds(readRepoFile("src/components/terminals/holder/holderHeatmap.jsx"), "HEATMAP_MODES")) {
    controls.push(
      productControl({
        id: `terminal.holder.heatmap.${mode}`,
        family: "terminal",
        kind: "holder_heatmap",
        humanAction: `Set holder heatmap mode ${mode}`,
        source: "src/components/terminals/holder/holderHeatmap.jsx",
        schema: { mode },
      }),
    );
  }
  for (const flag of extractArrayIds(readRepoFile("src/components/terminals/holder/holderHoldersTable.jsx"), "HOLDER_FLAGS")) {
    controls.push(
      productControl({
        id: `terminal.holder.flag.${flag}`,
        family: "terminal",
        kind: "holder_flag",
        humanAction: `Toggle holder flag ${flag}`,
        source: "src/components/terminals/holder/holderHoldersTable.jsx",
        schema: { flag },
      }),
    );
  }

  for (const feed of EXPLORE_FEEDS) {
    controls.push(
      productControl({
        id: `markets.explore.feed.${feed.id}`,
        family: "terminal",
        kind: "market_explore_feed",
        humanAction: `Show markets feed ${feed.label}`,
        source: "src/lib/markets/exploreCategories.js",
        schema: { id: feed.id },
      }),
    );
  }
  for (const category of CATEGORIES) {
    controls.push(
      productControl({
        id: `markets.explore.category.${category.id}`,
        family: "terminal",
        kind: "market_explore_category",
        humanAction: `Filter markets by ${category.label}`,
        source: "src/lib/markets/exploreCategories.js",
        schema: { id: category.id, tags: category.tags },
      }),
    );
  }

  for (const desk of DESKS) {
    controls.push(
      productControl({
        id: `map.desk.${desk}`,
        family: "map",
        kind: "war_room_desk",
        humanAction: `Switch War Room desk ${DESK_LABELS[desk] || desk}`,
        source: "src/lib/warRoom/constants.js",
        schema: { desk, label: DESK_LABELS[desk] },
      }),
    );
  }
  for (const group of WAR_ROOM_OVERLAY_GROUPS) {
    for (const layer of group.layers) {
      controls.push(
        productControl({
          id: `warroom.overlay.${group.id}.${layer.id}`,
          family: "map",
          kind: "war_room_overlay",
          humanAction: `Toggle War Room overlay ${layer.label}`,
          source: "src/lib/warRoom/overlayLayers.ts",
          productStatus: "unavailable",
          unavailableReason: "overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.",
          schema: { group: group.id, layer: layer.id, label: layer.label },
        }),
      );
    }
  }

  for (const assetClass of ["all", ...centaurAssetClasses()]) {
    controls.push(
      productControl({
        id: `signals.filter.${assetClass}`,
        family: "terminal",
        kind: "social_signals_filter",
        humanAction: `Filter Social Signals by ${assetClass}`,
        source: "src/lib/centaur/config.js",
        schema: { assetClass },
      }),
    );
  }
  for (const overlay of extractOverlayToggleKeys(readRepoFile("src/components/socialSignals/useChartOverlays.ts"))) {
    const gated = overlay === "centaur";
    controls.push(
      productControl({
        id: `signals.overlay.${overlay}`,
        family: "terminal",
        kind: "social_signals_overlay",
        humanAction: `Toggle Social Signals overlay ${overlay}`,
        source: "src/components/socialSignals/useChartOverlays.ts",
        productStatus: gated ? "permission_gated" : "product_present",
        unavailableReason: gated
          ? "Centaur overlay requires CENTAUR_REST_DEV or CENTAUR_REST_PROD credentials; it is not an unrestricted public feed."
          : undefined,
        schema: { overlay, credentialGated: gated },
      }),
    );
  }
  return controls;
}

function extractPublish() {
  const controls = [];
  for (const mode of PUBLISH_MODES) {
    controls.push(
      productControl({
        id: `publish.mode.${mode}`,
        family: "publish",
        kind: "publish_mode",
        humanAction: `Publish project as ${mode}`,
        source: "src/lib/workspacePublish.js",
        schema: { mode },
      }),
    );
  }
  for (const visibility of PUBLISH_VISIBILITY) {
    controls.push(
      productControl({
        id: `publish.visibility.${visibility}`,
        family: "publish",
        kind: "publish_visibility",
        humanAction: `Set publication visibility ${visibility}`,
        source: "src/lib/workspacePublish.js",
        schema: { visibility },
      }),
    );
  }
  for (const category of PUBLISH_CATEGORIES) {
    const slug = category.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    controls.push(
      productControl({
        id: `publish.category.${slug}`,
        family: "publish",
        kind: "publish_category",
        humanAction: `Set publication category ${category}`,
        source: "src/lib/workspacePublish.js",
        schema: { category },
      }),
    );
  }
  for (const field of Object.keys(PUBLISH_LIMITS)) {
    controls.push(
      productControl({
        id: `publish.limit.${field}`,
        family: "publish",
        kind: "publish_limit",
        humanAction: `Respect publish limit ${field}`,
        source: "src/lib/workspacePublish.js",
        schema: { field, limit: PUBLISH_LIMITS[field] },
      }),
    );
  }
  return controls;
}

export const PRODUCT_CONTROL_SOURCES = Object.freeze([
  "src/lib/jarvis/contract/registry.js",
  "src/lib/chartDesign.js",
  "src/components/dashboardComposer/chartDesign/chartLabelFormat.js",
  "src/lib/mcp/data/flowsCatalog.js",
  "src/lib/mcp/createServer.js",
  "src/lib/mcp/dispatch.js",
  "src/components/integrationsView/integrationsConfig.js",
  "src/lib/liveFeeds/registry.js",
  "src/lib/workspaceDashboardDocument.js",
  "src/lib/sheetOperations/computeSummaryRow.js",
  "src/lib/sheetOperations/computeMultiSheetSummary.js",
  "src/lib/sheetOperations/bucketTimeIntervals.js",
  "src/lib/sheetOperations/bucketAggFilterOperators.js",
  "src/lib/sheetOperations/bandsConfig.js",
  "src/lib/columnFormula.js",
  "src/lib/sheetFormulaRuntime/formulaModes.js",
  "src/lib/pageTitleTheme.js",
  "src/lib/dashboardFreeTextTheme.js",
  "src/lib/chartCardTextTheme.js",
  "src/lib/workspaceTerminals.js",
  "src/lib/projectsShellLaunch.js",
  "src/components/terminals/holder/holderPanels.jsx",
  "src/lib/markets/exploreCategories.js",
  "src/lib/warRoom/constants.js",
  "src/lib/warRoom/overlayLayers.ts",
  "src/lib/centaur/config.js",
  "src/components/socialSignals/useChartOverlays.ts",
  "src/lib/workspacePublish.js",
  "src/components/dashboardComposer/blockExport.js",
  "src/components/dashboardComposer/chartMotionExport.js",
  "src/lib/visualizations/datasetDescriptor.js",
  "src/lib/visualizations/presetRegistry.js",
]);

export function extractProductControls() {
  const controls = [
    ...extractCharts(),
    ...extractCatalogs(),
    ...extractSheetsAndWorkspace(),
    ...extractText(),
    ...extractTerminals(),
    ...extractPublish(),
  ];
  const ids = new Set();
  for (const control of controls) {
    if (ids.has(control.id)) throw new Error(`Duplicate product control id ${control.id}`);
    ids.add(control.id);
  }
  return controls.sort((a, b) => a.id.localeCompare(b.id));
}

export function buildTerminalControlManifest(controls = extractProductControls()) {
  const terminalKinds = new Set([
    "shell",
    "terminal",
    "terminal_view",
    "holder_panel",
    "holder_feed",
    "holder_period",
    "holder_category",
    "holder_heatmap",
    "holder_flag",
    "market_explore_feed",
    "market_explore_category",
    "war_room_desk",
    "war_room_overlay",
    "social_signals_filter",
    "social_signals_overlay",
  ]);
  return {
    generatedFrom: "src/lib/jarvis/parity/extractProductControls.js",
    items: controls.filter((control) => terminalKinds.has(control.kind)),
  };
}
