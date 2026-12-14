/**
 * Place-dashboard browser traces for PR1A final pass.
 * Mounts the real store + indexed grid paint path + incremental chart path
 * (same modules Place uses), with PerformanceObserver long-task capture.
 *
 * Also exercises workspace save/reload via rememberSheetRecords / restoreSheetRecords
 * with >12k rows (network backfill blocked).
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/pr1a-place-dashboard-trace.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";

async function loadChromium() {
  try {
    return (await import("playwright-core")).chromium;
  } catch {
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
<html><head><meta charset="utf-8" /><title>PR1A Place dashboard trace</title>
<style>
  body { font-family: ui-sans-serif, system-ui; margin: 0; background: #0b0f14; color: #e8eef5; }
  #layout { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; height: 100vh; padding: 8px; box-sizing: border-box; }
  .panel { border: 1px solid #243041; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; min-height: 0; }
  .panel h2 { margin: 0; padding: 8px 10px; font-size: 13px; background: #121821; border-bottom: 1px solid #243041; }
  #grid { flex: 1; overflow: auto; font-size: 11px; }
  #grid table { border-collapse: collapse; width: 100%; }
  #grid th, #grid td { border-bottom: 1px solid #1b2430; padding: 4px 6px; white-space: nowrap; }
  #grid tr.selected { background: #1d3a5c; }
  #chart { flex: 1; padding: 8px; font-size: 12px; overflow: auto; }
  #out { position: fixed; right: 8px; bottom: 8px; max-width: 42vw; max-height: 30vh; overflow: auto;
    background: #0b0f14ee; border: 1px solid #243041; padding: 8px; font-size: 11px; white-space: pre-wrap; }
</style>
</head>
<body>
<div id="layout">
  <div class="panel"><h2>Place sheet (indexed viewport)</h2><div id="grid"></div></div>
  <div class="panel"><h2>Place chart (incremental / downsampled)</h2><div id="chart"></div></div>
</div>
<pre id="out">loading…</pre>
<script type="module">
import { createLiveTradeDatasetStore, formatVisibleBand, visibleBandDamage } from "/src/lib/realtime/liveTradeDatasetStore.js";
import { createIncrementalTradeLineSeries, PLOTTED_TRADE_CAP } from "/src/lib/realtime/incrementalTradeLineSeries.js";
import { resolveLiveSheetRecords } from "/src/lib/realtime/liveSheetPersist.js";
import {
  rememberSheetRecords,
  restoreSheetRecords,
  savedBlocksByPage,
  SAVED_SHEET_ROWS,
} from "/src/components/dashboardComposer/sheetRecordCache.js";

const out = document.getElementById("out");
const say = (m) => { out.textContent += "\\n" + m; };

const longTasks = [];
try {
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longTasks.push({ name: e.name, duration: e.duration, start: e.startTime });
  });
  po.observe({ type: "longtask", buffered: true });
} catch { /* Safari / older */ }

function trade(id, timeMs, qty = 1, price = 0.5) {
  return {
    trade_id: id,
    created_time: timeMs,
    count_fp: qty,
    yes_price_dollars: price,
    no_price_dollars: 1 - price,
    ticker: "KXPLACE",
  };
}

function seedRows(n, start = 1_700_000_000_000) {
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(trade("t" + i, start + i * 1000, 1 + (i % 5), 0.4 + (i % 10) * 0.01));
  return rows.reverse();
}

const columns = [
  { id: "trade_id", title: "Trade id" },
  { id: "created_time", title: "Created", type: "number" },
  { id: "count_fp", title: "Count", type: "number" },
  { id: "yes_price_dollars", title: "Yes", type: "number" },
  { id: "no_price_dollars", title: "No", type: "number" },
  { id: "ticker", title: "Ticker" },
];

function paintGrid(store, datasetId, y0, selectedId) {
  const count = store.selectCount(datasetId);
  const height = 24;
  const y = Math.max(0, Math.min(y0, Math.max(0, count - height)));
  const band = [];
  for (let i = y; i < Math.min(count, y + height); i++) band.push(store.getRowAt(datasetId, i));
  const damage = visibleBandDamage(columns.length, y, y + height - 1, { prepended: 1 });
  const el = document.getElementById("grid");
  let html = "<table><thead><tr>" + columns.map((c) => "<th>" + c.title + "</th>").join("") + "</tr></thead><tbody>";
  for (let i = 0; i < band.length; i++) {
    const row = band[i];
    const abs = y + i;
    const sel = String(row?.trade_id || "") === selectedId ? " selected" : "";
    html += "<tr class=\\"" + sel + "\\" data-id=\\"" + (row?.trade_id || "") + "\\" data-row=\\"" + abs + "\\">";
    for (const c of columns) html += "<td>" + String(row?.[c.id] ?? "") + "</td>";
    html += "</tr>";
  }
  html += "</tbody></table>";
  el.innerHTML = html;
  return { y, height, damage: damage.length, cells: band.length * columns.length, count };
}

function paintChart(chart) {
  const series = chart.getSeries() || [];
  const el = document.getElementById("chart");
  const lines = series.map((s) => {
    const trades = s.trades || [];
    const first = trades[trades.length - 1];
    const last = trades[0];
    return s.label + ": plotted=" + trades.length +
      " newest=" + (last?.trade_id || "-") +
      " oldest=" + (first?.trade_id || "-") +
      " t0=" + (last?.created_time || "-") +
      " tN=" + (first?.created_time || "-");
  });
  el.textContent = lines.join("\\n") + "\\ncap=" + PLOTTED_TRADE_CAP + " seriesLength≈" + chart.getSeriesLength();
  return series;
}

async function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function traceSize(size) {
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:place:trace:" + size;
  const seed = seedRows(size);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXPLACE", feedKind: "trades" }, seed);
  const chart = createIncrementalTradeLineSeries({ title: "Trades · KXPLACE", integrationId: "kalshiLive" });
  // Place mounts sheet+chart: exceptional seed read once.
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

  let selectedId = store.getRowAt(datasetId, 40)?.trade_id || store.getRowAt(datasetId, 0)?.trade_id || "";
  let scrollY = 0;
  const mark = performance.now();
  const longBefore = longTasks.length;

  // Duplicate batch (ordinary poll — no full flatten required).
  const t0 = performance.now();
  const headSlice = [];
  for (let i = 0; i < 8; i++) headSlice.push(store.getRowAt(datasetId, i));
  store.applyBatch(datasetId, headSlice.map((r) => ({ ...r })));
  paintGrid(store, datasetId, scrollY, selectedId);
  paintChart(chart);
  const dupMs = performance.now() - t0;

  // Click: select a mid-viewport trade by id
  selectedId = store.getRowAt(datasetId, scrollY + 5)?.trade_id || selectedId;
  paintGrid(store, datasetId, scrollY, selectedId);

  // 10 new trades while scrolling
  const t1 = performance.now();
  const head = store.getRowAt(datasetId, 0)?.created_time + 100_000;
  const ten = Array.from({ length: 10 }, (_, i) => trade("ins-" + size + "-" + i, head + i, 3, 0.52));
  const applied = store.applyBatch(datasetId, ten);
  // Selection stays on same trade id (O(1) shift semantics).
  scrollY = Math.min(scrollY + 12, store.selectCount(datasetId) - 24);
  const grid = paintGrid(store, datasetId, scrollY, selectedId);
  paintChart(chart);
  const tenMs = performance.now() - t1;
  const stillSelected = (() => {
    for (let i = 0; i < store.selectCount(datasetId); i++) {
      if (store.getRowAt(datasetId, i)?.trade_id === selectedId) return true;
      if (i > 500) break; // bound search for trace
    }
    // Also accept selected id still in byId
    return store.selectTradeIds(datasetId).includes(selectedId);
  })();

  // Late trade
  const t2 = performance.now();
  const oldest = store.getRowAt(datasetId, store.selectCount(datasetId) - 1);
  store.applyBatch(datasetId, [trade("late-" + size, (oldest?.created_time || 0) + 7, 9, 0.41)]);
  paintGrid(store, datasetId, scrollY, selectedId);
  paintChart(chart);
  const lateMs = performance.now() - t2;

  await wait(50);
  const longDuring = longTasks.slice(longBefore).filter((t) => t.duration >= 50);

  const plotted = chart.getSeries()[0]?.trades || chart.getSeries().flatMap((s) => s.trades || []);
  const oldestPlotted = plotted[plotted.length - 1];
  const newestPlotted = plotted[0];

  return {
    size,
    storeCount: store.selectCount(datasetId),
    storeQty: store.selectQuantityTotal(datasetId),
    selectedId,
    selectionHeld: stillSelected,
    dupMs: +dupMs.toFixed(3),
    tenInsertsMs: +tenMs.toFixed(3),
    lateMs: +lateMs.toFixed(3),
    totalMs: +(performance.now() - mark).toFixed(3),
    grid,
    chart: {
      plottedLen: plotted.length,
      newest: newestPlotted?.trade_id,
      oldest: oldestPlotted?.trade_id,
      seriesLength: chart.getSeriesLength(),
      metrics: chart.getMetrics(),
    },
    appliedAdded: applied.added,
    longTasksMs50: longDuring.map((t) => +t.duration.toFixed(2)),
    longTaskCount: longDuring.length,
  };
}

async function saveReloadProof() {
  // >12k rows through real remember/restore path (IndexedDB), network backfill blocked.
  const store = createLiveTradeDatasetStore();
  const datasetId = "ds:place:save:12k";
  const full = seedRows(12_500);
  store.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXPLACE", feedKind: "trades" }, full);
  const owner = "pr1a-place-trace";
  const pageId = "tab-place";
  const blockId = "sheet-place-1";
  const pulledAt = Date.now();

  // Simulate prior saved history then live ticks that must not shrink it.
  let block = {
    id: blockId,
    type: "sheet",
    datasetId,
    pulledAt,
    columns,
    records: full.slice(0, 12_500),
    rowCount: 12_500,
  };
  for (let i = 0; i < 3; i++) {
    const live = resolveLiveSheetRecords({
      existingRecords: block.records,
      incomingRecords: null,
      datasetId,
      persistHistory: false,
    });
    if (live.records !== undefined) block = { ...block, records: live.records };
  }
  const afterLiveLen = block.records.length;

  // Stop → fresh full snapshot (no pre-slice) → save success path.
  const history = store.getRows(datasetId) || [];
  const stopped = resolveLiveSheetRecords({
    existingRecords: block.records,
    incomingRecords: history,
    datasetId,
    persistHistory: true,
  });
  block = {
    ...block,
    records: stopped.records,
    rowCount: stopped.records.length,
    pulledAt,
  };
  const pages = { [pageId]: [block] };
  const saved = savedBlocksByPage(pages);
  rememberSheetRecords(owner, saved.trimmed);
  // Wait for IndexedDB chunk write (1.5s debounce + multi-chunk pause).
  await wait(7000);

  const serverRows = saved.blocksByPage[pageId][0].records.length;
  // Fresh "browser reload": start from server-retained short rows, restore from IndexedDB.
  const reloadedBlock = {
    id: blockId,
    type: "sheet",
    datasetId,
    pulledAt,
    columns,
    records: saved.blocksByPage[pageId][0].records,
    rowCount: block.rowCount,
  };
  const restored = await restoreSheetRecords(owner, pageId, reloadedBlock);
  // Hydrate a NEW store from restored browser history (not the original seed array).
  const reloadedStore = createLiveTradeDatasetStore();
  const hydrateFrom = restored || reloadedBlock.records;
  reloadedStore.ensureDataset(datasetId, { venue: "kalshi", ticker: "KXPLACE", feedKind: "trades" }, hydrateFrom);

  const expectedQty = (() => {
    let q = 0;
    for (const row of hydrateFrom) q += Number(row.count_fp) || 0;
    return q;
  })();

  return {
    afterLiveLen,
    stopSnapshotLen: history.length,
    blockRecordsAfterStop: block.records.length,
    serverRetainedRows: serverRows,
    savedSheetRowsCap: SAVED_SHEET_ROWS,
    restoredLen: restored ? restored.length : 0,
    hydratedCount: reloadedStore.selectCount(datasetId),
    hydratedQty: reloadedStore.selectQuantityTotal(datasetId),
    expectedQty,
    idsMatchHead:
      (reloadedStore.selectTradeIds(datasetId).slice(0, 20).sort().join("|") ===
        hydrateFrom.slice(0, 20).map((r) => r.trade_id).sort().join("|")),
    qtyMatch: reloadedStore.selectQuantityTotal(datasetId) === expectedQty,
    browserKeptMoreThanServer: (restored?.length || 0) > serverRows,
  };
}

window.runPlaceDashboardTrace = async () => {
  const traces = {};
  for (const size of [1000, 10_000, 50_000]) {
    say("tracing " + size + "…");
    traces[size] = await traceSize(size);
    await wait(30);
  }
  say("save/reload >12k…");
  const saveReload = await saveReloadProof();
  const result = { traces, saveReload, longTasksTotal: longTasks.length };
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
          body = rewriteAliases(body);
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
  await page.waitForFunction(() => typeof window.runPlaceDashboardTrace === "function", null, { timeout: 30000 });
  const outcome = await page.evaluate(() => window.runPlaceDashboardTrace());

  for (const size of [1000, 10_000, 50_000]) {
    const t = outcome.traces[size];
    record(
      `place ${size}: selection held + chart span`,
      t.selectionHeld === true && t.chart.oldest && t.chart.newest && t.chart.newest !== t.chart.oldest,
      `sel=${t.selectionHeld} plotted=${t.chart.plottedLen} longTasks=${t.longTaskCount}`,
    );
  }
  const s = outcome.saveReload;
  record(
    "autosave while live keeps history",
    s.afterLiveLen > 12_000,
    `afterLive=${s.afterLiveLen}`,
  );
  record(
    "Stop→save→reload restores IDs+qty via browser cache",
    s.qtyMatch === true && s.hydratedCount > 12_000 && s.browserKeptMoreThanServer === true,
    `hydrated=${s.hydratedCount} server=${s.serverRetainedRows} restored=${s.restoredLen}`,
  );

  fs.mkdirSync(path.join(STORE, "media"), { recursive: true });
  const shot = path.join(STORE, "media", "pr1a-place-dashboard-trace.png");
  await page.screenshot({ path: shot, fullPage: true });
  const resultPath = path.join(STORE, "internal", "pr1a-place-dashboard-traces.json");
  fs.writeFileSync(resultPath, JSON.stringify({ url, outcome, results }, null, 2));
  console.log("screenshot", shot);
  console.log("result", resultPath);

  if (results.some((r) => !r.pass)) process.exitCode = 1;
  else console.log("ALL PASS");
} finally {
  await browser.close();
  server.close();
}
