#!/usr/bin/env node
/**
 * Signed-in browser acceptance for Jarvis canvas sync (isolated dev Mongo only).
 * Not a simulated client host — real Chrome, real Jarvis UI, real planner.
 *
 *   node --import ./scripts/register-alias.mjs scripts/jarvis-canvas-sync-browser-acceptance.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync, spawn } from "node:child_process";
import dotenv from "dotenv";
import mongoose from "mongoose";
import dbConnect from "../src/lib/dbConnect.js";
import McpCreditAccount from "../src/models/McpCreditAccount.js";
import User from "../src/models/Users.js";
import { mongoDatabaseTarget } from "../src/lib/resolveMongoUri.js";
import { JARVIS_ACCEPT_DEV_EMAIL, JARVIS_ACCEPT_DEV_NAME } from "../src/lib/devLoginBypass.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
dotenv.config({ path: path.join(ROOT, ".env.local"), quiet: true });
dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });

const STORE = process.env.JARVIS_PULSE_STORE || "/cursor/stores/bc-9816adc6-f60a-4cde-812c-00535c29cfd9";
const MEDIA = path.join(STORE, "media", "jarvis-pulse", "canvas-sync");
const REPORT = path.join(STORE, "internal", "jarvis-canvas-sync-browser-report.json");
const PORT = Number(process.env.JARVIS_ACCEPT_PORT || 3012);
const BASE = `http://127.0.0.1:${PORT}`;
const TURN_TIMEOUT_MS = Number(process.env.JARVIS_ACCEPT_TURN_MS || 900000);
const JARVIS_TURN_TIMEOUT = Number.isFinite(TURN_TIMEOUT_MS) && TURN_TIMEOUT_MS > 0 ? TURN_TIMEOUT_MS : 900000;

if (mongoDatabaseTarget() !== "dev") {
  console.error("Refusing: production Mongo target");
  process.exit(1);
}

function chromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function loadChromium() {
  const mod = await import("playwright-core");
  return mod.chromium;
}

async function loadMongoMemoryServer() {
  return (await import("mongodb-memory-server")).MongoMemoryServer;
}

async function waitHttpOk(url, ms = 180000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0 && res.status < 500) return true;
    } catch {
      /* */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

let nextProc = null;
let mongo = null;

async function resolveMongoUri() {
  const envUri = process.env.MONGODB_URI_DEV;
  if (envUri && mongoDatabaseTarget() === "dev") {
    try {
      await mongoose.connect(envUri, { serverSelectionTimeoutMS: 4000 });
      await mongoose.connection.db.admin().command({ ping: 1 });
      await mongoose.disconnect();
      return { uri: envUri, disposable: false };
    } catch {
      await mongoose.disconnect().catch(() => {});
    }
  }
  const MongoMemoryServer = await loadMongoMemoryServer();
  mongo = await MongoMemoryServer.create();
  return { uri: mongo.getUri("jarvis-canvas-accept"), disposable: true };
}

async function startStack() {
  if (await waitHttpOk(BASE, 2000)) throw new Error(`${BASE} in use`);
  const resolved = await resolveMongoUri();
  const uri = resolved.uri;
  const tokenSecret =
    process.env.TOKEN_SECRET ||
    "jarvis-canvas-accept-token-secret-jarvis-canvas-accept-token-secret";
  nextProc = spawn("npm", ["run", "dev", "--", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: "development",
      MONGODB_URI_DEV: uri,
      TOKEN_SECRET: tokenSecret,
      PORT: String(PORT),
      JARVIS_FULL_PLATFORM_ENABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const ok = await waitHttpOk(BASE, 240000);
  if (!ok) throw new Error("Dev server did not start");
  return { uri, disposable: resolved.disposable };
}

async function stopStack() {
  if (nextProc && !nextProc.killed) {
    try {
      process.kill(-nextProc.pid, "SIGTERM");
    } catch {
      try {
        nextProc.kill("SIGTERM");
      } catch {
        /* */
      }
    }
    nextProc = null;
  }
  if (mongo) {
    try {
      await mongo.stop();
    } catch {
      /* */
    }
    mongo = null;
  }
}

async function prepareAcceptUser(userId) {
  await dbConnect();
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        lifetimeMember: true,
        subscriptionTier: "lite",
        subscriptionStatus: "active",
        email: JARVIS_ACCEPT_DEV_EMAIL,
        name: JARVIS_ACCEPT_DEV_NAME,
      },
    },
  );
  try {
    const JarvisConversation = (await import("../src/models/JarvisConversation.js")).default;
    await JarvisConversation.deleteMany({ user_id: String(userId) });
  } catch {
    /* */
  }
  try {
    const ChartDashboard = (await import("../src/models/ChartDashboards.js")).default;
    await ChartDashboard.deleteMany({ user_id: String(userId) });
  } catch {
    /* */
  }
}

async function seedCredits(userId) {
  await dbConnect();
  const user_id = String(userId);
  await McpCreditAccount.findOneAndUpdate(
    { user_id },
    {
      $set: { balance: 5000, unlimited: true, jarvis_reserved: 0 },
      $setOnInsert: {
        user_id,
        lifetime_granted: 5000,
        lifetime_spent: 0,
      },
    },
    { upsert: true, new: true },
  );
}

async function screenshot(page, name) {
  fs.mkdirSync(MEDIA, { recursive: true });
  const file = path.join(MEDIA, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function switchToMainTab(page) {
  const main = page.getByRole("button", { name: /Untitled 1|welcome/i }).first();
  if (await main.count()) await main.click().catch(() => {});
  await page.waitForTimeout(500);
}

async function canvasInventory(page) {
  return page.evaluate(() => {
    const blocks = [
      ...document.querySelectorAll("[data-block-id]"),
    ].filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
    const sheets = blocks.filter((el) => el.getAttribute("data-block-type") === "sheet" || el.querySelector("[data-sheet-grid], [data-visual-table]"));
    const charts = blocks.filter((el) => el.getAttribute("data-block-type") === "chart");
    return {
      blockCount: blocks.length,
      sheetCount: sheets.length,
      chartCount: charts.length,
      sheetTitles: sheets
        .map((el) => String(el.getAttribute("data-block-title") || el.textContent || "").trim().slice(0, 120))
        .filter(Boolean),
      blockIds: blocks.map((el) => el.getAttribute("data-block-id")),
      sheets: sheets.map((el) => ({
        id: el.getAttribute("data-block-id"),
        title: el.getAttribute("data-block-title") || "",
        datasetId: el.getAttribute("data-dataset-id") || "",
        rowCount: Number(el.getAttribute("data-row-count") || 0),
        text: String(el.textContent || "").slice(0, 200),
      })),
      charts: charts.map((el) => ({
        id: el.getAttribute("data-block-id"),
        datasetId: el.getAttribute("data-dataset-id") || "",
        title: el.getAttribute("data-block-title") || "",
      })),
    };
  });
}

async function threadSnapshot(page) {
  return page.evaluate(() => {
    const thread = document.querySelector("[data-jarvis-thread]");
    if (!thread) return { messages: [], working: false };
    const messages = [...thread.querySelectorAll("[data-jarvis-thread] > div, [data-jarvis-thread] .rounded-lg")]
      .map((el) => String(el.textContent || "").trim())
      .filter((t) => t.length > 3);
    const working = /Working/i.test(thread.textContent || "");
    const receipts = [...thread.querySelectorAll("[data-jarvis-receipt]")].map((el) => ({
      status: el.getAttribute("data-jarvis-receipt"),
      text: String(el.textContent || "").slice(0, 500),
    }));
    return { messages: messages.slice(-8), working, receipts: receipts.slice(-6) };
  });
}

async function stopJarvisIfBusy(page) {
  const stop = page.locator('[data-jarvis-composer] button[aria-label*="Stop"]');
  if (await stop.count()) {
  const busy = await page.evaluate(() =>
      [...document.querySelectorAll('[role="status"]')].some((el) => /Working/i.test(el.textContent || "")),
    );
    if (busy) await stop.first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
}

async function waitForCanvasSheets(page, { minSheets = 2, timeoutMs = 900000 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const sheetGrids = await page.locator("[data-sheet-grid], [data-visual-table]").count();
    if (sheetGrids >= minSheets) {
      await page.waitForTimeout(2000);
      return sheetGrids;
    }
    await page.waitForTimeout(800);
  }
  return page.locator("[data-sheet-grid], [data-visual-table]").count();
}

async function waitJarvisIdle(page, timeoutMs = JARVIS_TURN_TIMEOUT) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const busy = await page.evaluate(() => {
      const panel = document.querySelector("[data-jarvis-panel]");
      if (!panel) return true;
      return [...panel.querySelectorAll('[role="status"]')].some((el) => {
        const label = String(el.textContent || "");
        return /Working/i.test(label) && el.querySelector('[role="timer"]');
      });
    });
    if (!busy) {
      await page.waitForTimeout(800);
      const stillBusy = await page.evaluate(() => {
        const panel = document.querySelector("[data-jarvis-panel]");
        if (!panel) return false;
        return [...panel.querySelectorAll('[role="status"]')].some((el) => {
          const label = String(el.textContent || "");
          return /Working/i.test(label) && el.querySelector('[role="timer"]');
        });
      });
      if (!stillBusy) return;
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`Jarvis turn exceeded ${timeoutMs}ms`);
}

async function waitDashboardReady(page) {
  await page
    .getByRole("button", { name: /Add data sheet/i })
    .first()
    .waitFor({ state: "visible", timeout: 240000 });
}

async function openJarvis(page) {
  const floating = page.locator(".fixed.bottom-4.right-4 [data-jarvis-entry='true']");
  const composer = page.locator("#jarvis-composer");
  if (await composer.isVisible().catch(() => false)) return true;

  if (await floating.count()) {
    await floating.click({ timeout: 60000 });
  } else {
    await page.locator('[data-jarvis-entry="true"]').last().click({ timeout: 60000 });
  }
  if (await composer.isVisible({ timeout: 5000 }).catch(() => false)) return true;

  await page.keyboard.press("Shift+J");
  await composer.waitFor({ state: "visible", timeout: 120000 });
  return true;
}

async function sendJarvis(page, text) {
  await openJarvis(page);
  await waitJarvisIdle(page, 180000);
  const composer = page.locator("#jarvis-composer");
  await composer.waitFor({ state: "visible", timeout: 120000 });
  await composer.click();
  await composer.fill("");
  await composer.fill(text);
  await composer.press("Enter");
  await waitJarvisIdle(page);
}

async function maybeApprove(page) {
  const approve = page.locator('[data-jarvis-approval="pending"] button:has-text("Approve")');
  if (await approve.count()) {
    await approve.first().click();
    await waitJarvisIdle(page);
    return true;
  }
  return false;
}

const report = {
  at: new Date().toISOString(),
  base: BASE,
  mongoTarget: mongoDatabaseTarget(),
  commits: { branch: "cursor/project-combined", head: "" },
  steps: [],
  screenshots: [],
  pass: false,
  gaps: [],
};

let browser;
let page;

try {
  fs.mkdirSync(MEDIA, { recursive: true });
  try {
    report.commits.head = execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
  } catch {
    /* */
  }
  const stack = await startStack();
  report.mongoUriHost = stack.disposable ? "memory-server" : "MONGODB_URI_DEV";
  report.disposableMongo = stack.disposable;

  const chromium = await loadChromium();
  const executablePath = chromeExecutable();
  if (!executablePath) throw new Error("Chrome/Chromium executable not found");
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({ viewport: { width: 1680, height: 1050 } });
  page = await context.newPage();
  page.setDefaultNavigationTimeout(120000);
  page.setDefaultTimeout(JARVIS_TURN_TIMEOUT);

  const login = await page.request.post(`${BASE}/api/login`, {
    data: {
      email: JARVIS_ACCEPT_DEV_EMAIL,
      name: JARVIS_ACCEPT_DEV_NAME,
      devBypass: true,
      signupSource: "jarvis-canvas-sync-browser-acceptance",
    },
  });
  const loginJson = await login.json().catch(() => ({}));
  const userId = loginJson?.user?._id || loginJson?.user?.id;
  report.steps.push({
    step: "login",
    ok: login.ok(),
    userId: userId ? String(userId) : null,
    email: JARVIS_ACCEPT_DEV_EMAIL,
  });
  if (!login.ok() || !userId) throw new Error(`Login failed: ${login.status()}`);

  await prepareAcceptUser(userId);
  await seedCredits(userId);
  await page.request.post(`${BASE}/api/jarvis/pulse/preferences`, {
    data: { preferences: { enabled: false, defaultLanding: "projects" } },
  });
  await page.addInitScript(() => {
    try {
      const drop = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (/jarvis|lychee\.jarvis/i.test(String(key || ""))) drop.push(key);
      }
      drop.forEach((key) => localStorage.removeItem(key));
    } catch {
      /* */
    }
  });
  const created = await page.request.post(`${BASE}/api/workspace-dashboards`, {
    data: { name: "Canvas sync acceptance" },
  });
  const createdJson = await created.json().catch(() => ({}));
  const projectId = createdJson?.data?.id || createdJson?.data?._id || createdJson?.project?.id || createdJson?.id;
  if (!created.ok() || !projectId) throw new Error(`Could not create acceptance dashboard: ${created.status()}`);
  await page.goto(`${BASE}/dashboard?workspace=${projectId}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  console.log("[accept] dashboard ready");
  await waitDashboardReady(page);
  report.screenshots.push(await screenshot(page, "01-dashboard"));

  console.log("[accept] opening jarvis");
  await openJarvis(page);
  await page.locator("[data-jarvis-panel]").waitFor({ state: "visible", timeout: 120000 });
  await page.getByRole("button", { name: "New conversation" }).click({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(600);
  report.screenshots.push(await screenshot(page, "02-jarvis-open"));

  const sixHourAsk =
    "Show me the 5 markets with the highest traded volume over the past 6 hours on both Polymarket and Kalshi. Use separate venue sheets if units differ.";
  console.log("[accept] six-hour question");
  await sendJarvis(page, sixHourAsk);
  const afterSix = await threadSnapshot(page);
  report.steps.push({ step: "six_hour_question", thread: afterSix });
  report.screenshots.push(await screenshot(page, "03-after-six-hour"));

  console.log("[accept] 24h placement");
  await openJarvis(page);
  const composer = page.locator("#jarvis-composer");
  await composer.waitFor({ state: "visible", timeout: 120000 });
  await composer.fill(
    "Yes — use the qualified 24-hour alternative for each venue. Put two populated sheets and bar charts on this dashboard now. Do not ask about abbreviating titles.",
  );
  await composer.press("Enter");
  await maybeApprove(page);
  await waitForCanvasSheets(page, { minSheets: 2, timeoutMs: 900000 });
  const chartsDeadline = Date.now() + 300000;
  while (Date.now() < chartsDeadline) {
    const charts = await page.locator('[data-block-id][data-block-type="chart"], [data-chart-root]').count();
    if (charts >= 1) break;
    await page.waitForTimeout(1000);
  }
  await waitJarvisIdle(page, 240000);
  await page.waitForTimeout(2000);
  const afterApprove = await threadSnapshot(page);
  await switchToMainTab(page);
  let inventory = await canvasInventory(page);
  report.steps.push({ step: "after_24h_placement", thread: afterApprove, canvas: inventory });
  report.screenshots.push(await screenshot(page, "04-after-sheets"));

  const manualNote =
    "Before we continue: remember this manual note — the user pinned headline is ACCEPT-MANUAL-NOTE-5715.";
  await page.keyboard.press("Escape").catch(() => {});
  await sendJarvis(page, manualNote);
  const noteInventoryBefore = await canvasInventory(page);

  await sendJarvis(
    page,
    "On the Polymarket ranking sheet, add a calculated column Double rank that is rank * 2.",
  );
  await maybeApprove(page);
  report.steps.push({ step: "calculated_column", canvas: await canvasInventory(page), thread: await threadSnapshot(page) });
  report.screenshots.push(await screenshot(page, "05-after-column"));

  await sendJarvis(page, "Increase the Polymarket volume chart title font size noticeably.");
  await maybeApprove(page);
  report.steps.push({ step: "chart_format", thread: await threadSnapshot(page) });
  report.screenshots.push(await screenshot(page, "06-after-chart-format"));

  await sendJarvis(
    page,
    "Create a new tab named Follow-up research and add a short text block there that says Follow-up tab kept.",
  );
  await maybeApprove(page);
  report.steps.push({ step: "new_tab", canvas: await canvasInventory(page) });
  report.screenshots.push(await screenshot(page, "07-after-tab"));

  const beforeSave = await canvasInventory(page);
  const saveBtn = page.getByRole("button", { name: /Save dashboard|Saved/i });
  await saveBtn.first().click();
  await page.waitForTimeout(4000);
  await page.reload({ waitUntil: "domcontentloaded", timeout: 120000 });
  await waitDashboardReady(page);
  await switchToMainTab(page);
  await page.waitForTimeout(2000);
  const afterReload = await canvasInventory(page);
  report.steps.push({ step: "save_reload", beforeSave, afterReload });
  report.screenshots.push(await screenshot(page, "08-after-reload"));

  const sheetCountAfterPlacement = inventory.sheetCount;
  await sendJarvis(
    page,
    "Repeat the same 24-hour venue rankings and sheets on this dashboard once more — reuse existing datasets, do not create duplicate sheets or charge again.",
  );
  await maybeApprove(page);
  const afterRetry = await canvasInventory(page);
  report.steps.push({
    step: "retry_no_duplicate",
    sheetsBefore: sheetCountAfterPlacement,
    sheetsAfter: afterRetry.sheetCount,
    blockIdsAfter: afterRetry.blockIds,
  });

  const threadText = JSON.stringify(afterApprove?.thread || {});
  const kalshiClaimed = /kalshi/i.test(threadText) && !/too many requests/i.test(threadText.toLowerCase());
  const polySheets = inventory.sheetTitles.filter((t) => /polymarket/i.test(t)).length;
  const kalshiSheets = inventory.sheetTitles.filter((t) => /kalshi/i.test(t)).length;

  report.visible = inventory;
  report.kalshi = {
    liveSheetsOnCanvas: kalshiSheets,
    conversationMentionsKalshi: kalshiClaimed,
    rateLimitedInThread: /too many requests/i.test(threadText.toLowerCase()),
  };

  const sixHourMessages = afterSix?.thread?.messages || [];
  const populatedSheets = (inventory.sheets || []).filter((sheet) => Number(sheet.rowCount || 0) >= 5 && sheet.datasetId);
  const chartsBound = (inventory.charts || []).filter((chart) => populatedSheets.some((sheet) => sheet.datasetId && chart.datasetId === sheet.datasetId));
  const sixHourHonest = sixHourMessages.some((m) => /unsupported|not .*6|no six-hour|24-hour alternative|qualified/i.test(String(m)));
  const sixHourFake = sixHourMessages.some((m) => /6[- ]hour/i.test(String(m)) && /volume/i.test(String(m)) && !/unsupported|not |alternative|24/i.test(String(m)));

  report.pass =
    inventory.sheetCount >= 2 &&
    populatedSheets.length >= 2 &&
    chartsBound.length >= 2 &&
    polySheets >= 1 &&
    kalshiSheets >= 1 &&
    afterReload.sheetCount >= beforeSave.sheetCount &&
    afterReload.sheetCount >= 2 &&
    (afterReload.sheets || []).filter((sheet) => Number(sheet.rowCount || 0) >= 5 && sheet.datasetId).length >= 2 &&
    sixHourHonest &&
    !sixHourFake &&
    afterRetry.sheetCount === afterReload.sheetCount &&
    /Double rank|double rank/i.test(JSON.stringify(report.steps)) &&
    /Follow-up tab kept/i.test(JSON.stringify(afterReload));
  if (!/Double rank|double rank/i.test(JSON.stringify(report.steps))) report.gaps.push("Calculated column was not verified on the canvas.");
  if (!/Follow-up tab kept/i.test(JSON.stringify(afterReload))) report.gaps.push("Follow-up tab text was not preserved after reload.");

  if (kalshiSheets < 1) {
    report.gaps.push("Kalshi sheet missing. A one-venue result is not a two-venue pass.");
    report.pass = false;
    if (report.kalshi.rateLimitedInThread) report.blocked = "kalshi_rate_limit";
  }
  if (inventory.sheetCount < 2) report.gaps.push("Fewer than two populated sheets visible on canvas without refresh.");
  if (afterReload.sheetCount < beforeSave.sheetCount) report.gaps.push("Reload lost sheets.");
  if (afterRetry.sheetCount > inventory.sheetCount) report.gaps.push("Retry duplicated sheets.");
} catch (error) {
  report.error = String(error?.message || error);
  report.gaps.push(report.error);
  if (page) report.screenshots.push(await screenshot(page, "error").catch(() => null));
} finally {
  if (browser) await browser.close().catch(() => {});
  await mongoose.disconnect().catch(() => {});
  await stopStack();
}

fs.mkdirSync(path.dirname(REPORT), { recursive: true });
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(report.pass ? 0 : 1);