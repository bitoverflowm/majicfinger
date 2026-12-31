import { extractProductControls } from "../parity/extractProductControls.js";

const MCP_TOOL_CAPABILITIES = Object.freeze({
  add_insight_blocks: "text.create",
  add_sheet_with_chart: "charts.create",
  analyze_calibration: "data.transform",
  analyze_holders: "data.query",
  analyze_tape: "data.transform",
  analyze_trader_theme: "research.search_wallets",
  approve_pending: "publish.preview",
  compare_venues: "research.search_markets",
  create_research_project: "workspace.create",
  estimate_pull: "data.estimate_query",
  evaluate_formula: "sheets.formula",
  explain_lychee_platform: "tool.discover",
  get_lookalike_markets: "research.search_markets",
  get_lychee_skill_score: "research.search_wallets",
  get_most_active_markets: "research.search_markets",
  get_range: "sheets.read",
  get_realtime_snapshot: "datasets.refresh",
  get_usage: "catalog.list",
  jarvis_on: "tool.discover",
  jarvis_pulse: "tool.discover",
  jarvis_research: "research.search_markets",
  list_capabilities: "tool.discover",
  list_crazy_workflows: "catalog.list",
  list_datasets: "catalog.list",
  list_pending_approvals: "publish.preview",
  list_realtime_feeds: "catalog.list",
  list_recent_projects: "workspace.list",
  list_research_flows: "catalog.list",
  list_sheet_formulas: "sheets.formula",
  lookup_trades: "data.materialize",
  lookup_wallet: "research.search_wallets",
  lychee_about: "tool.discover",
  lychee_call: "tool.discover",
  open_project: "workspace.open",
  platform: "tool.discover",
  prepare_full_pull: "data.materialize",
  preview_holders: "data.query",
  preview_kalshi_market: "research.resolve_entity",
  preview_market_activity: "data.query",
  preview_open_interest: "data.query",
  preview_orderbook: "data.query",
  preview_prices: "data.query",
  preview_trader: "research.search_wallets",
  publish_project: "publish.publish",
  pull_and_compose: "data.materialize",
  pull_historical_data: "data.materialize",
  pull_market_bundle: "data.materialize",
  pull_trader_bundle: "research.search_wallets",
  run_recipe_holder_analysis: "data.query",
  run_recipe_trade_history: "data.materialize",
  search_closed_markets: "research.search_markets",
  search_markets: "research.search_markets",
  search_news: "research.search_events",
  set_cell_formula: "sheets.formula",
});

const FLOW_CAPABILITIES = Object.freeze({
  historical_market_data: "data.materialize",
  active_market_deep_dive: "research.search_markets",
  holder_concentration: "data.query",
  trader_deep_dive: "research.search_wallets",
  price_and_book: "data.query",
  kalshi_market_snapshot: "research.resolve_entity",
  cross_venue_gap: "research.search_markets",
  recipe_holder_analysis: "data.query",
  recipe_trade_history: "data.materialize",
  calibration_postmortem: "data.transform",
  lookalike_deadlines: "research.search_markets",
  shareable_research: "publish.preview",
  bot_realtime_poll: "datasets.attach_live",
  jarvis_proactive: "tool.discover",
  athena_lake_materialize: "data.materialize",
  realtime_webhook_push: "datasets.attach_live",
  news_and_social_context: "research.search_events",
});

function mcpToolName(controlId) {
  const raw = String(controlId || "");
  if (raw.startsWith("mcp.call.")) return raw.slice("mcp.call.".length);
  if (raw.startsWith("mcp.")) return raw.slice("mcp.".length);
  return raw;
}

/**
 * Map a current product control onto the capability that operates it.
 * Bindings are generated from extractProductControls(); this function does not
 * invent a second control catalog.
 */
export function capabilityForControl(control) {
  const kind = control?.kind;
  const family = control?.family;
  const id = String(control?.id || "");

  if (kind === "chart_option") return "charts.update_config";
  if (kind === "chart_style") return "charts.update_style";
  if (kind === "chart_mapping_field") return "charts.update_mapping";
  if (kind === "chart_type") return "charts.change_type";
  if (kind === "chart_text" || kind === "chart_text_format" || kind === "chart_label_format") {
    return "charts.update_text";
  }
  if (kind === "visualization_view") return "charts.create";
  if (kind === "text_theme_field") return "text.style";
  if (kind === "workspace_block") return "blocks.move";
  if (family === "sheets") {
    if (kind === "sheet_formula" || kind === "sheet_formula_mode" || kind === "sheet_formula_runtime") {
      return "sheets.formula";
    }
    if (kind === "sheet_bucket_filter" || kind === "sheet_bucket_interval" || kind === "sheet_band") {
      return "sheets.bucket";
    }
    if (kind === "sheet_summary" || kind === "sheet_multi_summary") return "sheets.read";
    if (kind === "dataset_type") return "sheets.create";
    return "sheets.mutate";
  }
  if (family === "exports") return "exports.create";
  if (family === "publish") return "publish.publish";
  if (kind === "dataset") return "data.query";
  if (kind === "integration") return "catalog.describe";
  if (kind === "research_flow") {
    const flowId = id.replace(/^flow\./, "");
    return FLOW_CAPABILITIES[flowId] || "research.search_markets";
  }
  if (kind === "live_feed") return "datasets.attach_live";
  if (kind === "war_room_overlay") return "map.toggle_supported_layer";
  if (kind === "war_room_desk") return "map.set_filters";
  if (family === "map") return "map.set_view";
  if (family === "terminal") return "terminal.apply_controls";
  if (family === "mcp") {
    const tool = mcpToolName(id);
    return MCP_TOOL_CAPABILITIES[tool] || null;
  }
  return null;
}

export function buildProductBindings(controls = extractProductControls()) {
  const byCapability = new Map();
  const unbound = [];
  for (const control of controls) {
    const capabilityId = capabilityForControl(control);
    if (!capabilityId) {
      unbound.push(control.id);
      continue;
    }
    const list = byCapability.get(capabilityId) || [];
    list.push({
      controlId: control.id,
      source: control.source,
      fingerprint: control.fingerprint,
    });
    byCapability.set(capabilityId, list);
  }
  return { byCapability, unbound, controls };
}
