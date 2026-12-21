/**
 * Multi-game /dashboard e2e (PR1A):
 * Disposable MongoMemoryServer + real Next.js workspace API (no mocked 200).
 * Place 3 Kalshi games (>10k each) → real Save → assert complete body < 4MB →
 * immediate reload → exact trade IDs → chart-only Save/reload exact IDs.
 *
 *   node ./scripts/pr1a-multi-game-mongo-reload.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execSync, spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";
const ARTIFACT = path.join(STORE, "internal", "pr1a-multi-game-mongo-reload.json");
const IDS_ARTIFACT = path.join(STORE, "internal", "pr1a-multi-game-mongo-reload-ids.json");
const PORT = Number(process.env.PR1A_E2E_PORT || 3010);
const BASE = process.env.E2E_BASE || `http://127.0.0.1:${PORT}`;
const TRADE_N = Number(process.env.PR1A_TRADE_N || 12050);
const SAVE_MAX = 4_000_000;
const GAMES = [
  { ticker: "KXGAMEA", datasetId: "ds:pr1a:multi:kalshi:trades:KXGAMEA", sheetId: "pr1a-sheet-KXGAMEA", chartId: "pr1a-chart-KXGAMEA" },
  { ticker: "KXGAMEB", datasetId: "ds:pr1a:multi:kalshi:trades:KXGAMEB", sheetId: "pr1a-sheet-KXGAMEB", chartId: "pr1a-chart-KXGAMEB" },
  { ticker: "KXGAMEC", datasetId: "ds:pr1a:multi:kalshi:trades:KXGAMEC", sheetId: "pr1a-sheet-KXGAMEC", chartId: "pr1a-chart-KXGAMEC" },
];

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

async function loadMongoMemoryServer() {
  try {
    return (await import("mongodb-memory-server")).MongoMemoryServer;
  } catch {
    console.log("Installing mongodb-memory-server…");
    execSync(
      "npm install --no-save --no-package-lock --legacy-peer-deps mongodb-memory-server@10.1.4",
      { cwd: ROOT, stdio: "inherit" },
    );
    return (await import("mongodb-memory-server")).MongoMemoryServer;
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

function seedRows(n, ticker) {
  const start = 1_700_000_000_000;
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push({
      trade_id: `${ticker}-seed-${i}`,
      created_time: start + i * 1000,
      count_fp: 1 + (i % 5),
      yes_price_dollars: 0.4 + (i % 10) * 0.01,
      no_price_dollars: 0.6 - (i % 10) * 0.01,
      ticker,
    });
  }
  return rows.reverse();
}

function idFingerprint(ids) {
  const sorted = [...ids].map(String).sort();
  return {
    count: sorted.length,
    sha256: createHash("sha256").update(sorted.join("\n")).digest("hex"),
    head: sorted.slice(0, 3),
    tail: sorted.slice(-3),
  };
}

function exactIdDiff(before, after) {
  const a = new Set(before);
  const b = new Set(after);
  const missing = [...a].filter((id) => !b.has(id));
  const extra = [...b].filter((id) => !a.has(id));
  return {
    exact: missing.length === 0 && extra.length === 0 && before.length === after.length,
    missingCount: missing.length,
    extraCount: extra.length,
    missingSample: missing.slice(0, 5),
    extraSample: extra.slice(0, 5),
  };
}

/** @type {import('child_process').ChildProcess | null} */
let nextProc = null;
/** @type {import('mongodb-memory-server').MongoMemoryServer | null} */
let mongo = null;

async function startDisposableStack() {
  const MongoMemoryServer = await loadMongoMemoryServer();
  mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri("pr1a-multi-game");
  console.log("Disposable Mongo ready");

  // Dedicated Next on PORT so we do not disturb any other local server.
  if (await waitHttpOk(BASE, 2000)) {
    throw new Error(`${BASE} already in use — set PR1A_E2E_PORT to a free port`);
  }

  const envLocal = path.join(ROOT, ".env.local");
  let tokenSecret = "pr1a-e2e-token-secret";
  try {
    const text = fs.readFileSync(envLocal, "utf8");
    const m = text.match(/^TOKEN_SECRET=(.+)$/m);
    if (m) tokenSecret = m[1].trim();
  } catch {
    /* optional */
  }

  console.log(`Starting next on ${BASE} with disposable Mongo…`);
  nextProc = spawn("npm", ["run", "dev", "--", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: "development",
      MONGODB_URI_DEV: uri,
      TOKEN_SECRET: tokenSecret,
      PORT: String(PORT),
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  nextProc.stdout.on("data", (d) => process.stdout.write(`[next:${PORT}] ${d}`));
  nextProc.stderr.on("data", (d) => process.stderr.write(`[next:${PORT}] ${d}`));
  const ok = await waitHttpOk(BASE, 180000);
  if (!ok) throw new Error(`Next failed to become ready at ${BASE}`);
  return { uri };
}

async function stopDisposableStack() {
  if (nextProc && !nextProc.killed) {
    try {
      // Kill the whole process group started by npm/next.
      process.kill(-nextProc.pid, "SIGTERM");
    } catch {
      try {
        nextProc.kill("SIGTERM");
      } catch {
        /* ignore */
      }
    }
    nextProc = null;
  }
  if (mongo) {
    try {
      await mongo.stop();
    } catch {
      /* ignore */
    }
    mongo = null;
  }
}

const chromium = await loadChromium();
const stack = await startDisposableStack();

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();
page.setDefaultTimeout(180000);

/** @type {{ method: string, url: string, status: number | null, bytes: number, at: string }[]} */
const workspaceSaves = [];
const pendingByUrl = new Map();
const abortedBackfill = [];

await page.route("**/*", async (route) => {
  const req = route.request();
  const url = req.url();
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
  // Real workspace API — do not mock.
  await route.continue();
});

page.on("request", (req) => {
  const url = req.url();
  const method = req.method();
  if (!/\/api\/workspace-dashboards(\/|$|\?)/.test(url)) return;
  if (method !== "POST" && method !== "PATCH" && method !== "PUT") return;
  const bodyText = req.postData() || "";
  const entry = {
    method,
    url,
    status: null,
    bytes: Buffer.byteLength(bodyText, "utf8"),
    at: new Date().toISOString(),
  };
  workspaceSaves.push(entry);
  pendingByUrl.set(`${method}:${url}:${workspaceSaves.length}`, entry);
});

page.on("response", (res) => {
  const req = res.request();
  const url = req.url();
  const method = req.method();
  if (!/\/api\/workspace-dashboards(\/|$|\?)/.test(url)) return;
  if (method !== "POST" && method !== "PATCH" && method !== "PUT") return;
  // Attach status to the most recent matching pending entry.
  for (let i = workspaceSaves.length - 1; i >= 0; i -= 1) {
    const e = workspaceSaves[i];
    if (e.method === method && e.url === url && e.status == null) {
      e.status = res.status();
      break;
    }
  }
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

async function clickRealSaveAndAwaitOk() {
  const before = workspaceSaves.length;
  await page.getByRole("button", { name: /Save dashboard|Saved/i }).click();
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const saves = workspaceSaves.slice(before).filter((s) => s.status != null && s.status >= 200 && s.status < 300);
    const savedLabel = await page.locator('button[aria-label="Saved"]').count();
    if (saves.length && savedLabel) {
      return { saves: workspaceSaves.slice(before), okSaves: saves };
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Save did not produce 2xx workspace write. saves=${JSON.stringify(workspaceSaves.slice(before))}`);
}

const result = {
  ok: false,
  tradeN: TRADE_N,
  games: GAMES.map((g) => g.ticker),
  mongo: { disposable: true, uriHost: "memory-server" },
  api: { mocked: false, base: BASE, port: PORT },
  checks: {},
  abortedBackfillAttempts: 0,
  error: null,
  at: new Date().toISOString(),
  artifact: ARTIFACT,
  idsArtifact: IDS_ARTIFACT,
  tipNote: "multi-game via real Next workspace API + disposable Mongo",
};

/** @type {Record<string, string[]>} */
const idSnapshots = {};

try {
  const login = await page.request.post(`${BASE}/api/login`, {
    data: {
      email: "rikesh@bitoverflow.org",
      name: "Rikesh",
      devBypass: true,
      signupSource: "pr1a-multi-game-mongo-reload",
    },
  });
  const loginJson = await login.json().catch(() => ({}));
  result.checks.loginStatus = login.status();
  result.checks.loginOk = login.ok();
  result.checks.loginUserId = loginJson?.user?._id || loginJson?.user?.id || null;
  result.checks.loginNotNoDb =
    String(loginJson?.user?._id || "") !== "dev-bypass-no-db" &&
    String(loginJson?.user?.id || "") !== "dev-bypass-no-db";
  if (!login.ok()) throw new Error(`login failed status=${login.status()}`);
  if (!result.checks.loginNotNoDb) {
    throw new Error("login fell back to no-db session — disposable Mongo not wired");
  }

  const gamesPayload = GAMES.map((g) => ({
    ...g,
    records: seedRows(TRADE_N, g.ticker),
  }));

  await gotoDashboard();

  await page.evaluate((games) => window.__pr1aDashboardTest.placeKalshiMultiGame(games), gamesPayload);
  for (const g of GAMES) {
    await page.waitForFunction(
      ({ datasetId, n }) => window.__pr1aDashboardTest.getStoreCount(datasetId) === n,
      { datasetId: g.datasetId, n: TRADE_N },
    );
  }

  // One live trade on game A.
  const liveTrade = {
    trade_id: "KXGAMEA-live-new-1",
    created_time: 1_700_000_000_000 + TRADE_N * 1000 + 500,
    count_fp: 9,
    yes_price_dollars: 0.62,
    no_price_dollars: 0.38,
    ticker: "KXGAMEA",
  };
  await page.evaluate(
    ({ sheetId, datasetId, row }) => {
      const t = window.__pr1aDashboardTest;
      t.startLive(sheetId);
      t.applyLiveTrade(datasetId, row);
    },
    { sheetId: GAMES[0].sheetId, datasetId: GAMES[0].datasetId, row: liveTrade },
  );
  await page.waitForFunction(
    (datasetId) => window.__pr1aDashboardTest.hasTradeId(datasetId, "KXGAMEA-live-new-1"),
    GAMES[0].datasetId,
  );
  await page.evaluate((sheetId) => window.__pr1aDashboardTest.stopLive(sheetId), GAMES[0].sheetId);

  workspaceSaves.length = 0;
  const saveOut = await clickRealSaveAndAwaitOk();
  const measured = [...saveOut.okSaves].sort((a, b) => b.bytes - a.bytes)[0];
  result.checks.realSave = {
    saveCount: saveOut.okSaves.length,
    methods: saveOut.okSaves.map((s) => s.method),
    statuses: saveOut.okSaves.map((s) => s.status),
    maxBytes: Math.max(0, ...saveOut.okSaves.map((s) => s.bytes)),
    measuredMethod: measured?.method ?? null,
    measuredBytes: measured?.bytes ?? null,
    measuredStatus: measured?.status ?? null,
  };
  result.checks.save2xx = saveOut.okSaves.every((s) => s.status >= 200 && s.status < 300);
  result.checks.savePayloadUnder4mb =
    typeof result.checks.realSave.measuredBytes === "number" &&
    result.checks.realSave.measuredBytes > 0 &&
    result.checks.realSave.measuredBytes < SAVE_MAX;
  result.checks.allSavesUnder4mb = saveOut.okSaves.every((s) => s.bytes < SAVE_MAX);

  await page.waitForSelector('button[aria-label="Saved"]', { timeout: 30000 }).catch(() => {});

  const preReload = await page.evaluate((games) => {
    const t = window.__pr1aDashboardTest;
    const out = {};
    for (const g of games) {
      out[g.ticker] = t.getStoreIds(g.datasetId);
    }
    return out;
  }, GAMES);
  for (const g of GAMES) {
    idSnapshots[`preReload:${g.ticker}`] = preReload[g.ticker];
  }
  result.checks.preReload = Object.fromEntries(
    GAMES.map((g) => [g.ticker, idFingerprint(preReload[g.ticker])]),
  );
  result.checks.preReloadHasLive = preReload.KXGAMEA.includes("KXGAMEA-live-new-1");

  // Immediate reload — no sleep; Kalshi backfill aborted.
  abortedBackfill.length = 0;
  await gotoDashboard("&reload=1");
  try {
    for (const g of GAMES) {
      const need = g.ticker === "KXGAMEA" ? TRADE_N + 1 : TRADE_N;
      await page.waitForFunction(
        ({ datasetId, n, liveId }) => {
          const t = window.__pr1aDashboardTest;
          if (t.getStoreCount(datasetId) < n) return false;
          if (liveId && !t.hasTradeId(datasetId, liveId)) return false;
          return true;
        },
        {
          datasetId: g.datasetId,
          n: need,
          liveId: g.ticker === "KXGAMEA" ? "KXGAMEA-live-new-1" : null,
        },
        { timeout: 240000 },
      );
    }
  } catch (err) {
    result.checks.reloadDiag = await page.evaluate((games) => {
      const t = window.__pr1aDashboardTest;
      const blocks = t.getBlocks();
      return {
        owner: t.owner,
        pageId: t.pageId,
        blockSummary: blocks.map((b) => ({
          id: b.id,
          type: b.type,
          datasetId: b.datasetId,
          records: Array.isArray(b.records) ? b.records.length : null,
          rowCount: b.rowCount ?? null,
          pulledAt: b.pulledAt ?? null,
        })),
        counts: Object.fromEntries(games.map((g) => [g.ticker, t.getStoreCount(g.datasetId)])),
        hasLive: t.hasTradeId(games[0].datasetId, "KXGAMEA-live-new-1"),
      };
    }, GAMES);
    throw err;
  }

  const afterReload = await page.evaluate((games) => {
    const t = window.__pr1aDashboardTest;
    const blocks = t.getBlocks();
    const out = {};
    for (const g of games) {
      out[g.ticker] = {
        ids: t.getStoreIds(g.datasetId),
        count: t.getStoreCount(g.datasetId),
        sheetPresent: blocks.some((b) => b.id === g.sheetId),
        chartPresent: blocks.some((b) => b.id === g.chartId),
      };
    }
    return out;
  }, GAMES);

  const reloadDiffs = {};
  let exactAll = true;
  for (const g of GAMES) {
    idSnapshots[`afterReload:${g.ticker}`] = afterReload[g.ticker].ids;
    const diff = exactIdDiff(preReload[g.ticker], afterReload[g.ticker].ids);
    reloadDiffs[g.ticker] = {
      ...diff,
      fingerprint: idFingerprint(afterReload[g.ticker].ids),
      sheetPresent: afterReload[g.ticker].sheetPresent,
      chartPresent: afterReload[g.ticker].chartPresent,
      count: afterReload[g.ticker].count,
    };
    if (!diff.exact || !afterReload[g.ticker].sheetPresent || !afterReload[g.ticker].chartPresent) {
      exactAll = false;
    }
  }
  result.checks.afterReload = reloadDiffs;
  result.checks.exactIdsRestored = exactAll;
  result.checks.viewsMultiGame =
    exactAll && afterReload.KXGAMEA.count > 10000 && afterReload.KXGAMEA.ids.includes("KXGAMEA-live-new-1");

  // Chart-only: remove every sheet, keep charts, real Save, immediate reload.
  for (const g of GAMES) {
    await page.evaluate(
      ({ sheetId, chartId }) => window.__pr1aDashboardTest.removeSheetKeepChart(sheetId, chartId),
      { sheetId: g.sheetId, chartId: g.chartId },
    );
  }
  await page.waitForFunction((games) => {
    const blocks = window.__pr1aDashboardTest.getBlocks();
    return games.every(
      (g) => !blocks.some((b) => b.id === g.sheetId) && blocks.some((b) => b.id === g.chartId),
    );
  }, GAMES);

  workspaceSaves.length = 0;
  const chartSave = await clickRealSaveAndAwaitOk();
  const chartMeasured = [...chartSave.okSaves].sort((a, b) => b.bytes - a.bytes)[0];
  result.checks.chartOnlySave = {
    saveCount: chartSave.okSaves.length,
    maxBytes: Math.max(0, ...chartSave.okSaves.map((s) => s.bytes)),
    measuredBytes: chartMeasured?.bytes ?? null,
    measuredStatus: chartMeasured?.status ?? null,
    under4mb: chartSave.okSaves.every((s) => s.bytes < SAVE_MAX),
  };

  const chartOnlyBefore = await page.evaluate((games) => {
    const t = window.__pr1aDashboardTest;
    const out = {};
    for (const g of games) out[g.ticker] = t.getStoreIds(g.datasetId);
    return out;
  }, GAMES);
  for (const g of GAMES) {
    idSnapshots[`chartOnlyBefore:${g.ticker}`] = chartOnlyBefore[g.ticker];
  }

  abortedBackfill.length = 0;
  await gotoDashboard("&chartOnly=1");
  for (const g of GAMES) {
    const need = g.ticker === "KXGAMEA" ? TRADE_N + 1 : TRADE_N;
    await page.waitForFunction(
      ({ datasetId, n, sheetId, chartId, liveId }) => {
        const t = window.__pr1aDashboardTest;
        const blocks = t.getBlocks();
        if (blocks.some((b) => b.id === sheetId)) return false;
        if (!blocks.some((b) => b.id === chartId)) return false;
        if (t.getStoreCount(datasetId) < n) return false;
        if (liveId && !t.hasTradeId(datasetId, liveId)) return false;
        return true;
      },
      {
        datasetId: g.datasetId,
        n: need,
        sheetId: g.sheetId,
        chartId: g.chartId,
        liveId: g.ticker === "KXGAMEA" ? "KXGAMEA-live-new-1" : null,
      },
    );
  }

  const chartOnlyAfter = await page.evaluate((games) => {
    const t = window.__pr1aDashboardTest;
    const blocks = t.getBlocks();
    const out = {};
    for (const g of games) {
      out[g.ticker] = {
        ids: t.getStoreIds(g.datasetId),
        count: t.getStoreCount(g.datasetId),
        sheetPresent: blocks.some((b) => b.id === g.sheetId),
        chartPresent: blocks.some((b) => b.id === g.chartId),
      };
    }
    return out;
  }, GAMES);

  const chartDiffs = {};
  let chartExactAll = true;
  for (const g of GAMES) {
    idSnapshots[`chartOnlyAfter:${g.ticker}`] = chartOnlyAfter[g.ticker].ids;
    const diff = exactIdDiff(chartOnlyBefore[g.ticker], chartOnlyAfter[g.ticker].ids);
    chartDiffs[g.ticker] = {
      ...diff,
      fingerprint: idFingerprint(chartOnlyAfter[g.ticker].ids),
      sheetPresent: chartOnlyAfter[g.ticker].sheetPresent,
      chartPresent: chartOnlyAfter[g.ticker].chartPresent,
      count: chartOnlyAfter[g.ticker].count,
    };
    if (
      !diff.exact ||
      chartOnlyAfter[g.ticker].sheetPresent ||
      !chartOnlyAfter[g.ticker].chartPresent
    ) {
      chartExactAll = false;
    }
  }
  result.checks.chartOnly = chartDiffs;
  result.checks.chartOnlyExactIds = chartExactAll;
  result.checks.chartOnlyOk =
    chartExactAll &&
    result.checks.chartOnlySave.under4mb &&
    chartOnlyAfter.KXGAMEA.count > 10000 &&
    chartOnlyAfter.KXGAMEA.ids.includes("KXGAMEA-live-new-1");

  result.abortedBackfillAttempts = abortedBackfill.length;
  result.checks.backfillBlocked = true;
  result.checks.mongoUriConfigured = Boolean(stack.uri);

  result.ok =
    result.checks.loginOk &&
    result.checks.loginNotNoDb &&
    result.checks.save2xx &&
    result.checks.savePayloadUnder4mb &&
    result.checks.allSavesUnder4mb &&
    result.checks.exactIdsRestored &&
    result.checks.viewsMultiGame &&
    result.checks.chartOnlyOk &&
    result.checks.backfillBlocked;

  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  result.error = String(err?.stack || err);
  console.error(result.error);
} finally {
  fs.mkdirSync(path.dirname(ARTIFACT), { recursive: true });
  fs.writeFileSync(ARTIFACT, JSON.stringify(result, null, 2));
  fs.writeFileSync(
    IDS_ARTIFACT,
    JSON.stringify(
      {
        at: new Date().toISOString(),
        games: GAMES.map((g) => g.ticker),
        tradeN: TRADE_N,
        snapshots: idSnapshots,
      },
      null,
      2,
    ),
  );
  try {
    await browser.close();
  } catch (closeErr) {
    console.warn("browser.close:", String(closeErr?.message || closeErr));
  }
  await stopDisposableStack();
  if (result.ok) {
    console.log("PASS pr1a-multi-game-mongo-reload →", ARTIFACT);
  } else {
    console.log("FAIL pr1a-multi-game-mongo-reload →", ARTIFACT);
    process.exitCode = 1;
  }
}
