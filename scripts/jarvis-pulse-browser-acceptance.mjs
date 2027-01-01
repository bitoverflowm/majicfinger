#!/usr/bin/env node
/**
 * Signed-in Jarvis Pulse browser acceptance on isolated development Mongo.
 * Fixture-free: this script uses the real login, landing, briefing, and canvas.
 *
 *   node --import ./scripts/register-alias.mjs scripts/jarvis-pulse-browser-acceptance.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import dbConnect from "../src/lib/dbConnect.js";
import User from "../src/models/Users.js";
import McpCreditAccount from "../src/models/McpCreditAccount.js";
import { mongoDatabaseTarget } from "../src/lib/resolveMongoUri.js";
import { JARVIS_ACCEPT_DEV_EMAIL, JARVIS_ACCEPT_DEV_NAME } from "../src/lib/devLoginBypass.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(ROOT, ".env.local"), quiet: true });
dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });

const STORE = process.env.JARVIS_PULSE_STORE || "/cursor/stores/bc-9816adc6-f60a-4cde-812c-00535c29cfd9";
const MEDIA = path.join(STORE, "media", "jarvis-pulse");
const REPORT = path.join(STORE, "internal", "jarvis-pulse-browser-report.json");
const BASE = process.env.JARVIS_PULSE_BASE || "http://127.0.0.1:3013";

if (mongoDatabaseTarget() !== "dev") {
  console.error("Refusing: production Mongo target");
  process.exit(1);
}

function chromeExecutable() {
  for (const candidate of ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium"]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function screenshot(page, name) {
  fs.mkdirSync(MEDIA, { recursive: true });
  const file = path.join(MEDIA, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function canvasInventory(page) {
  return page.evaluate(() => {
    const blocks = [...document.querySelectorAll("[data-block-id]")];
    const sheets = blocks.filter((el) => el.getAttribute("data-block-type") === "sheet" || el.querySelector("[data-sheet-grid], [data-visual-table]"));
    const charts = blocks.filter((el) => el.getAttribute("data-block-type") === "chart");
    const text = blocks
      .filter((el) => el.getAttribute("data-block-type") === "text")
      .map((el) => String(el.textContent || "").trim().slice(0, 240));
    return {
      url: location.href,
      jarvisOpen: Boolean(document.querySelector("[data-jarvis-panel]")),
      canvasReady: document.documentElement.dataset.workspaceCanvasReady === "1",
      sheetCount: sheets.length,
      chartCount: charts.length,
      sheetTitles: sheets.map((el) => String(el.getAttribute("data-block-title") || el.textContent || "").trim().slice(0, 120)),
      sheets: sheets.map((el) => ({
        id: el.getAttribute("data-block-id"),
        title: el.getAttribute("data-block-title") || "",
        datasetId: el.getAttribute("data-dataset-id") || "",
        rowCount: Number(el.getAttribute("data-row-count") || 0),
        integrationId: el.getAttribute("data-integration-id") || "",
        table: el.getAttribute("data-table") || "",
        text: String(el.textContent || "").slice(0, 400),
      })),
      charts: charts.map((el) => ({
        id: el.getAttribute("data-block-id"),
        title: el.getAttribute("data-block-title") || "",
        datasetId: el.getAttribute("data-dataset-id") || "",
      })),
      text,
      body: String(document.body?.innerText || "").slice(0, 8000),
    };
  });
}

const report = {
  at: new Date().toISOString(),
  base: BASE,
  mongoTarget: mongoDatabaseTarget(),
  scenarios: {},
  screenshots: [],
  pass: false,
};

const chromium = (await import("playwright-core")).chromium;
const executablePath = chromeExecutable();
if (!executablePath) throw new Error("Chrome not found");

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  viewport: { width: 1680, height: 1050 },
  recordVideo: { dir: MEDIA, size: { width: 1680, height: 1050 } },
});
const page = await context.newPage();
page.setDefaultTimeout(180000);

async function pulseStatus() {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await page.request.get(`${BASE}/api/jarvis/pulse/status`, { timeout: 120000 });
      return await res.json().catch(() => ({}));
    } catch {
      await page.waitForTimeout(1500);
    }
  }
  return {};
}

try {
  fs.mkdirSync(MEDIA, { recursive: true });
  const login = await page.request.post(`${BASE}/api/login`, {
    data: {
      email: JARVIS_ACCEPT_DEV_EMAIL,
      name: JARVIS_ACCEPT_DEV_NAME,
      devBypass: true,
      signupSource: "jarvis-pulse-browser-acceptance",
    },
  });
  const loginJson = await login.json().catch(() => ({}));
  const userId = loginJson?.user?._id || loginJson?.user?.id;
  if (!login.ok() || !userId) throw new Error(`Login failed: ${login.status()}`);

  await dbConnect();
  await User.updateOne(
    { _id: userId },
    { $set: { lifetimeMember: true, subscriptionTier: "lite", subscriptionStatus: "active" } },
  );
  await McpCreditAccount.findOneAndUpdate(
    { user_id: String(userId) },
    { $set: { balance: 40, unlimited: false, jarvis_reserved: 0 } },
    { upsert: true },
  );
  const { JarvisPulsePreference, JarvisPulseBriefing, JarvisPulseVisit } = await import("../src/models/JarvisPulseState.js");
  await JarvisPulsePreference.deleteMany({ userId: String(userId) });
  await JarvisPulseBriefing.deleteMany({ userId: String(userId) });
  await JarvisPulseVisit.deleteMany({ userId: String(userId) });

  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForFunction(() => /workspace=/.test(location.search) || /\/dashboard\/projects/.test(location.pathname), null, { timeout: 180000 });
  report.screenshots.push(await screenshot(page, "01-first-landing"));

  const landingDeadline = Date.now() + 480000;
  let inventory = await canvasInventory(page);
  let statusJson = {};
  while (Date.now() < landingDeadline) {
    inventory = await canvasInventory(page);
    statusJson = await pulseStatus();
    const state = statusJson?.briefing?.status;
    const populatedVisible = (inventory.sheets || []).some((sheet) => sheet.datasetId && sheet.rowCount > 0);
    if (
      populatedVisible &&
      inventory.chartCount >= 1 &&
      inventory.canvasReady &&
      /workspace=/.test(inventory.url) &&
      (state === "complete" || state === "partial")
    ) break;
    await page.waitForTimeout(1500);
  }
  report.scenarios.A = {
    url: inventory.url,
    jarvisOpen: inventory.jarvisOpen,
    sheetCount: inventory.sheetCount,
    chartCount: inventory.chartCount,
    sheetTitles: inventory.sheetTitles,
    briefingStatus: statusJson?.briefing?.status || null,
    findings: statusJson?.briefing?.findings || [],
    window: statusJson?.briefing?.window || null,
    text: inventory.text,
  };
  report.screenshots.push(await screenshot(page, "02-first-briefing"));

  const findings = statusJson?.briefing?.findings || [];
  const populated = findings.filter((row) => Number(row.rowCount) > 0 && row.sheetId && row.datasetId);
  const briefingProjectId = statusJson?.briefing?.projectId || "";
  report.scenarios.A.briefingProjectId = briefingProjectId;
  const visiblePopulated = (inventory.sheets || []).filter((sheet) => sheet.datasetId && sheet.rowCount > 0);
  const matchingDataset = populated.some((row) => visiblePopulated.some((sheet) => sheet.datasetId === row.datasetId && sheet.rowCount === row.rowCount));
  const matchingChart = (inventory.charts || []).some((chart) => populated.some((row) => row.datasetId && chart.datasetId === row.datasetId));
  report.scenarios.A.visibleSheets = inventory.sheets;
  report.scenarios.A.visibleCharts = inventory.charts;
  report.scenarios.A.pass =
    /workspace=/.test(inventory.url) &&
    (!briefingProjectId || inventory.url.includes(`workspace=${briefingProjectId}`)) &&
    inventory.jarvisOpen &&
    inventory.canvasReady &&
    populated.length >= 1 &&
    visiblePopulated.length >= 1 &&
    matchingDataset &&
    matchingChart &&
    inventory.text.some((row) => /Jarvis Pulse|snapshot|hours|Checking/i.test(row)) &&
    populated.every((row) => inventory.text.some((text) => String(text).includes(String(row.title || "").slice(0, 24)))) &&
    inventory.text.some((text) => /Jarvis Pulse|Previous 24 hours|Checking/i.test(text)) &&
    (statusJson?.briefing?.status === "complete" || statusJson?.briefing?.status === "partial");

  const threeHoursAgo = new Date(Date.now() - 3 * 3600 * 1000);
  await JarvisPulseVisit.updateOne(
    { userId: String(userId) },
    { $set: { lastInteractiveAt: threeHoursAgo, lastBriefingViewedAt: threeHoursAgo } },
  );
  const returningLanding = await page.request.get(`${BASE}/api/jarvis/pulse/landing`);
  const returningJson = await returningLanding.json();
  report.scenarios.B = {
    requestedStart: returningJson?.window?.requestedStart || null,
    requestedEnd: returningJson?.window?.requestedEnd || null,
    kind: returningJson?.window?.kind || null,
    lookbackHours: returningJson?.window?.lookbackHours ?? null,
    generation: returningJson?.generation || null,
    resume: returningJson?.resume ?? null,
  };
  const startMs = Date.parse(returningJson?.window?.requestedStart || "");
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  const returnDeadline = Date.now() + 480000;
  let returnStatus = {};
  let returnInventory = inventory;
  while (Date.now() < returnDeadline) {
    returnInventory = await canvasInventory(page);
    returnStatus = await pulseStatus();
    const state = returnStatus?.briefing?.status;
    if ((state === "complete" || state === "partial" || state === "empty") && Number(returnStatus?.briefing?.generation) !== Number(statusJson?.briefing?.generation)) break;
    await page.waitForTimeout(1500);
  }
  const coverage = returnStatus?.briefing?.coverage || {};
  report.scenarios.B.coverage = coverage;
  report.scenarios.B.briefingWindow = returnStatus?.briefing?.window || null;
  report.scenarios.B.returnGeneration = returnStatus?.briefing?.generation || null;
  const mislabeled = Object.values(coverage).some(
    (row) => Number(row?.measuredWindowHours) === 24 && Number(row?.requestedWindowHours) && Number(row.requestedWindowHours) !== 24 && !/snapshot|not interval/i.test(String(row?.label || "")),
  );
  const failedAdvanced = Object.entries(coverage).some(([source, row]) => row && row.ok === false && returnStatus?.visit?.coverageWatermarks?.[source]);
  report.scenarios.B.pass =
    returningJson?.window?.kind === "returning" &&
    Math.abs(startMs - threeHoursAgo.getTime()) < 5000 &&
    Number(returningJson?.window?.lookbackHours) < 4 &&
    Number(returnStatus?.briefing?.window?.lookbackHours) < 4 &&
    !mislabeled &&
    !failedAdvanced &&
    (returnInventory.sheetCount >= 1) &&
    !/No tabs left/i.test(returnInventory.body || "") &&
    (returnStatus?.briefing?.findings || []).some((row) =>
      (returnInventory.sheets || []).some((sheet) => sheet.datasetId && sheet.datasetId === row.datasetId && sheet.rowCount === row.rowCount),
    );
  report.screenshots.push(await screenshot(page, "02b-returning-briefing"));

  const pref = await page.request.post(`${BASE}/api/jarvis/pulse/preferences`, {
    data: { utterance: "Only NYC weather on Polymarket" },
  });
  const prefJson = await pref.json();
  await page.reload({ waitUntil: "domcontentloaded" });
  const prefGet = await page.request.get(`${BASE}/api/jarvis/pulse/preferences`);
  const prefReload = await prefGet.json();
  report.scenarios.C = {
    summary: prefReload.summary,
    preferences: prefReload.preferences,
  };
  report.scenarios.C.pass =
    pref.ok() &&
    (prefReload.preferences?.exchanges || []).some((row) => row.id === "polymarket") &&
    (prefReload.preferences?.locations || []).some((row) => /nyc/i.test(row.label || row.id));

  await JarvisPulseVisit.updateOne(
    { userId: String(userId) },
    { $set: { lastInteractiveAt: new Date(Date.now() - 2 * 3600 * 1000) } },
  );
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  const personalDeadline = Date.now() + 480000;
  let personalStatus = {};
  while (Date.now() < personalDeadline) {
    personalStatus = await pulseStatus();
    const state = personalStatus?.briefing?.status;
    if (
      Number(personalStatus?.briefing?.preferenceVersion) >= 2 &&
      (state === "complete" || state === "empty" || state === "partial" || state === "failed")
    ) break;
    await page.waitForTimeout(1500);
  }
  const personalFindings = personalStatus?.briefing?.findings || [];
  const personalInventory = await canvasInventory(page);
  report.scenarios.C.personalStatus = personalStatus?.briefing?.status || null;
  report.scenarios.C.personalFindings = personalFindings;
  report.scenarios.C.personalText = personalInventory.text;
  report.screenshots.push(await screenshot(page, "04-personalized-briefing"));
  const leaked = personalFindings.some((row) => !/nyc|weather|temperature|rain|snow/i.test(`${row.title || ""}`));
  const displayed = [...(personalInventory.sheetTitles || []), ...(personalInventory.text || []), ...personalFindings.map((row) => row.title || "")].join("\n");
  const unrelatedCanvas = /taiwan|ravens|bengals|iran|ukraine|\bnfl\b/i.test(displayed) || (personalInventory.sheets || []).some((sheet) => /kalshi/i.test(`${sheet.integrationId || ""} ${sheet.title || ""}`));
  const emptyHonest =
    (personalStatus?.briefing?.status === "empty" || personalFindings.length === 0) &&
    /No relevant changes/i.test(`${personalInventory.body || ""} ${personalStatus?.briefing?.greeting || ""}`);
  report.scenarios.C.generation = personalStatus?.briefing?.generation || null;
  report.scenarios.C.pass =
    report.scenarios.C.pass &&
    Number(personalStatus?.briefing?.preferenceVersion) >= 2 &&
    !leaked &&
    !unrelatedCanvas &&
    (emptyHonest || personalFindings.every((row) => /nyc|weather|temperature|rain|snow/i.test(String(row.title || "")))) &&
    !(personalInventory.sheets || []).some((sheet) => /iran|fed|satoshi|nfl|kalshi/i.test(`${sheet.title || ""} ${sheet.text || ""}`));

  await page.request.post(`${BASE}/api/jarvis/pulse/preferences`, {
    data: { preferences: { enabled: false, defaultLanding: "projects" } },
  });
  const optOutCalls = [];
  const onOptOutRequest = (req) => {
    const url = req.url();
    if (url.startsWith(BASE) && /\/api\/jarvis\/pulse\/briefing|\/api\/jarvis\/ui\/turns|\/api\/jarvis\/data|rank_markets/i.test(url)) {
      optOutCalls.push(url.replace(BASE, ""));
    }
  };
  page.on("request", onOptOutRequest);
  const creditsBefore = await McpCreditAccount.findOne({ user_id: String(userId) }).lean();
  await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForURL(/\/dashboard\/projects/, { timeout: 120000 });
  await page.waitForTimeout(4000);
  page.off("request", onOptOutRequest);
  const creditsAfter = await McpCreditAccount.findOne({ user_id: String(userId) }).lean();
  report.screenshots.push(await screenshot(page, "03-opt-out-projects"));
  report.scenarios.D = {
    url: page.url(),
    optOutCalls,
    creditDelta: Number(creditsAfter?.lifetimeSpent || creditsAfter?.balance || 0) - Number(creditsBefore?.lifetimeSpent || creditsBefore?.balance || 0),
    pass:
      /\/dashboard\/projects/.test(page.url()) &&
      optOutCalls.length === 0 &&
      Number(creditsAfter?.balance) === Number(creditsBefore?.balance) &&
      Number(creditsAfter?.lifetimeSpent || 0) === Number(creditsBefore?.lifetimeSpent || 0),
  };

  await page.goto(`${BASE}/dashboard?workspace=deep-link-keep`, { waitUntil: "domcontentloaded", timeout: 180000 });
  report.scenarios.D.deepLinkUrl = page.url();
  report.scenarios.D.pass = report.scenarios.D.pass && /workspace=deep-link-keep/.test(page.url());

  report.pass = Boolean(report.scenarios.A.pass && report.scenarios.B.pass && report.scenarios.C.pass && report.scenarios.D.pass);
} catch (error) {
  report.error = String(error?.message || error).replace(/loginSessionToken=[^;\s]+/g, "loginSessionToken=[redacted]").replace(/cookie:[^\n]+/gi, "cookie: [redacted]");
  report.screenshots.push(await screenshot(page, "error").catch(() => null));
} finally {
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) {
    const src = await video.path().catch(() => null);
    if (src && fs.existsSync(src)) {
      const dest = path.join(MEDIA, "pulse-signed-in-flow.webm");
      fs.renameSync(src, dest);
      report.video = dest;
    }
  }
  await mongoose.disconnect().catch(() => {});
}

fs.mkdirSync(path.dirname(REPORT), { recursive: true });
fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: report.pass, scenarios: report.scenarios, error: report.error, screenshots: report.screenshots, video: report.video }, null, 2));
process.exit(report.pass ? 0 : 1);
