import { CHART_TYPES } from "../../chartDesign.js";
import { DATASETS, RESEARCH_FLOWS } from "../../mcp/data/flowsCatalog.js";
import { WAR_ROOM_OVERLAY_GROUPS } from "../../warRoom/overlayLayers.ts";

/** Verified from src/lib/projectsShellLaunch.js; that module imports JSX and is not loaded here. */
const SHELL_PRODUCTS = [
  { id: "war-room", label: "War Room" },
  { id: "historical", label: "Historical" },
  { id: "present", label: "The Present" },
  { id: "markets", label: "Markets" },
  { id: "holders", label: "Holders" },
  { id: "kalshi-vs-polymarket", label: "Kalshi vs Polymarket" },
  { id: "integrations", label: "Integrations" },
];
import {
  LABEL_FONT_SIZES,
  LABEL_FONT_WEIGHTS,
  LABEL_FONT_STYLES,
  TEXT_FONTS,
  CHART_TEXT_FIELDS,
} from "../../../components/dashboardComposer/chartDesign/chartLabelFormat.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { familyCapabilityIds } from "../contract/families.js";

/** UI integrations verified from src/components/integrationsView/integrationsConfig.js */
export const UI_INTEGRATIONS = [
  { id: "polymarket", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "polymarketHistorical", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "kalshiHistorical", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "kalshiHistoricalV2", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "kalshiLive", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "coinGecko", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "binance", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "chainlink", live: true, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "geckoDex", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "productHunt", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "twitter", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "wallStreetBets", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "shortSqueeze", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "secEdgar", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "censusGov", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "crunchbase", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "hackerNews", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
  { id: "usTreasuries", live: false, source: "src/components/integrationsView/integrationsConfig.js" },
];

export const MCP_TOOL_IDS = [
  "jarvis_on",
  "jarvis_pulse",
  "jarvis_research",
  "pull_historical_data",
  "list_capabilities",
  "lychee_call",
  "lookup_wallet",
  "explain_lychee_platform",
  "list_research_flows",
  "list_datasets",
  "list_crazy_workflows",
  "list_pending_approvals",
  "approve_pending",
  "list_realtime_feeds",
  "get_realtime_snapshot",
  "lychee_about",
  "get_usage",
  "list_recent_projects",
  "get_most_active_markets",
  "search_closed_markets",
  "search_markets",
  "get_lookalike_markets",
  "estimate_pull",
  "compare_venues",
  "preview_holders",
  "preview_market_activity",
  "lookup_trades",
  "preview_prices",
  "preview_orderbook",
  "preview_open_interest",
  "preview_trader",
  "pull_trader_bundle",
  "get_lychee_skill_score",
  "analyze_trader_theme",
  "search_news",
  "preview_kalshi_market",
  "analyze_holders",
  "analyze_tape",
  "analyze_calibration",
  "create_research_project",
  "open_project",
  "add_sheet_with_chart",
  "set_cell_formula",
  "evaluate_formula",
  "list_sheet_formulas",
  "get_range",
  "add_insight_blocks",
  "pull_market_bundle",
  "run_recipe_holder_analysis",
  "run_recipe_trade_history",
  "pull_and_compose",
  "publish_project",
  "prepare_full_pull",
];

function item(partial) {
  return {
    jarvisStatus: "not_implemented",
    ...partial,
  };
}

export function buildCapabilityInventory() {
  const chartTypes = CHART_TYPES.map((chart) =>
    item({
      id: `chart.type.${chart.id}`,
      family: "charts",
      humanAction: `Create or restyle a ${chart.label}`,
      source: "src/lib/chartDesign.js",
      productStatus: "product_present",
      styles: (chart.styles || []).map((style) => style.id),
      fields: (chart.fields || []).map((field) => field.key),
      optionKeys: (chart.options || []).map((option) => option.key),
    }),
  );

  const datasets = DATASETS.map((dataset) =>
    item({
      id: `dataset.${dataset.id}`,
      family: "data",
      humanAction: `Use catalog dataset ${dataset.id}`,
      source: "src/lib/mcp/data/flowsCatalog.js",
      productStatus: dataset.status === "live" ? "product_present" : dataset.status === "partial" ? "partial" : "unavailable",
      catalogStatus: dataset.status,
      venue: dataset.venue,
      unavailableReason:
        dataset.status === "next"
          ? "Catalogued as next in MCP DATASETS; not a live dataset tool."
          : dataset.status === "partial"
            ? "MCP catalog marks this dataset partial."
            : undefined,
    }),
  );

  const flows = RESEARCH_FLOWS.map((flow) =>
    item({
      id: `flow.${flow.id}`,
      family: "research",
      humanAction: flow.title,
      source: "src/lib/mcp/data/flowsCatalog.js",
      productStatus: flow.status === "live" ? "product_present" : flow.status === "partial" ? "partial" : "unavailable",
      catalogStatus: flow.status,
      tools: flow.tools,
    }),
  );

  const integrations = UI_INTEGRATIONS.map((integration) =>
    item({
      id: `integration.${integration.id}`,
      family: "data",
      humanAction: `Connect Data integration ${integration.id}`,
      source: integration.source,
      productStatus: integration.live ? "product_present" : "unavailable",
      unavailableReason: integration.live ? undefined : "integrationsConfig marks this integration live:false or coming soon.",
    }),
  );

  const overlays = WAR_ROOM_OVERLAY_GROUPS.flatMap((group) =>
    group.layers.map((layer) =>
      item({
        id: `warroom.overlay.${group.id}.${layer.id}`,
        family: "map",
        humanAction: `Toggle War Room overlay ${layer.label}`,
        source: "src/lib/warRoom/overlayLayers.ts",
        productStatus: "unavailable",
        unavailableReason: "overlayLayers.ts keeps future groups gated; emptyOverlaySelection enables none.",
      }),
    ),
  );

  const shells = SHELL_PRODUCTS.map((product) =>
    item({
      id: `shell.${product.id}`,
      family: "terminal",
      humanAction: `Open ${product.label}`,
      source: "src/lib/projectsShellLaunch.js",
      productStatus: "product_present",
      auditDepth: "route_and_shell_id_verified",
    }),
  );

  const mcpTools = MCP_TOOL_IDS.map((tool) =>
    item({
      id: `mcp.${tool}`,
      family: "mcp",
      humanAction: `Existing MCP tool ${tool}`,
      source: "src/lib/mcp/createServer.js",
      productStatus: "product_present",
      notes: "Existing MCP surface. Jarvis first-party wiring is not implemented in this checkpoint.",
    }),
  );

  const chartText = [
    item({
      id: "chart.text.label_format",
      family: "charts",
      humanAction: "Edit chart title, subtitle, axis labels, and label font size/weight/style",
      source: "src/components/dashboardComposer/chartDesign/chartLabelFormat.js",
      productStatus: "product_present",
      fonts: TEXT_FONTS.map((font) => font.value),
      sizes: LABEL_FONT_SIZES,
      weights: LABEL_FONT_WEIGHTS.map((weight) => weight.value),
      styles: LABEL_FONT_STYLES.map((style) => style.value),
      textFields: CHART_TEXT_FIELDS.map((field) => field.role),
    }),
  ];

  const unaudited = [
    item({
      id: "audit.holder_terminal_controls",
      family: "terminal",
      humanAction: "Every Holder Terminal control, filter, and alert",
      source: "src/components/terminals/holder/",
      productStatus: "unaudited",
      jarvisStatus: "not_implemented",
      unavailableReason: "Control-level inventory is not complete in this first checkpoint.",
    }),
    item({
      id: "audit.market_terminal_controls",
      family: "terminal",
      humanAction: "Every Market Terminal / explore control",
      source: "src/components/terminals/holder/browse/",
      productStatus: "unaudited",
      unavailableReason: "Control-level inventory is not complete in this first checkpoint.",
    }),
    item({
      id: "audit.social_signals_controls",
      family: "terminal",
      humanAction: "Social Signals feed, filters, overlays, and related markets",
      source: "src/components/socialSignals/",
      productStatus: "unaudited",
      unavailableReason: "Control-level inventory is not complete in this first checkpoint.",
    }),
    item({
      id: "audit.war_room_controls",
      family: "map",
      humanAction: "War Room map, filters, panes, and detail controls",
      source: "src/components/warRoom/",
      productStatus: "unaudited",
      unavailableReason: "Shell and overlay gating verified; individual control audit is not complete.",
    }),
    item({
      id: "audit.sheet_controls",
      family: "sheets",
      humanAction: "Sheet sort, filter, formula, live, and export controls",
      source: "src/components/dashboardComposer/",
      productStatus: "unaudited",
      unavailableReason: "Composer files exist; per-control audit is not complete.",
    }),
    item({
      id: "chart_dashboard.free_text",
      family: "text",
      humanAction: "Edit chart-dashboard free-text heading and paragraph rows",
      source: "src/components/dashboardComposer/DashboardComposerPage.jsx",
      productStatus: "product_present",
      unavailableReason: "ChartDashboard free-text rows save through /api/chart-dashboards. Typed commands chart_dashboard.text_create, chart_dashboard.text_update, and chart_dashboard.text_style persist textVariant and textTheme on those rows.",
    }),
    item({
      id: "audit.publish_export_controls",
      family: "publish",
      humanAction: "Publish panel, visibility, password, and export formats",
      source: "src/components/publish/PublishPanel.jsx",
      productStatus: "unaudited",
      unavailableReason: "Canonical publish path identified; control-level audit is not complete.",
    }),
  ];

  const planned = familyCapabilityIds().map((id) => {
    if (id === "publish.configure_domain") {
      return item({
        id: `capability.${id}`,
        family: "publish",
        humanAction: "Configure a custom publish domain",
        source: "src/components/bentoView/katsuPay.js",
        productStatus: "unavailable",
        jarvisStatus: "not_implemented",
        unavailableReason: "Marketing copy mentions a custom domain. The product has no DNS, TLS, or domain-hosting path to configure.",
      });
    }
    return item({
      id: `capability.${id}`,
      family: id.split(".")[0],
      humanAction: `Jarvis capability ${id}`,
      source: "src/lib/jarvis/contract/families.js",
      productStatus: "contract_only",
      jarvisStatus: "not_implemented",
    });
  });

  return {
    schemaVersion: JARVIS_CONTRACT_VERSION,
    generatedFrom: "src/lib/jarvis/inventory/buildInventory.js",
    honesty: "No Jarvis capability is marked implemented. Product presence is separate from Jarvis wiring.",
    counts: {
      chartTypes: chartTypes.length,
      datasets: datasets.length,
      flows: flows.length,
      integrations: integrations.length,
      overlays: overlays.length,
      mcpTools: mcpTools.length,
    },
    items: [
      ...chartTypes,
      ...chartText,
      ...datasets,
      ...flows,
      ...integrations,
      ...overlays,
      ...shells,
      ...mcpTools,
      ...unaudited,
      ...planned,
    ],
  };
}
