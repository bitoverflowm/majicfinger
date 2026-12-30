import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, EXPLORE_FEEDS } from "../../markets/exploreCategories.js";
import { WAR_ROOM_OVERLAY_GROUPS } from "../../warRoom/overlayLayers.ts";
import {
  HOLDER_PANEL_IDS,
  TERMINAL_CONTROLS,
  controlById,
  listTerminalControls,
  wiredControllerFunctions,
} from "./controlManifest.js";
import { TERMINAL_EXECUTORS } from "./execute.js";
import { applySurfaceControl } from "./apply.js";
import { defaultStateForSurface } from "./defaults.js";
import { TERMINAL_SURFACES } from "./surfaces.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function sourceText(rel) {
  return readFileSync(join(root, rel), "utf8");
}

test("every wired terminal control has a controller function and source file", () => {
  const functions = new Set(wiredControllerFunctions());
  for (const item of listTerminalControls()) {
    assert.ok(item.id, "control id");
    assert.ok(item.source, `${item.id} source`);
    assert.ok(sourceText(item.source).length > 0, `${item.id} source exists`);
    if (item.jarvisStatus === "jarvis_wired") {
      assert.ok(item.controller, `${item.id} missing controller`);
      assert.ok(functions.has(item.controller), `${item.id} controller not listed`);
      const [surface, ...rest] = item.controller.split(".");
      const control = rest.join(".");
      if (control === "read_state") {
        assert.equal(typeof TERMINAL_EXECUTORS["terminal.read_state"], "function");
        continue;
      }
      if (control === "open" && item.capabilityId === "terminal.open") {
        const applied = applySurfaceControl(surface, defaultStateForSurface(surface), "open", {});
        assert.equal(applied.ok, true, `${item.id} open executor`);
        continue;
      }
      const sample = defaultStateForSurface(surface);
      assert.ok(sample, `${surface} default state`);
      const probe = applySurfaceControl(surface, sample, control, probeArgs(item));
      assert.notEqual(probe.status, undefined, `${item.id} apply returned no status`);
      if (item.productStatus === "product_present" && !["toggle_overlay", "centaur_feed"].includes(control)) {
        assert.notEqual(probe.explanation, `Unknown War Room control ${control}.`);
        assert.equal(
          String(probe.explanation || "").startsWith("Unknown "),
          false,
          `${item.id} has no apply branch: ${probe.explanation}`,
        );
      }
    } else {
      assert.equal(item.productStatus, "unavailable");
      assert.ok(item.unavailableReason, `${item.id} needs an unavailable reason`);
    }
  }
});

function probeArgs(item) {
  if (item.values?.length) return { value: item.values[0], categoryId: item.values[0], feed: item.values[0], tab: item.values[0], projection: item.values[0], view: item.values[0], window: item.values[0], outcome: item.values[0] === "both" ? "both" : item.values[0], step: item.values[0], mode: item.values[0], period: item.values[0], section: item.values[0], kind: item.values[0], classes: item.values[0] === "all" ? [] : [item.values[0]], venue: item.values.includes("kalshi") ? "kalshi" : item.values[0] };
  if (item.controller?.endsWith("select_market") || item.controller?.endsWith("select_seed")) {
    return { marketId: "m1", conditionId: "0xabc", ticker: "KXTEST", venue: "kalshi" };
  }
  if (item.controller?.endsWith("select_wallet")) return { walletId: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" };
  if (item.controller?.endsWith("select_signal")) return { signalId: "sig-1" };
  if (item.controller?.endsWith("select_activity")) return { activityId: "a1" };
  if (item.controller?.endsWith("news_pick")) return { query: "weather" };
  if (item.controller?.endsWith("set_view") && item.surface === "war-room") return { place: "nyc" };
  if (item.controller?.endsWith("fit_bounds")) return { west: -74.1, south: 40.6, east: -73.8, north: 40.9 };
  if (item.controller?.endsWith("set_search")) return { query: "cpi" };
  if (item.controller?.endsWith("select_match")) return { matchId: "match-1" };
  if (item.controller?.endsWith("set_poly_outcome")) return { outcome: "Yes" };
  if (item.controller?.endsWith("set_join_ids")) return { joinIds: ["trades"] };
  if (item.controller?.endsWith("select_related_market")) return { marketId: "rel-1" };
  if (item.controller?.endsWith("reveal_panel")) return { panel: item.panel || "market.stats" };
  if (item.controller?.endsWith("research_markets") || item.controller?.endsWith("research_holders")) {
    return { marketId: "polymarket:0xabc" };
  }
  if (item.controller?.endsWith("set_alert_threshold")) return { usd: 100000 };
  if (item.controller?.endsWith("set_timeframe") || item.controller?.endsWith("set_pnl_timeframe")) return { timeframe: item.values[0] };
  if (item.controller?.endsWith("set_trades_merged")) return { merged: true };
  if (item.controller?.endsWith("set_heatmap_mode")) return { mode: item.values[0] };
  if (item.controller?.endsWith("set_entry_metric")) return { metric: item.values[0] };
  if (item.controller?.endsWith("set_focus_range")) return { range: item.values[0] };
  if (item.controller?.endsWith("toggle_overlay")) return { layerId: "rain" };
  if (item.controller?.endsWith("set_viewing")) return { viewing: "integrations" };
  if (item.controller?.endsWith("select_integration")) return { integrationId: "polymarket" };
  if (item.controller?.endsWith("select_project")) return { projectId: "proj-1" };
  if (item.controller?.endsWith("set_tag")) return { tag: "live" };
  return {};
}

test("manifest covers War Room categories, feeds, and gated overlays", () => {
  const ids = new Set(TERMINAL_CONTROLS.map((item) => item.id));
  for (const category of CATEGORIES) {
    assert.ok(controlById("war-room.set_category").values.includes(category.id));
    assert.ok(controlById("markets.set_category").values.includes(category.id));
  }
  for (const feed of EXPLORE_FEEDS) {
    assert.ok(controlById("war-room.set_explore_feed").values.includes(feed.id));
  }
  for (const group of WAR_ROOM_OVERLAY_GROUPS) {
    for (const layer of group.layers) {
      const row = controlById(`war-room.overlay.${group.id}.${layer.id}`);
      assert.ok(row, `missing overlay ${layer.id}`);
      assert.equal(row.productStatus, "unavailable");
    }
  }
  const rain = controlById("war-room.overlay.weather.rain");
  assert.equal(rain.unavailableReason, "Rain radar isn't connected yet");
  assert.ok(ids.has("war-room.set_projection"));
});

test("holder panel manifest matches HOLDER_PANELS keys in source", () => {
  const source = sourceText("src/components/terminals/holder/holderPanels.jsx");
  for (const panel of HOLDER_PANEL_IDS) {
    assert.match(source, new RegExp(`(?:^|\\n)\\s*(?:\"${panel}\"|${panel}):`));
    assert.ok(controlById(`holders.panel.${panel}`), `missing panel control ${panel}`);
  }
});

test("holder feed enums match holderBrowseFeeds source", () => {
  const source = sourceText("src/components/terminals/holder/browse/holderBrowseFeeds.js");
  for (const id of controlById("holders.set_feed").values) assert.match(source, new RegExp(`id: \"${id}\"`));
  for (const id of controlById("holders.set_period").values) assert.match(source, new RegExp(`id: \"${id}\"`));
  for (const id of controlById("holders.set_category").values) assert.match(source, new RegExp(`id: \"${id}\"`));
});

test("open market charts expose outcome and timeframe controls from the product UI", () => {
  const chart = sourceText("src/components/dashboardComposer/sheetBlockChart.jsx");
  assert.match(chart, /aria-label="Outcomes to plot"/);
  assert.match(chart, /chartTimeframe/);
  const ranges = sourceText("src/components/dashboardComposer/tradeMarketCandles.js");
  for (const label of controlById("markets.set_timeframe").values) {
    if (label === "All") assert.match(ranges, /label: "All"/);
    else assert.match(ranges, new RegExp(`label: "${label}"`));
  }
  assert.equal(controlById("markets.set_outcome").productStatus, "product_present");
  assert.equal(controlById("holders.set_outcome").productStatus, "product_present");
  assert.equal(controlById("markets.set_chart_kind").productStatus, "unavailable");
  assert.match(controlById("markets.set_chart_kind").unavailableReason, /holderMarketBrowser\.jsx/);
  assert.match(controlById("markets.set_chart_kind").unavailableReason, /sheetBlockChart\.jsx/);
  assert.equal(controlById("holders.set_chart_kind").productStatus, "unavailable");
  assert.match(controlById("holders.set_chart_kind").unavailableReason, /holderTraderView\.jsx/);
  assert.equal(controlById("holders.set_pnl_timeframe").productStatus, "product_present");
  const pnlRanges = sourceText("src/lib/visualizations/pnlPortfolio.js");
  for (const label of controlById("holders.set_pnl_timeframe").values) {
    assert.match(pnlRanges, new RegExp(`"${label}"`));
  }
  assert.match(sourceText("src/components/spectrumui/charts/portfolio-chart.jsx"), /RangeSelector/);
  assert.match(sourceText("src/components/terminals/holder/holderTraderView.jsx"), /chartTimeframe=\{pnlTimeframe\}/);
  assert.equal(controlById("holders.pause_alerts").productStatus, "product_present");
  assert.equal(controlById("dashboard.pause_trade_alerts").productStatus, "product_present");
  assert.match(sourceText("src/components/dashboardComposer/sheetTradeAlerts.jsx"), /Pause or resume sheet trade alerts/);
  assert.equal(controlById("war-room.set_alert_threshold").productStatus, "unavailable");
  assert.match(controlById("war-room.set_alert_threshold").unavailableReason, /WarRoomMarketChart\.tsx/);
  assert.match(controlById("war-room.set_alert_threshold").unavailableReason, /tradesFeedModel\.ts/);
  assert.match(sourceText("src/components/warRoom/tradesFeedModel.ts"), /price \* size|fillPrice/);
  assert.doesNotMatch(sourceText("src/components/warRoom/WarRoomMarketChart.tsx"), /threshold/i);
  assert.equal(controlById("markets.set_alert_threshold").productStatus, "unavailable");
  assert.match(controlById("markets.set_alert_threshold").unavailableReason, /holderTradesTable\.jsx/);
  assert.doesNotMatch(sourceText("src/components/terminals/holder/holderTradesTable.jsx"), /alert/i);
  assert.equal(controlById("dashboard.set_alert_threshold").productStatus, "unavailable");
  assert.match(controlById("dashboard.set_alert_threshold").unavailableReason, /sheetTradeAlertsLogic\.js/);
  assert.doesNotMatch(sourceText("src/components/dashboardComposer/sheetTradeAlertsLogic.js"), /threshold/i);
  assert.match(sourceText("src/components/terminals/holder/traderTradeAlerts.jsx"), /Pause or resume the trade alerts/);
  assert.doesNotMatch(sourceText("src/components/terminals/holder/traderTradeAlerts.jsx"), /threshold/i);
  assert.doesNotMatch(sourceText("src/components/terminals/holder/browse/holderMarketBrowser.jsx"), /notional/i);
  assert.match(sourceText("src/components/terminals/holder/holderSession.jsx"), /useRegisterTerminalHost\("markets", chartHost\)/);
  assert.match(sourceText("src/components/terminals/holder/holderSession.jsx"), /useRegisterTerminalHost\("holders", chartHost\)/);
});

test("every listed surface has open and the family executors exist", () => {
  for (const surface of TERMINAL_SURFACES) {
    assert.ok(
      TERMINAL_CONTROLS.some((item) => item.surface === surface && (item.capabilityId === "terminal.open" || item.id.endsWith(".open"))),
      `missing open for ${surface}`,
    );
  }
  for (const id of [
    "terminal.open",
    "terminal.read_state",
    "terminal.apply_controls",
    "map.set_view",
    "map.set_projection",
    "map.set_filters",
    "map.toggle_supported_layer",
  ]) {
    assert.equal(typeof TERMINAL_EXECUTORS[id], "function", id);
  }
});
