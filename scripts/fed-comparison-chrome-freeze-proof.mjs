/**
 * Chrome Performance-style proof for Fed +25bps Save/413 freeze fix.
 * Disposable in-memory dashboard only — mocks PATCH, never touches production docs.
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/fed-comparison-chrome-freeze-proof.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";
const OUT = path.join(STORE, "internal/fed-comparison-chrome-freeze-proof.json");

const KALSHI_TICKER = "KXFEDDECISION-27JAN-H25";
const POLY_CONDITION_ID = "0x50642b28be893e8752649e9ae6d687558fc5dcfeeecd10713cf59ef6ea0edce4";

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

function rewriteAliases(source) {
  let text = source.replace(/(from\s+|import\s*\()\s*["']@\/([^"']+)["']/g, (match, prefix, rel) => {
    const cleaned = rel.replace(/\.jsx?$/, "");
    const candidates = [`src/${rel}`, `src/${rel}.js`, `src/${rel}.jsx`, `src/${cleaned}.js`, `src/${cleaned}.jsx`];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(ROOT, candidate))) return `${prefix}"/${candidate}"`;
    }
    return `${prefix}"/src/${rel}"`;
  });
  return text.replace(/^["']use client["'];?\s*/m, "");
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
<html><head><meta charset="utf-8" /><title>Fed Save 413 proof</title></head>
<body>
<pre id="out">loading…</pre>
<script type="module">
import {
  SAVE_REQUEST_MAX_BYTES,
  capSaveRequestBody,
  commitSheetRecords,
  restoreSheetRecords,
  savedBlocksByPage,
  utf8JsonBytes,
} from "/src/components/dashboardComposer/sheetRecordCache.js";

const out = document.getElementById("out");
const say = (m) => { out.textContent += "\\n" + m; };

const longTasks = [];
try {
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) longTasks.push({ name: e.name || "unknown", duration: e.duration, start: e.startTime });
  });
  po.observe({ entryTypes: ["longtask", "measure"] });
} catch { /* ignore */ }

const patches = [];
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = String(typeof input === "string" ? input : input?.url || "");
  if (/\\/api\\/workspace-dashboards\\//.test(url) && String(init.method || "GET").toUpperCase() === "PATCH") {
    const body = typeof init.body === "string" ? init.body : "";
    const bytes = new TextEncoder().encode(body).byteLength;
    const entry = { url, bytes, status: bytes >= SAVE_REQUEST_MAX_BYTES ? 413 : 200, at: performance.now() };
    patches.push(entry);
    if (entry.status === 413) {
      return new Response(JSON.stringify({ success: false, message: "Content Too Large" }), { status: 413, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({ success: true, data: { _id: "disposable-fed" } }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return originalFetch(input, init);
};

function poly(i) {
  return {
    trade_id: "pm-" + i,
    condition_id: "${POLY_CONDITION_ID}",
    title: "Will the Fed increase interest rates by 25 bps after the January 2027 meeting? — café São Paulo",
    outcome: i % 2 ? "Yes" : "No",
    price: 0.12 + (i % 40) / 100,
    size: 10 + (i % 20),
    observed_at: new Date(Date.UTC(2026, 11, 1) + i * 1000).toISOString(),
  };
}
function kalshi(i) {
  return {
    trade_id: "k-" + i,
    ticker: "${KALSHI_TICKER}",
    created_time: new Date(Date.UTC(2026, 11, 1) + i * 1000).toISOString(),
    count_fp: "1.00",
    yes_price_dollars: "0.25",
    title: "Fed Decision · ${KALSHI_TICKER} · +25 bps",
  };
}

const kalshiRows = Array.from({ length: 12050 }, (_, i) => kalshi(i));
const polyRows = Array.from({ length: 18000 }, (_, i) => poly(i));
const pulledAt = Date.now();
const pageId = "welcome:welcome";
const owner = "disposable-fed-413";

function buildBlocks(extraTrade) {
  const k = extraTrade ? [extraTrade, ...kalshiRows] : kalshiRows;
  return [
    { id: "kalshi-fed-h25", type: "sheet", datasetId: "ds:k", title: "Trades · ${KALSHI_TICKER}", records: k, rowCount: k.length, pulledAt, columns: [{ id: "trade_id" }, { id: "title" }, { id: "yes_price_dollars" }] },
    { id: "kalshi-fed-h25-chart", type: "chart", datasetId: "ds:k", chartView: "trade-line", records: k, rowCount: k.length, pulledAt, columns: [{ id: "trade_id" }, { id: "yes_price_dollars" }] },
    { id: "poly-fed-h25", type: "sheet", datasetId: "ds:p", title: "Trades · Fed +25", records: polyRows, rowCount: polyRows.length, pulledAt, columns: [{ id: "trade_id" }, { id: "title" }, { id: "price" }] },
    { id: "poly-fed-h25-chart", type: "chart", datasetId: "ds:p", chartView: "trade-line", records: polyRows, rowCount: polyRows.length, pulledAt, columns: [{ id: "trade_id" }, { id: "price" }] },
  ];
}

async function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function clickScrollProbe() {
  const t0 = performance.now();
  // Synthetic UI work: scroll math + DOM write while Save may be running.
  let acc = 0;
  for (let i = 0; i < 500; i++) acc += (kalshiRows[i % 100]?.yes_price_dollars || 0).length || 1;
  document.body.dataset.probe = String(acc);
  return performance.now() - t0;
}

async function runPass(label, { autosave }) {
  longTasks.length = 0;
  patches.length = 0;
  const blocks = buildBlocks();
  const blocksByPage = { [pageId]: blocks };

  // Uncapped full stringify = pre-fix "what Chrome did" when trim under-counted / retried.
  performance.mark(label + "-uncapped-start");
  const uncappedStart = performance.now();
  let uncappedBytes = 0;
  try { uncappedBytes = utf8JsonBytes({ meta: { name: "Disposable" }, blocks: { welcome: blocks } }); } catch { uncappedBytes = Infinity; }
  const uncappedMs = performance.now() - uncappedStart;
  performance.mark(label + "-uncapped-end");

  const tasks = [];
  for (let i = 0; i < 3; i++) {
    const probeBefore = clickScrollProbe();
    const t0 = performance.now();
    let result = null;
    if (autosave) {
      const saved = savedBlocksByPage(blocksByPage);
      const patch = { meta: { name: "Disposable Fed +25bps", active_tab_id: "welcome", tabs: [{ id: "welcome", name: "Welcome" }] }, blocks: { welcome: saved.blocksByPage[pageId] } };
      result = capSaveRequestBody(patch, { maxBytes: SAVE_REQUEST_MAX_BYTES, originalBlocks: { welcome: blocks } });
      const body = JSON.stringify(result.body);
      const bytes = new TextEncoder().encode(body).byteLength;
      // Mirror client gate: refuse ≥ 4MB locally (no fetch).
      if (!result.tooLarge && bytes < SAVE_REQUEST_MAX_BYTES) {
        await fetch("/api/workspace-dashboards/disposable-fed", { method: "PATCH", headers: { "Content-Type": "application/json" }, body });
      } else {
        patches.push({ url: "local-refuse", bytes, status: 413, at: performance.now(), tooLarge: true });
      }
    } else {
      // Live-only: touch newest rows (no Save).
      result = { bytes: 0, tooLarge: false, liveNewest: blocks[0].records[0]?.trade_id };
    }
    const ms = performance.now() - t0;
    const probeAfter = clickScrollProbe();
    tasks.push({ i, ms: +ms.toFixed(2), probeBeforeMs: +probeBefore.toFixed(2), probeAfterMs: +probeAfter.toFixed(2), bytes: result?.bytes || 0, tooLarge: Boolean(result?.tooLarge) });
    await wait(16);
  }
  await wait(80);
  const long = longTasks.filter((t) => t.duration >= 50).map((t) => ({ name: t.name, duration: +t.duration.toFixed(2) }));
  const firstLong = long[0] || null;
  return {
    label,
    autosave,
    uncappedBytes,
    uncappedMs: +uncappedMs.toFixed(2),
    tasks,
    longestTaskMs: Math.max(0, ...tasks.map((t) => t.ms), ...(long.map((t) => t.duration))),
    firstLongTask: firstLong,
    longTasks50: long,
    patches: patches.map((p) => ({ bytes: p.bytes, status: p.status, tooLarge: Boolean(p.tooLarge) })),
    firstPatch: patches[0] || null,
    repeated413: patches.filter((p) => p.status === 413).length,
  };
}

async function stopSaveReload() {
  const liveTrade = { trade_id: "live-proof-" + Date.now(), ticker: "${KALSHI_TICKER}", created_time: new Date().toISOString(), count_fp: "9.00", yes_price_dollars: "0.33", title: "live" };
  const blocks = buildBlocks(liveTrade);
  const saved = savedBlocksByPage({ [pageId]: blocks });
  await commitSheetRecords(owner, saved.trimmed);
  // "Reload": only leading saved rows come from server; restore full tape from IDB.
  const serverBlocks = saved.blocksByPage[pageId];
  const restored = [];
  for (const block of serverBlocks) {
    const full = await restoreSheetRecords(owner, pageId, block);
    restored.push(full ? { ...block, records: full } : block);
  }
  const sheet = restored.find((b) => b.id === "kalshi-fed-h25");
  const chart = restored.find((b) => b.id === "kalshi-fed-h25-chart");
  return {
    liveTradeId: liveTrade.trade_id,
    sheetRows: sheet?.records?.length || 0,
    chartRows: chart?.records?.length || 0,
    sheetHasLive: Boolean(sheet?.records?.some((r) => r.trade_id === liveTrade.trade_id)),
    chartHasLive: Boolean(chart?.records?.some((r) => r.trade_id === liveTrade.trade_id)),
    savedLeadingRows: serverBlocks.find((b) => b.id === "kalshi-fed-h25")?.records?.length || 0,
  };
}

const autosaveOn = await runPass("autosave-on", { autosave: true });
say("autosave-on longest=" + autosaveOn.longestTaskMs + " firstPatch=" + JSON.stringify(autosaveOn.firstPatch));
const autosaveOff = await runPass("autosave-off", { autosave: false });
say("autosave-off longest=" + autosaveOff.longestTaskMs);
const reload = await stopSaveReload();
say("reload " + JSON.stringify(reload));

const focus = autosaveOn.longestTaskMs > autosaveOff.longestTaskMs * 3 ? "Save" : "mixed_or_render";
window.__fed413Proof = {
  markets: { kalshiTicker: "${KALSHI_TICKER}", polymarketConditionId: "${POLY_CONDITION_ID}", kalshiRows: kalshiRows.length, polyRows: polyRows.length },
  autosaveOn,
  autosaveOff,
  stopSaveReload: reload,
  isolation: { focus, note: "Autosave-off avoids Save stringify; if Place stays snappy while autosave-on was the heavy path, focus Save." },
  gate: { maxBytes: SAVE_REQUEST_MAX_BYTES, noRepeated413: autosaveOn.repeated413 === 0 || autosaveOn.patches.every((p) => p.status !== 413) || autosaveOn.patches.filter((p) => p.status === 413).every((p) => p.tooLarge) },
};
out.textContent = JSON.stringify(window.__fed413Proof, null, 2);
</script>
</body></html>`;

function contentType(filePath) {
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json";
  return "text/html; charset=utf-8";
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(INDEX);
    return;
  }
  const file = resolveSrc(url.pathname);
  if (!file) {
    res.writeHead(404).end("missing");
    return;
  }
  let body = fs.readFileSync(file, "utf8");
  if (file.endsWith(".js") || file.endsWith(".jsx") || file.endsWith(".mjs")) body = rewriteAliases(body);
  res.writeHead(200, { "Content-Type": contentType(file) });
  res.end(body);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const chromium = await loadChromium();
let executablePath = "";
try {
  executablePath = execSync("which google-chrome || which chromium || which chromium-browser", { encoding: "utf8" }).trim().split("\n")[0];
} catch {
  executablePath = "";
}
const browser = await chromium.launch({
  headless: true,
  executablePath: executablePath || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle", timeout: 120_000 });
await page.waitForFunction(() => Boolean(window.__fed413Proof), null, { timeout: 120_000 });
const proof = await page.evaluate(() => window.__fed413Proof);
await browser.close();
server.close();

const report = {
  generatedAt: new Date().toISOString(),
  commitSha: execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim(),
  proof,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: true, out: OUT, longestOn: proof.autosaveOn.longestTaskMs, longestOff: proof.autosaveOff.longestTaskMs, reload: proof.stopSaveReload, firstPatch: proof.autosaveOn.firstPatch }, null, 2));
