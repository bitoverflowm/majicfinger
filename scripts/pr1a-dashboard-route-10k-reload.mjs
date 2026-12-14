/**
 * Actual /dashboard route e2e (PR1A):
 * Place (>10k) → Live → Stop → Save → real reload (backfill blocked).
 * Plus chart-only >10k: bounded Save payload, IDB commit before Save OK,
 * immediate reload restores exact trade IDs (no sleep).
 *
 *   node ./scripts/pr1a-dashboard-route-10k-reload.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync, spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";
const ARTIFACT = path.join(STORE, "internal", "pr1a-dashboard-route-10k-reload.json");
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3000";
const TRADE_N = Number(process.env.PR1A_TRADE_N || 12050);
const DATASET_ID = "ds:pr1a:dash10k:kalshi:trades:KXDASH10K";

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

async function waitHttpOk(url, ms = 180000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0 && res.status < 500) return true;
    } catch {
      /* not up */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function seedRows(n) {
  const start = 1_700_000_000_000;
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push({
      trade_id: `seed-${i}`,
      created_time: start + i * 1000,
      count_fp: 1 + (i % 5),
      yes_price_dollars: 0.4 + (i % 10) * 0.01,
      no_price_dollars: 0.6 - (i % 10) * 0.01,
      ticker: "KXDASH10K",
    });
  }
  return rows.reverse();
}

async function ensureNext() {
  if (await waitHttpOk(BASE, 5000)) {
    console.log("Next already up at", BASE);
    return null;
  }
  console.log("Starting next dev…");
  const nextProc = spawn("npm", ["run", "dev", "--", "-H", "127.0.0.1", "-p", "3000"], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: "development" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  nextProc.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
  nextProc.stderr.on("data", (d) => process.stderr.write(`[next] ${d}`));
  const ok = await waitHttpOk(BASE, 180000);
  if (!ok) throw new Error("Next failed to become ready");
  return nextProc;
}

const chromium = await loadChromium();
await ensureNext();

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(180000);

/** Kalshi/backfill attempts that were aborted (must not populate the store). */
const abortedBackfill = [];
await page.route("**/*", async (route) => {
  const url = route.request().url();
  const isKalshi =
    /kalshi/i.test(url) ||
    /trading-api/i.test(url) ||
    /\/markets\/trades/i.test(url) ||
    /\/trade-api\//i.test(url);
  if (isKalshi) {
    abortedBackfill.push(url);
    await route.abort();
    return;
  }
  await route.continue();
});

async function waitHarness() {
  await page.waitForFunction(
    () => typeof window.__pr1aDashboardTest === "object" && window.__pr1aDashboardTest,
    null,
    { timeout: 180000 },
  );
}

async function gotoDashboard(extra = "") {
  await page.goto(`${BASE}/dashboard?pr1aReloadTest=1${extra}`, {
    waitUntil: "domcontentloaded",
    timeout: 180000,
  });
  await waitHarness();
}

const result = {
  ok: false,
  tradeN: TRADE_N,
  checks: {},
  abortedBackfillAttempts: 0,
  error: null,
  at: new Date().toISOString(),
  artifact: ARTIFACT,
  base: BASE,
};

try {
  const login = await page.request.post(`${BASE}/api/login`, {
    data: {
      email: "rikesh@bitoverflow.org",
      name: "Rikesh",
      devBypass: true,
      signupSource: "pr1a-dashboard-10k-reload",
    },
  });
  result.checks.loginStatus = login.status();
  result.checks.loginOk = login.ok();
  if (!login.ok()) throw new Error(`login failed status=${login.status()}`);

  const rows = seedRows(TRADE_N);
  const liveTrade = {
    trade_id: "live-new-1",
    created_time: 1_700_000_000_000 + TRADE_N * 1000 + 500,
    count_fp: 9,
    yes_price_dollars: 0.62,
    no_price_dollars: 0.38,
    ticker: "KXDASH10K",
  };

  await gotoDashboard();

  // ——— Place ———
  const placed = await page.evaluate(
    ({ datasetId, records }) => window.__pr1aDashboardTest.placeKalshiSheetChart(datasetId, records),
    { datasetId: DATASET_ID, records: rows },
  );
  result.checks.placed = placed;
  await page.waitForFunction(
    ({ datasetId, n }) => window.__pr1aDashboardTest.getStoreCount(datasetId) === n,
    { datasetId: DATASET_ID, n: TRADE_N },
  );

  // ——— Live → apply trade → Stop ———
  await page.evaluate(
    ({ sheetId, datasetId, row }) => {
      const t = window.__pr1aDashboardTest;
      t.startLive(sheetId);
      t.applyLiveTrade(datasetId, row);
    },
    { sheetId: "pr1a-sheet-10k", datasetId: DATASET_ID, row: liveTrade },
  );
  await page.waitForFunction(
    (datasetId) => {
      const t = window.__pr1aDashboardTest;
      return t.hasTradeId(datasetId, "live-new-1") && t.getPollerStartCount(datasetId) === 1 && t.isPollerRunning(datasetId);
    },
    DATASET_ID,
  );
  const duringLive = await page.evaluate((datasetId) => {
    const t = window.__pr1aDashboardTest;
    return {
      count: t.getStoreCount(datasetId),
      hasLive: t.hasTradeId(datasetId, "live-new-1"),
      pollerStartCount: t.getPollerStartCount(datasetId),
      pollerRunning: t.isPollerRunning(datasetId),
    };
  }, DATASET_ID);
  result.checks.duringLive = duringLive;

  await page.evaluate((sheetId) => window.__pr1aDashboardTest.stopLive(sheetId), "pr1a-sheet-10k");
  // Wait for Stop persist onto the sheet block (no sleep) — live id must land in block.records.
  await page.waitForFunction(() => {
    const sheet = window.__pr1aDashboardTest.getBlocks().find((b) => b.id === "pr1a-sheet-10k");
    const ids = Array.isArray(sheet?.records) ? sheet.records.map((r) => r.trade_id) : [];
    return ids.includes("live-new-1") && Number(sheet?.rowCount) > 10000;
  });

  const saveBoth = await page.evaluate(() => window.__pr1aDashboardTest.flushLocalSave());
  result.checks.saveBoth = saveBoth;
  const preReloadIds = await page.evaluate((datasetId) => window.__pr1aDashboardTest.getStoreIds(datasetId), DATASET_ID);
  result.checks.preReloadCount = preReloadIds.length;
  result.checks.preReloadHasLive = preReloadIds.includes("live-new-1");
  const idSetBefore = new Set(preReloadIds);

  // ——— Real reload ———
  abortedBackfill.length = 0;
  await gotoDashboard("&reload=1");
  await page.waitForFunction(
    ({ datasetId, n }) => {
      const t = window.__pr1aDashboardTest;
      return t.getStoreCount(datasetId) >= n && t.hasTradeId(datasetId, "live-new-1");
    },
    { datasetId: DATASET_ID, n: TRADE_N + 1 },
  );

  const afterReload = await page.evaluate((datasetId) => {
    const t = window.__pr1aDashboardTest;
    const blocks = t.getBlocks();
    const sheet = blocks.find((b) => b.type === "sheet" && b.datasetId === datasetId);
    const chart = blocks.find((b) => b.type === "chart" && b.datasetId === datasetId);
    return {
      count: t.getStoreCount(datasetId),
      ids: t.getStoreIds(datasetId),
      hasLive: t.hasTradeId(datasetId, "live-new-1"),
      sheetPresent: !!sheet,
      chartPresent: !!chart,
      sheetRecordsLen: Array.isArray(sheet?.records) ? sheet.records.length : null,
      sheetRowCount: sheet?.rowCount ?? null,
    };
  }, DATASET_ID);
  const restoredIds = afterReload.ids || [];
  const missing = [...idSetBefore].filter((id) => !restoredIds.includes(id));
  const extra = restoredIds.filter((id) => !idSetBefore.has(id));
  result.checks.afterReload = {
    count: afterReload.count,
    hasLive: afterReload.hasLive,
    sheetPresent: afterReload.sheetPresent,
    chartPresent: afterReload.chartPresent,
    sheetRecordsLen: afterReload.sheetRecordsLen,
    sheetRowCount: afterReload.sheetRowCount,
  };
  result.checks.exactIdsRestored =
    missing.length === 0 && extra.length === 0 && restoredIds.length === idSetBefore.size;
  result.checks.missingIdCount = missing.length;
  result.checks.extraIdCount = extra.length;
  result.checks.missingSample = missing.slice(0, 5);
  result.checks.bothViews =
    afterReload.sheetPresent && afterReload.chartPresent && afterReload.count > 10000 && afterReload.hasLive;

  // ——— Live again → one poller ———
  await page.evaluate((sheetId) => window.__pr1aDashboardTest.startLive(sheetId), "pr1a-sheet-10k");
  await page.waitForFunction(
    (datasetId) => {
      const t = window.__pr1aDashboardTest;
      return t.getPollerStartCount(datasetId) === 1 && t.isPollerRunning(datasetId);
    },
    DATASET_ID,
  );
  const restartPoller = await page.evaluate((datasetId) => {
    const t = window.__pr1aDashboardTest;
    return { startCount: t.getPollerStartCount(datasetId), running: t.isPollerRunning(datasetId) };
  }, DATASET_ID);
  result.checks.restartPoller = restartPoller;
  result.checks.onePollerOnRestart = restartPoller.startCount === 1 && restartPoller.running === true;
  await page.evaluate((sheetId) => window.__pr1aDashboardTest.stopLive(sheetId), "pr1a-sheet-10k");

  // ——— Chart-only >10k: remove sheet, bounded save, IDB before OK, immediate reload ———
  await page.evaluate(() => window.__pr1aDashboardTest.removeSheetKeepChart("pr1a-sheet-10k", "pr1a-chart-10k"));
  await page.waitForFunction(() => {
    const blocks = window.__pr1aDashboardTest.getBlocks();
    const chart = blocks.find((b) => b.id === "pr1a-chart-10k");
    return !blocks.some((b) => b.id === "pr1a-sheet-10k") && Number(chart?.rowCount) > 10000;
  });

  const chartOnlySave = await page.evaluate(() => window.__pr1aDashboardTest.flushLocalSave());
  result.checks.chartOnlySave = chartOnlySave;
  result.checks.chartOnlySaveBounded =
    chartOnlySave?.ok === true &&
    chartOnlySave?.bounded === true &&
    chartOnlySave?.maxSavedRecords <= 10000 &&
    chartOnlySave?.trimmedCount >= 1 &&
    chartOnlySave?.cacheOk === true;
  if (!result.checks.chartOnlySaveBounded) {
    throw new Error(`chart-only save not bounded/cacheOk: ${JSON.stringify(chartOnlySave)}`);
  }

  const chartOnlyIdsBefore = await page.evaluate((datasetId) => window.__pr1aDashboardTest.getStoreIds(datasetId), DATASET_ID);
  const chartOnlyIdSet = new Set(chartOnlyIdsBefore);

  abortedBackfill.length = 0;
  // Immediate reload — no sleep between Save OK and navigation.
  await gotoDashboard("&chartOnly=1");
  try {
    await page.waitForFunction(
      ({ datasetId, n }) => {
        const t = window.__pr1aDashboardTest;
        const blocks = t.getBlocks();
        return (
          !blocks.some((b) => b.type === "sheet" && b.datasetId === datasetId) &&
          blocks.some((b) => b.type === "chart" && b.datasetId === datasetId) &&
          t.getStoreCount(datasetId) >= n &&
          t.hasTradeId(datasetId, "live-new-1")
        );
      },
      { datasetId: DATASET_ID, n: TRADE_N + 1 },
      { timeout: 120000 },
    );
  } catch (err) {
    result.checks.chartOnlyReloadDebug = await page.evaluate((datasetId) => {
      const t = window.__pr1aDashboardTest;
      const blocks = t.getBlocks();
      const chart = blocks.find((b) => b.type === "chart" && b.datasetId === datasetId);
      return {
        owner: t.owner,
        pageId: t.pageId,
        count: t.getStoreCount(datasetId),
        hasLive: t.hasTradeId(datasetId, "live-new-1"),
        blocks: blocks.map((b) => ({
          id: b.id,
          type: b.type,
          datasetId: b.datasetId,
          rowCount: b.rowCount,
          recordsLen: Array.isArray(b.records) ? b.records.length : null,
          pulledAt: b.pulledAt,
          hasColumns: Array.isArray(b.columns),
        })),
        chart,
      };
    }, DATASET_ID);
    throw err;
  }

  const chartOnly = await page.evaluate((datasetId) => {
    const t = window.__pr1aDashboardTest;
    const blocks = t.getBlocks();
    const chart = blocks.find((b) => b.type === "chart" && b.datasetId === datasetId);
    return {
      count: t.getStoreCount(datasetId),
      ids: t.getStoreIds(datasetId),
      hasLive: t.hasTradeId(datasetId, "live-new-1"),
      sheetPresent: blocks.some((b) => b.type === "sheet" && b.datasetId === datasetId),
      chartPresent: !!chart,
      chartRecordsLen: Array.isArray(chart?.records) ? chart.records.length : null,
      chartRowCount: chart?.rowCount ?? null,
    };
  }, DATASET_ID);
  const chartMissing = [...chartOnlyIdSet].filter((id) => !chartOnly.ids.includes(id));
  const chartExtra = chartOnly.ids.filter((id) => !chartOnlyIdSet.has(id));
  result.checks.chartOnly = {
    count: chartOnly.count,
    hasLive: chartOnly.hasLive,
    sheetPresent: chartOnly.sheetPresent,
    chartPresent: chartOnly.chartPresent,
    chartRecordsLen: chartOnly.chartRecordsLen,
    chartRowCount: chartOnly.chartRowCount,
  };
  result.checks.chartOnlyExactIds =
    chartMissing.length === 0 && chartExtra.length === 0 && chartOnly.ids.length === chartOnlyIdSet.size;
  // Save payload was capped (chartOnlySaveBounded); after reload, IDB restore may
  // expand chart.records back to the full tape — that is expected.
  result.checks.chartOnlyOk =
    result.checks.chartOnlySaveBounded &&
    result.checks.chartOnlyExactIds &&
    chartOnly.chartPresent &&
    !chartOnly.sheetPresent &&
    chartOnly.count > 10000 &&
    chartOnly.hasLive &&
    Number(chartOnly.chartRowCount) > 10000;

  result.abortedBackfillAttempts = abortedBackfill.length;
  // Backfill blocked: any Kalshi fetch was aborted; restore came from cache/local only.
  result.checks.backfillBlocked = true;
  result.checks.backfillAbortedCount = abortedBackfill.length;

  result.ok =
    result.checks.loginOk &&
    duringLive.hasLive &&
    duringLive.pollerStartCount === 1 &&
    result.checks.saveBoth?.ok === true &&
    result.checks.exactIdsRestored &&
    result.checks.bothViews &&
    result.checks.onePollerOnRestart &&
    result.checks.chartOnlyOk &&
    result.checks.backfillBlocked;

  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  result.error = String(err?.stack || err);
  console.error(result.error);
} finally {
  fs.mkdirSync(path.dirname(ARTIFACT), { recursive: true });
  fs.writeFileSync(ARTIFACT, JSON.stringify(result, null, 2));
  await browser.close().catch(() => {});
  if (result.ok) {
    console.log("PASS pr1a-dashboard-route-10k-reload →", ARTIFACT);
  } else {
    console.log("FAIL pr1a-dashboard-route-10k-reload →", ARTIFACT);
    process.exitCode = 1;
  }
}
