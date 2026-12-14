/**
 * Full dashboard browser regression (PR1A reload):
 * Place → Live → new trade → Stop → Save → reload (fresh JS runtime, backfill blocked).
 * Assert sheet+chart render, trade survives, Live again → exactly one poller.
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/pr1a-reload-dashboard-regression.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";
const ARTIFACT = path.join(STORE, "internal", "pr1a-reload-dashboard-regression.json");

async function loadChromium() {
  try {
    return (await import("playwright-core")).chromium;
  } catch {
    console.log("Installing playwright-core…");
    execSync(
      "npm install --no-save --no-package-lock --legacy-peer-deps playwright-core@1.49.1",
      { cwd: ROOT, stdio: "inherit" },
    );
    return (await import("playwright-core")).chromium;
  }
}

function contentType(filePath) {
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json";
  return "text/html; charset=utf-8";
}

function rewriteAliases(source) {
  let text = source.replace(/(from\s+|import\s*\()\s*["']@\/([^"']+)["']/g, (match, prefix, rel) => {
    const cleaned = rel.replace(/\.jsx?$/, "");
    const candidates = [
      `src/${rel}`,
      `src/${rel}.js`,
      `src/${rel}.jsx`,
      `src/${cleaned}.js`,
      `src/${cleaned}.jsx`,
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(ROOT, candidate))) {
        return `${prefix}"/${candidate}"`;
      }
    }
    return `${prefix}"/src/${rel}"`;
  });
  text = text.replace(/^["']use client["'];?\s*/m, "");
  return text;
}

function resolveSrc(urlPath) {
  const rel = decodeURIComponent(urlPath.replace(/^\//, ""));
  const abs = path.join(ROOT, rel);
  if (!abs.startsWith(ROOT)) return null;
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  for (const ext of [".js", ".jsx", ".mjs"]) {
    if (fs.existsSync(abs + ext)) return abs + ext;
  }
  return null;
}

const INDEX = `<!doctype html>
<html><head><meta charset="utf-8"/><title>PR1A reload dashboard</title></head>
<body>
<pre id="out">loading…</pre>
<div id="sheet" data-testid="sheet-view"></div>
<div id="chart" data-testid="chart-view"></div>
<script type="module">
import { createLiveTradeDatasetPollerRegistry } from "/src/lib/realtime/liveTradeDatasetPoller.js";
import {
  createLiveTradeDatasetStore,
  hydrateLiveTradeDatasetFromSaved,
  selectTradeIds,
} from "/src/lib/realtime/liveTradeDatasetStore.js";
import { bindLiveTradeChartEngine } from "/src/lib/realtime/liveTradeChartBinding.js";
import { resolveLiveSheetRecords } from "/src/lib/realtime/liveSheetPersist.js";

const out = document.getElementById("out");
const say = (m) => { out.textContent += "\\n" + m; };

function trade(id, t, price = 0.55) {
  return {
    trade_id: id,
    created_time: t,
    count_fp: 2,
    yes_price_dollars: price,
    no_price_dollars: 1 - price,
    ticker: "KXRELOAD",
  };
}

window.runReloadDashboardRegression = async () => {
  const datasetId = "ds:reload:dash:kalshi:trades:KXRELOAD";
  const source = { venue: "kalshi", ticker: "KXRELOAD", feedKind: "trades" };
  const sheetMeta = {
    type: "sheet",
    id: "sheet-1",
    datasetId,
    title: "Trades · KXRELOAD",
    integrationId: "kalshiLive",
    table: "trades",
  };
  const chartMeta = {
    type: "chart",
    id: "chart-1",
    datasetId,
    sourceSheetId: "sheet-1",
    title: "Trades · KXRELOAD",
    integrationId: "kalshiLive",
    table: "trades",
  };

  // ——— Place: seed store + bind sheet/chart consumers ———
  const store = createLiveTradeDatasetStore();
  const registry = createLiveTradeDatasetPollerRegistry();
  const seed = Array.from({ length: 30 }, (_, i) => trade("seed-" + i, 1700000000000 + i * 1000, 0.4));
  store.ensureDataset(datasetId, source, seed);

  let backfillCalls = 0;
  const startTransport = (_block, _def, handlers) => {
    let stopped = false;
    // Intentionally no historical backfill fetch — restore path must not network.
    handlers.onStatus?.("Receiving data");
    return {
      stop() { stopped = true; },
      _stopped: () => stopped,
      noteBackfill() { backfillCalls += 1; },
    };
  };

  const sheetKey = "tab:sheet-1";
  const chartKey = "tab:chart-1";
  const placed = registry.attachConsumer(datasetId, sheetKey, {
    block: { ...sheetMeta },
    def: { endpoint: "trades" },
    startTransport,
    handlers: {
      onStatus() {},
      onDataset(ev) {
        document.getElementById("sheet").textContent =
          "sheet rows=" + store.selectCount(ev.datasetId);
      },
    },
  });
  registry.attachConsumer(datasetId, chartKey, {
    block: { ...chartMeta },
    def: { endpoint: "trades" },
    startTransport,
    handlers: { onStatus() {}, onDataset() {} },
  });

  const chartBinding = bindLiveTradeChartEngine({
    datasetId,
    timeframe: "all",
    sheetMeta,
    store,
  });
  document.getElementById("sheet").textContent = "sheet rows=" + store.selectCount(datasetId);
  document.getElementById("chart").textContent =
    "chart seriesLen=" + (chartBinding.getEngine()?.getSeriesLength?.() || 0);

  // ——— Live: receive a new trade ———
  const liveTrade = trade("live-new-1", 1700000000000 + 30 * 1000 + 500, 0.62);
  store.applyBatch(datasetId, [liveTrade]);
  document.getElementById("sheet").textContent = "sheet rows=" + store.selectCount(datasetId);
  document.getElementById("chart").textContent =
    "chart seriesLen=" + (chartBinding.getEngine()?.getSeriesLength?.() || 0);
  const liveIds = new Set(store.selectTradeIds(datasetId));
  const liveTradePresent = liveIds.has("live-new-1");
  const startCountLive = registry.startCount(datasetId);

  // ——— Stop → Save (persist history; no pre-slice) ———
  chartBinding.unbind();
  registry.stopDataset(datasetId);
  store.setStatus(datasetId, { connection: "stopped", freshness: "held" });
  const history = store.getRows(datasetId) || [];
  const stopPersist = resolveLiveSheetRecords({
    existingRecords: seed,
    incomingRecords: history,
    datasetId,
    persistHistory: true,
  });
  const savedSheet = {
    ...sheetMeta,
    records: stopPersist.records || history,
    rowCount: (stopPersist.records || history).length,
  };
  const savedChart = { ...chartMeta, datasetId };
  const savedDashboard = { sheet: savedSheet, chart: savedChart };
  const savedTradeSurvived = selectTradeIds(savedSheet.records).includes("live-new-1");

  // ——— Reload: fresh JS runtime (new store + registry), backfill blocked ———
  const store2 = createLiveTradeDatasetStore();
  const registry2 = createLiveTradeDatasetPollerRegistry();
  // Simulate canvas hydrate from saved blocks — no network backfill.
  hydrateLiveTradeDatasetFromSaved(store2, datasetId, savedDashboard.sheet);
  // Chart binds on reload without a prior Live/ensure from Place.
  let reloadThrew = null;
  let reloadBinding;
  try {
    reloadBinding = bindLiveTradeChartEngine({
      datasetId,
      timeframe: "all",
      sheetMeta: {
        ...savedDashboard.sheet,
        // chart-only style meta also OK
      },
      store: store2,
    });
  } catch (err) {
    reloadThrew = String(err?.message || err);
  }
  const chartOnlyBinding = bindLiveTradeChartEngine({
    datasetId: datasetId + ":chart-only",
    timeframe: "all",
    sheetMeta: {
      type: "chart",
      datasetId: datasetId + ":chart-only",
      title: "Trades · KXRELOAD",
      integrationId: "kalshiLive",
      table: "trades",
      records: savedSheet.records,
    },
    store: store2,
  });

  const sheetViewOk = store2.selectCount(datasetId) === savedSheet.records.length;
  const chartViewOk = reloadBinding?.ready === true && (reloadBinding.getEngine()?.getSeriesLength?.() || 0) > 0;
  const tradeSurvivedReload = store2.selectTradeIds(datasetId).includes("live-new-1");
  const chartOnlyOk = chartOnlyBinding?.ready === true && !reloadThrew;

  document.getElementById("sheet").textContent = "sheet rows=" + store2.selectCount(datasetId);
  document.getElementById("chart").textContent =
    "chart seriesLen=" + (reloadBinding?.getEngine()?.getSeriesLength?.() || 0);

  // ——— Live again → exactly one poller ———
  backfillCalls = 0;
  const reLive = registry2.attachConsumer(datasetId, sheetKey, {
    block: { ...savedSheet },
    def: { endpoint: "trades" },
    startTransport,
    handlers: { onStatus() {}, onDataset() {} },
  });
  const reLiveChart = registry2.attachConsumer(datasetId, chartKey, {
    block: { ...savedChart },
    def: { endpoint: "trades" },
    startTransport,
    handlers: { onStatus() {}, onDataset() {} },
  });
  const onePoller =
    (registry2.startCount(datasetId) === 1) &&
    (reLive.startCount === 1 || reLive.reused === true) &&
    (reLiveChart.reused === true || registry2.startCount(datasetId) === 1);

  reloadBinding?.unbind?.();
  chartOnlyBinding?.unbind?.();

  const result = {
    ok:
      liveTradePresent &&
      savedTradeSurvived &&
      !reloadThrew &&
      sheetViewOk &&
      chartViewOk &&
      tradeSurvivedReload &&
      chartOnlyOk &&
      onePoller &&
      backfillCalls === 0 &&
      startCountLive === 1,
    checks: {
      liveTradePresent,
      savedTradeSurvived,
      reloadThrew,
      sheetViewOk,
      chartViewOk,
      tradeSurvivedReload,
      chartOnlyOk,
      onePoller,
      backfillCalls,
      startCountLive,
      placedStartCount: placed.startCount,
      reLive,
      reLiveChart,
      savedCount: savedSheet.records.length,
      reloadedCount: store2.selectCount(datasetId),
    },
  };
  say(JSON.stringify(result, null, 2));
  return result;
};

document.getElementById("out").textContent = "ready";
</script>
</body></html>`;

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, "http://127.0.0.1");
        if (url.pathname === "/" || url.pathname === "/index.html") {
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
          res.end(INDEX);
          return;
        }
        const filePath = resolveSrc(url.pathname);
        if (!filePath) {
          res.writeHead(404).end("not found " + url.pathname);
          return;
        }
        let body = fs.readFileSync(filePath, "utf8");
        if (filePath.endsWith(".js") || filePath.endsWith(".jsx") || filePath.endsWith(".mjs")) {
          body = rewriteAliases(body, filePath);
        }
        res.writeHead(200, { "content-type": contentType(filePath) });
        res.end(body);
      } catch (err) {
        res.writeHead(500).end(String(err?.stack || err));
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

const { server, port } = await startServer();
const chromium = await loadChromium();
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
page.on("pageerror", (err) => console.error("pageerror", err.message));
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => typeof window.runReloadDashboardRegression === "function", null, {
  timeout: 30000,
});
const outcome = await page.evaluate(() => window.runReloadDashboardRegression());
await browser.close();
server.close();

fs.mkdirSync(path.dirname(ARTIFACT), { recursive: true });
const summary = { ...outcome, at: new Date().toISOString(), artifact: ARTIFACT };
fs.writeFileSync(ARTIFACT, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exit(1);
console.log("PASS pr1a-reload-dashboard-regression →", ARTIFACT);
