/**
 * PR1A: cache snapshot must stay readable while a newer write is in flight.
 *
 * Save A (>10k) → success → capture exact trade IDs.
 * Grow tape → Save B forced to fail after first IDB chunk (before live switch).
 * Immediate reload (Kalshi backfill aborted) → assert Save A's exact IDs.
 *
 *   node ./scripts/pr1a-idb-snapshot-preserve.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { execSync, spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";
const ARTIFACT = path.join(STORE, "internal", "pr1a-idb-snapshot-preserve.json");
const IDS_ARTIFACT = path.join(STORE, "internal", "pr1a-idb-snapshot-preserve-ids.json");
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3000";
const TRADE_N = Number(process.env.PR1A_TRADE_N || 12050);
const EXTRA_B = Number(process.env.PR1A_EXTRA_B || 500);
const DATASET_ID = "ds:pr1a:idb-snap:kalshi:trades:KXIDBSNAP";
const MOCK_DOC_ID = "pr1a-idb-snap-doc";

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

function seedRows(n, ticker = "KXIDBSNAP") {
  const start = 1_700_000_000_000;
  const rows = [];
  for (let i = 0; i < n; i += 1) {
    rows.push({
      trade_id: `snap-a-${i}`,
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

async function ensureNext() {
  if (await waitHttpOk(BASE, 5000)) {
    console.log("Next already up at", BASE);
    return null;
  }
  console.log("Starting next dev…");
  const nextProc = spawn("npm", ["run", "dev", "--", "-H", "127.0.0.1", "-p", 3000], {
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

/** @type {{ method: string, url: string, status: number, bytes: number }[]} */
const workspaceSaves = [];
let mockDoc = null;
const abortedBackfill = [];

await page.route("**/*", async (route) => {
  const req = route.request();
  const url = req.url();
  const method = req.method();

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

  if (/\/api\/workspace-dashboards(\/|$|\?)/.test(url)) {
    const u = new URL(url);
    const bodyText = req.postData() || "";
    const bytes = Buffer.byteLength(bodyText, "utf8");

    if (method === "GET" && u.pathname.endsWith("/current")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: mockDoc }),
      });
      return;
    }
    if (method === "POST" && u.pathname.endsWith("/current")) {
      let draft = {};
      try {
        draft = JSON.parse(bodyText || "{}");
      } catch {
        draft = {};
      }
      mockDoc = {
        _id: MOCK_DOC_ID,
        name: draft.name || "Untitled",
        active_tab_id: draft.active_tab_id || "welcome",
        welcome_removed: !!draft.welcome_removed,
        tabs: Array.isArray(draft.tabs) ? draft.tabs : [{ id: "welcome", name: "Welcome" }],
        blocks: draft.blocks || {},
        tables: draft.tables || [],
        charts: [],
        pending_tabs: [],
      };
      workspaceSaves.push({ method: "POST", url, status: 200, bytes });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: mockDoc }),
      });
      return;
    }
    if (method === "PATCH" && u.pathname.includes(`/workspace-dashboards/${MOCK_DOC_ID}`)) {
      let patch = {};
      try {
        patch = JSON.parse(bodyText || "{}");
      } catch {
        patch = {};
      }
      if (!mockDoc) {
        mockDoc = {
          _id: MOCK_DOC_ID,
          name: "Untitled",
          active_tab_id: "welcome",
          tabs: [{ id: "welcome", name: "Welcome" }],
          blocks: {},
          tables: [],
          charts: [],
          pending_tabs: [],
        };
      }
      if (patch.meta) {
        if (patch.meta.name != null) mockDoc.name = patch.meta.name;
        if (patch.meta.active_tab_id != null) mockDoc.active_tab_id = patch.meta.active_tab_id;
        if (patch.meta.tabs) mockDoc.tabs = patch.meta.tabs;
        if (patch.meta.welcome_removed != null) mockDoc.welcome_removed = patch.meta.welcome_removed;
      }
      if (patch.blocks && typeof patch.blocks === "object") {
        mockDoc.blocks = { ...(mockDoc.blocks || {}), ...patch.blocks };
      }
      for (const id of patch.remove_tabs || []) {
        delete mockDoc.blocks?.[id];
      }
      workspaceSaves.push({ method: "PATCH", url, status: 200, bytes });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: mockDoc }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: mockDoc }),
    });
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

async function clickSaveAwaitSaved() {
  const before = workspaceSaves.length;
  await page.getByRole("button", { name: /Save dashboard|Saved/i }).click();
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const saves = workspaceSaves.slice(before).filter((s) => s.status >= 200 && s.status < 300);
    const savedLabel = await page.locator('button[aria-label="Saved"]').count();
    if (saves.length && savedLabel) return { saves: workspaceSaves.slice(before), ok: true };
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Save A did not reach Saved. saves=${JSON.stringify(workspaceSaves.slice(before))}`);
}

async function clickSaveExpectNotFullSuccess() {
  const before = workspaceSaves.length;
  await page.getByRole("button", { name: /Save dashboard|Saved/i }).click();
  await page.waitForFunction(() => {
    const btn = document.querySelector('button[aria-label="Saved"], button[aria-label="Save dashboard"]');
    if (!btn) return false;
    return !btn.disabled && btn.getAttribute("aria-label") === "Save dashboard";
  }, null, { timeout: 120000 });
  return {
    buttonLabel: await page.locator('button[aria-label="Save dashboard"], button[aria-label="Saved"]').first().getAttribute("aria-label"),
    savesAfter: workspaceSaves.slice(before),
  };
}

const result = {
  ok: false,
  tradeN: TRADE_N,
  extraB: EXTRA_B,
  checks: {},
  abortedBackfillAttempts: 0,
  error: null,
  at: new Date().toISOString(),
  artifact: ARTIFACT,
  idsArtifact: IDS_ARTIFACT,
  tipNote: "IDB snapshot: keep old readable until new complete+verified",
};

/** @type {{ saveA: string[], afterReload: string[] }} */
const idSnapshots = { saveA: [], afterReload: [] };

try {
  const login = await page.request.post(`${BASE}/api/login`, {
    data: {
      email: "rikesh@bitoverflow.org",
      name: "Rikesh",
      devBypass: true,
      signupSource: "pr1a-idb-snapshot-preserve",
    },
  });
  result.checks.loginOk = login.ok();
  if (!login.ok()) throw new Error(`login failed status=${login.status()}`);

  const rowsA = seedRows(TRADE_N);
  await gotoDashboard();

  await page.evaluate(
    ({ datasetId, records }) =>
      window.__pr1aDashboardTest.placeKalshiSheetChart(datasetId, records, {
        ticker: "KXIDBSNAP",
        sheetId: "pr1a-sheet-idb-snap",
        chartId: "pr1a-chart-idb-snap",
      }),
    { datasetId: DATASET_ID, records: rowsA },
  );
  await page.waitForFunction(
    ({ datasetId, n }) => window.__pr1aDashboardTest.getStoreCount(datasetId) === n,
    { datasetId: DATASET_ID, n: TRADE_N },
  );

  // ——— Save A ———
  workspaceSaves.length = 0;
  const saveA = await clickSaveAwaitSaved();
  result.checks.saveA = {
    saveCount: saveA.saves.length,
    methods: saveA.saves.map((s) => s.method),
    maxBytes: Math.max(0, ...saveA.saves.map((s) => s.bytes)),
  };
  result.checks.saveAOk = saveA.ok;

  const idsA = await page.evaluate((datasetId) => window.__pr1aDashboardTest.getStoreIds(datasetId), DATASET_ID);
  idSnapshots.saveA = idsA;
  result.checks.saveAIds = idFingerprint(idsA);
  result.checks.saveACount = idsA.length;
  if (idsA.length < TRADE_N) throw new Error(`Save A expected >= ${TRADE_N} ids, got ${idsA.length}`);

  // Grow tape so Save B must rewrite the cache (2+ chunks for >10k).
  // Arm mid-chunk fail *before* re-place so any idle remember write also cannot flip the live snapshot.
  await page.evaluate(() => {
    window.__pr1aDashboardTest.setForceIdbFailAfterChunk(0);
  });

  const rowsB = rowsA.slice();
  const start = 1_700_000_000_000 + TRADE_N * 1000;
  for (let i = 0; i < EXTRA_B; i += 1) {
    rowsB.push({
      trade_id: `snap-b-${i}`,
      created_time: start + i * 1000,
      count_fp: 2,
      yes_price_dollars: 0.55,
      no_price_dollars: 0.45,
      ticker: "KXIDBSNAP",
    });
  }
  await page.evaluate(
    ({ datasetId, records }) =>
      window.__pr1aDashboardTest.placeKalshiSheetChart(datasetId, records, {
        ticker: "KXIDBSNAP",
        sheetId: "pr1a-sheet-idb-snap",
        chartId: "pr1a-chart-idb-snap",
      }),
    { datasetId: DATASET_ID, records: rowsB },
  );
  await page.waitForFunction(
    ({ datasetId, n }) => window.__pr1aDashboardTest.getStoreCount(datasetId) >= n,
    { datasetId: DATASET_ID, n: TRADE_N + EXTRA_B },
  );
  result.checks.preSaveBCount = await page.evaluate(
    (datasetId) => window.__pr1aDashboardTest.getStoreCount(datasetId),
    DATASET_ID,
  );

  workspaceSaves.length = 0;
  const saveB = await clickSaveExpectNotFullSuccess();
  result.checks.saveB = {
    buttonLabel: saveB.buttonLabel,
    patchCount: saveB.savesAfter.filter((s) => s.method === "PATCH").length,
    postCount: saveB.savesAfter.filter((s) => s.method === "POST").length,
  };
  result.checks.saveBNotFullSuccess = saveB.buttonLabel === "Save dashboard";
  // Cache fails before PATCH — server should still be Save A.
  result.checks.saveBDidNotPatch = saveB.savesAfter.filter((s) => s.method === "PATCH").length === 0;

  await page.evaluate(() => {
    window.__pr1aDashboardTest.setForceIdbFailAfterChunk(null);
    window.__pr1aDashboardTest.setForceIdbFail(false);
  });

  // ——— Immediate reload; backfill blocked ———
  abortedBackfill.length = 0;
  await gotoDashboard("&reload=1");
  await page.waitForFunction(
    ({ datasetId, n }) => window.__pr1aDashboardTest.getStoreCount(datasetId) >= n,
    { datasetId: DATASET_ID, n: TRADE_N },
    { timeout: 240000 },
  );

  const idsAfter = await page.evaluate((datasetId) => window.__pr1aDashboardTest.getStoreIds(datasetId), DATASET_ID);
  idSnapshots.afterReload = idsAfter;
  result.checks.afterReloadIds = idFingerprint(idsAfter);

  const beforeSet = new Set(idsA);
  const missing = idsA.filter((id) => !idsAfter.includes(id));
  const extra = idsAfter.filter((id) => !beforeSet.has(id));
  result.checks.exactIdsMatchSaveA =
    missing.length === 0 && extra.length === 0 && idsAfter.length === idsA.length;
  result.checks.idDiff = {
    missingCount: missing.length,
    extraCount: extra.length,
    missingSample: missing.slice(0, 5),
    extraSample: extra.slice(0, 5),
  };
  result.checks.sha256Match =
    result.checks.saveAIds.sha256 === result.checks.afterReloadIds.sha256;
  result.checks.noBTrades = !idsAfter.some((id) => String(id).startsWith("snap-b-"));
  result.abortedBackfillAttempts = abortedBackfill.length;
  result.checks.backfillBlocked = true;

  result.ok =
    result.checks.loginOk &&
    result.checks.saveAOk &&
    result.checks.saveBNotFullSuccess &&
    result.checks.saveBDidNotPatch &&
    result.checks.exactIdsMatchSaveA &&
    result.checks.sha256Match &&
    result.checks.noBTrades &&
    result.checks.backfillBlocked;

  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  result.error = String(err?.stack || err);
  console.error(result.error);
  try {
    result.checks.reloadDiag = await page.evaluate((datasetId) => {
      const t = window.__pr1aDashboardTest;
      if (!t) return { harness: false };
      return {
        harness: true,
        owner: t.owner,
        pageId: t.pageId,
        count: t.getStoreCount(datasetId),
        blocks: t.getBlocks().map((b) => ({
          id: b.id,
          type: b.type,
          records: Array.isArray(b.records) ? b.records.length : null,
          rowCount: b.rowCount ?? null,
          pulledAt: b.pulledAt ?? null,
        })),
      };
    }, DATASET_ID);
  } catch {
    /* ignore */
  }
} finally {
  fs.mkdirSync(path.dirname(ARTIFACT), { recursive: true });
  fs.writeFileSync(ARTIFACT, JSON.stringify(result, null, 2));
  fs.writeFileSync(
    IDS_ARTIFACT,
    JSON.stringify({ at: new Date().toISOString(), tradeN: TRADE_N, snapshots: idSnapshots }, null, 2),
  );
  try {
    await browser.close();
  } catch (closeErr) {
    console.warn("browser.close:", String(closeErr?.message || closeErr));
  }
  if (result.ok) {
    console.log("PASS pr1a-idb-snapshot-preserve →", ARTIFACT);
  } else {
    console.log("FAIL pr1a-idb-snapshot-preserve →", ARTIFACT);
    process.exitCode = 1;
  }
}
