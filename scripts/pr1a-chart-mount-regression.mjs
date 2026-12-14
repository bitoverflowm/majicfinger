/**
 * Browser regression: mount the real SheetTradeLineChart, churn sheet props
 * like WorkspaceCanvas, append 10 trades at 50k — expect zero full tape reads
 * / reseeds in All and Minute.
 *
 * Usage: node scripts/pr1a-chart-mount-regression.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync, execSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, ".tmp-pr1a-chart-mount");
const ARTIFACTS = path.join(
  ROOT,
  "artifacts",
  "pr1a-kalshi-shared-dataset",
  "chart-mount-regression",
);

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

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(ARTIFACTS, { recursive: true });

const build = spawnSync(
  process.execPath,
  [path.join(__dirname, "pr1a-chart-mount-build.mjs")],
  { cwd: ROOT, encoding: "utf8" },
);
if (build.status !== 0) {
  console.error(build.stdout || "");
  console.error(build.stderr || "");
  process.exit(build.status || 1);
}
console.log(build.stdout.trim());

const bundle = fs.readFileSync(path.join(OUT, "bundle.js"), "utf8");
const html = `<!doctype html>
<html><head><meta charset="utf-8"/><title>pr1a chart mount</title></head>
<body><div id="root"></div>
<script type="module">
${bundle}
</script>
</body></html>`;
const htmlPath = path.join(OUT, "index.html");
fs.writeFileSync(htmlPath, html);

const chromium = await loadChromium();
const chromeCandidates = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

let executablePath = null;
for (const c of chromeCandidates) {
  if (fs.existsSync(c)) {
    executablePath = c;
    break;
  }
}

const launchOpts = {
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
};
if (executablePath) launchOpts.executablePath = executablePath;
else launchOpts.channel = "chrome";

const browser = await chromium.launch(launchOpts);
const page = await browser.newPage();
page.on("pageerror", (err) => console.error("pageerror", err.message));
page.on("console", (msg) => {
  if (msg.type() === "error") console.error("console", msg.text());
});

await page.goto("file://" + htmlPath, { waitUntil: "domcontentloaded" });
const result = await page.evaluate(async () => window.runChartMountRegression());
await browser.close();

const allOk =
  result.all.churnFullReadsDelta === 0 && result.all.appendFullReads === 0;
// Minute bind may do one exceptional seed full read; sheet churn + append must not.
const minuteOk =
  result.minute.churnFullReadsDelta === 0 &&
  result.minute.appendFullReads === 0;

const summary = {
  ok: allOk && minuteOk,
  allOk,
  minuteOk,
  result,
  at: new Date().toISOString(),
};
fs.writeFileSync(
  path.join(ARTIFACTS, "result.json"),
  JSON.stringify(summary, null, 2),
);
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exit(1);
console.log("PASS chart-mount-regression All+Minute @50k");
