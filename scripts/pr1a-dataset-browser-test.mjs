/**
 * Real Chrome browser test for PR1A dataset-keyed poller ownership.
 * Uses the repo modules (via @/ alias rewrite) inside Chromium.
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/pr1a-dataset-browser-test.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";

async function loadChromium() {
  try {
    return (await import("playwright-core")).chromium;
  } catch {
    console.log("Installing playwright-core…");
    execSync("npm install --no-save --no-package-lock --legacy-peer-deps playwright-core@1.49.1", {
      cwd: ROOT,
      stdio: "inherit",
    });
    return (await import("playwright-core")).chromium;
  }
}

function contentType(filePath) {
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json";
  return "text/html; charset=utf-8";
}

function rewriteAliases(source, fromFile) {
  // Rewrite @/… to absolute /src/… URLs for the browser.
  let text = source.replace(/(from\s+|import\s*\()\s*["']@\/([^"']+)["']/g, (match, prefix, rel) => {
    const cleaned = rel.replace(/\.jsx?$/, "");
    // Prefer exact file with extension.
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
  // Strip "use client" for browser ESM.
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
<html><head><meta charset="utf-8" /><title>PR1A browser test</title></head>
<body>
<pre id="out">loading…</pre>
<script type="module">
import { createLiveTradeDatasetPollerRegistry } from "/src/lib/realtime/liveTradeDatasetPoller.js";
import { createLiveTradeDatasetStore, selectTradeIds, selectTradeQuantityTotal } from "/src/lib/realtime/liveTradeDatasetStore.js";
import { createIncrementalTradeLineSeries } from "/src/lib/realtime/incrementalTradeLineSeries.js";
import { formatVisibleBand, visibleBandDamage } from "/src/lib/realtime/liveTradeDatasetStore.js";
import { resolveLiveSheetRecords } from "/src/lib/realtime/liveSheetPersist.js";

const out = document.getElementById("out");
const say = (m) => { out.textContent += "\\n" + m; };

window.runPr1aBrowserTest = async () => {
  const registry = createLiveTradeDatasetPollerRegistry();
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:browser:user:kalshi:trades:KXTEST: -";
  const seed = [];
  for (let i = 0; i < 150; i++) {
    seed.push({
      trade_id: "saved-" + i,
      created_time: 1700000000000 + i * 1000,
      count_fp: 1,
      yes_price_dollars: 0.45 + (i % 10) * 0.01,
      no_price_dollars: 0.55 - (i % 10) * 0.01,
      ticker: "KXTEST",
    });
  }
  seed.reverse();
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXTEST", feedKind: "trades" }, seed);

  const chart = createIncrementalTradeLineSeries({ title: "Trades · KXTEST", integrationId: "kalshiLive" });
  chart.rebuildFromRows(store.getRows(datasetId));
  store.subscribe(datasetId, (event) => {
    if (event?.type !== "rows") return;
    chart.applyDelta({
      revision: event.revision,
      changed: event.changed,
      reordered: event.reordered,
      addedIds: event.addedIds,
      deltaRows: event.deltaRows,
      rows: event.reordered ? store.getRows(datasetId) : event.deltaRows,
    });
  });

  let releaseHeld;
  const held = new Promise((resolve) => { releaseHeld = resolve; });
  let prints = 0;
  let timer = 0;
  let stopped = false;

  const startTransport = (_block, _def, handlers) => {
    const tick = async () => {
      if (stopped) return;
      if (prints === 0) {
        handlers.onStatus?.("holding");
        await held;
      }
      if (stopped) return;
      prints += 1;
      const row = {
        trade_id: "live-" + prints,
        created_time: 1700000100000 + prints * 25,
        count_fp: 2,
        yes_price_dollars: 0.62,
        no_price_dollars: 0.38,
        ticker: "KXTEST",
      };
      const applied = store.applyBatch(datasetId, [row]);
      handlers.onDataset?.(applied);
      handlers.onStatus?.("Receiving data");
      timer = window.setTimeout(tick, 40);
    };
    void tick();
    return { stop() { stopped = true; window.clearTimeout(timer); } };
  };

  const sheetKey = "tab:sheet-1";
  const chartKey = "tab:chart-1";
  const placed = registry.attachConsumer(datasetId, sheetKey, {
    block: { id: "sheet-1", datasetId, type: "sheet" },
    def: { endpoint: "trades" },
    startTransport,
    handlers: { onStatus() {}, onDataset() {} },
  });
  registry.attachConsumer(datasetId, chartKey, {
    block: { id: "chart-1", datasetId, type: "chart" },
    def: { endpoint: "trades" },
    startTransport,
    handlers: { onStatus() {}, onDataset() {} },
  });

  const chartLenBefore = chart.getSeriesLength();
  const detachSheet = registry.detachConsumer(datasetId, sheetKey);
  const runningAfterRemove = registry.isRunning(datasetId);

  // Release held mock print; chart-alone should advance.
  releaseHeld();
  await new Promise((r) => setTimeout(r, 120));
  const chartLenAfter = chart.getSeriesLength();
  const revisionAfter = store.getRevision(datasetId);

  const remount = registry.attachConsumer(datasetId, sheetKey, {
    block: { id: "sheet-1", datasetId, type: "sheet" },
    def: { endpoint: "trades" },
    startTransport,
    handlers: { onStatus() {}, onDataset() {} },
  });

  // Grid visible band while live.
  const columns = [
    { id: "trade_id" }, { id: "created_time" }, { id: "count_fp" },
    { id: "yes_price_dollars" }, { id: "no_price_dollars" }, { id: "ticker" },
  ];
  const band = formatVisibleBand(store.getRows(datasetId), columns, 0, 23, (v) => v == null ? "" : String(v));
  const damage = visibleBandDamage(columns.length, 0, 23, { prepended: 1 });

  // --- Save/reload proof (workspace rules) while still live ---
  // Seeded history (>120) is what an ordinary save should keep; live ticks must not replace it with 50.
  let blockRecords = seed.map((row) => ({ ...row }));
  const liveWhileSave = resolveLiveSheetRecords({
    existingRecords: blockRecords,
    incomingRecords: store.getRows(datasetId),
    datasetId,
    persistHistory: false,
  });
  const recordsAfterLiveSave = liveWhileSave.records === undefined ? blockRecords : liveWhileSave.records;
  const liveSaveKeptHistory = recordsAfterLiveSave.length === seed.length && recordsAfterLiveSave.length > 120;

  // In-batch duplicate id (last wins) while live.
  const dupBatch = [
    { trade_id: "dup-1", created_time: 1700000200000, count_fp: 2, yes_price_dollars: 0.4, ticker: "KXTEST" },
    { trade_id: "dup-1", created_time: 1700000200000, count_fp: 4, yes_price_dollars: 0.55, ticker: "KXTEST" },
  ];
  const beforeDupCount = store.selectCount(datasetId);
  const beforeDupQty = store.selectQuantityTotal(datasetId);
  store.applyBatch(datasetId, dupBatch);
  const afterDupCount = store.selectCount(datasetId);
  const afterDupQty = store.selectQuantityTotal(datasetId);
  const dupOk = afterDupCount === beforeDupCount + 1 && afterDupQty === beforeDupQty + 4;
  // Store is source of truth; chart only keeps a downsampled plotted window.
  const sheetChartMatch =
    chart.getSeriesLength() === afterDupCount &&
    new Set(store.selectTradeIds(datasetId)).size === afterDupCount &&
    store.selectQuantityTotal(datasetId) === afterDupQty;

  // Stop → fresh history snapshot → save → reload (new store, no backfill).
  const savedAtStop = store.getRows(datasetId).map((row) => ({ ...row }));
  registry.stopDataset(datasetId);
  store.setStatus(datasetId, { connection: "stopped", freshness: "held" });
  const stopPersist = resolveLiveSheetRecords({
    existingRecords: recordsAfterLiveSave,
    incomingRecords: savedAtStop,
    datasetId,
    persistHistory: true,
  });
  const persisted = stopPersist.records || [];
  const stopSaveOk = persisted.length === savedAtStop.length && persisted.length > 120;

  // Reload: new store from saved history (no second poller).
  const reloaded = createLiveTradeDatasetStore();
  reloaded.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXTEST", feedKind: "trades" }, persisted);
  const reloadIdsMatch =
    selectTradeIds(reloaded.getRows(datasetId)).slice(0, 40).join("|") ===
    selectTradeIds(persisted).slice(0, 40).join("|");
  const reloadQtyMatch = reloaded.selectQuantityTotal(datasetId) === selectTradeQuantityTotal(persisted);

  const result = {
    placed,
    startCount: registry.startCount(datasetId) || placed.startCount,
    // After stopDataset the entry is gone — capture remount startCount before stop.
    remount,
    detachSheet,
    runningAfterRemove,
    chartLenBefore,
    chartLenAfter,
    revisionAfter,
    bandCells: band.cellsFormatted,
    damageCells: damage.length,
    savedAtStopCount: savedAtStop.length,
    reloadedCount: reloaded.selectCount(datasetId),
    chartMetrics: chart.getMetrics(),
    statusAfterStop: store.getStatus(datasetId),
    liveSaveKeptHistory,
    recordsAfterLiveSaveCount: recordsAfterLiveSave.length,
    dupOk,
    sheetChartMatch,
    afterDupCount,
    afterDupQty,
    stopSaveOk,
    persistedCount: persisted.length,
    reloadIdsMatch,
    reloadQtyMatch,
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
      resolve({ server, url: `http://127.0.0.1:${server.address().port}/` });
    });
  });
}

const results = [];
const record = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass, detail: String(detail) });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

const chromium = await loadChromium();
const { server, url } = await startServer();
console.log("harness", url);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
page.on("pageerror", (err) => console.error("pageerror", err));
page.on("console", (msg) => {
  if (msg.type() === "error") console.error("console", msg.text());
});

try {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => typeof window.runPr1aBrowserTest === "function", null, { timeout: 30000 });
  const outcome = await page.evaluate(() => window.runPr1aBrowserTest());

  // Capture startCount from remount before we lost the poller entry.
  record("one poller on place", outcome.placed?.started === true && outcome.remount?.startCount === 1, `startCount=${outcome.remount?.startCount}`);
  record("sheet remove keeps poller", outcome.detachSheet?.stopped === false && outcome.runningAfterRemove === true, JSON.stringify(outcome.detachSheet));
  record("release held print advances chart", outcome.chartLenAfter > outcome.chartLenBefore, `${outcome.chartLenBefore}->${outcome.chartLenAfter}`);
  record("remount does not start second poller", outcome.remount?.reused === true && outcome.remount?.startCount === 1, JSON.stringify(outcome.remount));
  record("stop+reload preserves saved rows", outcome.reloadedCount === outcome.savedAtStopCount && outcome.reloadedCount > 120, `rows=${outcome.reloadedCount}`);
  record("grid visible band bounded", outcome.bandCells === 144 && outcome.damageCells === 144, `band=${outcome.bandCells}`);
  record("ordinary save while live keeps >120 history", outcome.liveSaveKeptHistory === true && outcome.recordsAfterLiveSaveCount > 120, `records=${outcome.recordsAfterLiveSaveCount}`);
  record("in-batch dup last-wins + sheet/chart match", outcome.dupOk === true && outcome.sheetChartMatch === true, `count=${outcome.afterDupCount} qty=${outcome.afterDupQty}`);
  record("Stop→save→reload IDs+qty", outcome.stopSaveOk === true && outcome.reloadIdsMatch === true && outcome.reloadQtyMatch === true && outcome.persistedCount > 120, `persisted=${outcome.persistedCount}`);

  fs.mkdirSync(path.join(STORE, "media"), { recursive: true });
  const shot = path.join(STORE, "media", "pr1a-dataset-browser-test.png");
  await page.screenshot({ path: shot, fullPage: true });
  const resultPath = path.join(STORE, "internal", "pr1a-browser-test-result.json");
  fs.writeFileSync(resultPath, JSON.stringify({ url, outcome, results }, null, 2));
  console.log("screenshot", shot);
  console.log("result", resultPath);

  if (results.some((r) => !r.pass)) process.exitCode = 1;
  else console.log("ALL PASS");
} finally {
  await browser.close();
  server.close();
}
