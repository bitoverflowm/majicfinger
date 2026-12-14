import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

async function loadEsbuild() {
  try {
    return await import("esbuild");
  } catch {
    console.log("Installing esbuild…");
    execSync(
      "npm install --no-save --no-package-lock --legacy-peer-deps esbuild@0.24.0",
      { cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), stdio: "inherit" },
    );
    return await import("esbuild");
  }
}

const esbuild = await loadEsbuild();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, ".tmp-pr1a-chart-mount");
const SRC = path.join(ROOT, "src");

fs.mkdirSync(OUT, { recursive: true });

const stubHub = path.join(OUT, "HubStub.jsx");
fs.writeFileSync(
  stubHub,
  `export function HubKalshiLiveDemoTradesChart({ series }) {
  const n = (series || []).reduce((a, s) => a + ((s.trades && s.trades.length) || 0), 0);
  return <div data-testid="hub-chart">plotted={n}</div>;
}
`,
);

const entry = path.join(OUT, "entry.jsx");
fs.writeFileSync(
  entry,
  `import React from "react";
import { createRoot } from "react-dom/client";
import { SheetTradeLineChart } from "@/components/dashboardComposer/sheetTradeLineChart.jsx";
import { liveTradeDatasetStore } from "@/lib/realtime/liveTradeDatasetStore.js";

function trade(id, timeMs, qty = 1, price = 0.5) {
  return {
    trade_id: id,
    created_time: timeMs,
    count_fp: qty,
    yes_price_dollars: price,
    no_price_dollars: 1 - price,
    ticker: "KXMOUNT",
  };
}

function seedRows(n, start = 1700000000000) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push(trade("t" + i, start + i * 1000, 1 + (i % 5), 0.4 + (i % 10) * 0.01));
  }
  return rows.reverse();
}

function sheetProp(datasetId, revision, extra = {}) {
  return {
    id: "sheet-mount",
    type: "sheet",
    datasetId,
    datasetRevision: revision,
    title: "Trades · KXMOUNT",
    integrationId: "kalshiLive",
    table: "trades",
    ...extra,
  };
}

window.runChartMountRegression = async () => {
  const S = liveTradeDatasetStore;
  S.clearAll();
  const datasetId = "ds:mount:50k";
  S.ensureDataset(
    datasetId,
    { venue: "kalshi", ticker: "KXMOUNT", feedKind: "trades" },
    seedRows(50000),
  );

  const root = createRoot(document.getElementById("root"));
  const mount = (sheet) =>
    new Promise((resolve) => {
      root.render(
        React.createElement(SheetTradeLineChart, {
          sheet,
          live: true,
          lastDelta: null,
        }),
      );
      requestAnimationFrame(() => setTimeout(resolve, 0));
    });

  const clickTimeframe = async (label) => {
    const btn = [...document.querySelectorAll('button[aria-pressed]')].find(
      (el) => el.textContent.trim() === label,
    );
    if (!btn) throw new Error("timeframe button missing: " + label);
    btn.click();
    await new Promise((r) => setTimeout(r, 40));
  };

  // --- All trades (actual SheetTradeLineChart) ---
  await mount(sheetProp(datasetId, S.getRevision(datasetId)));
  await new Promise((r) => setTimeout(r, 40));
  const afterSeed = { ...S.getMetrics(datasetId) };

  await mount(
    sheetProp(datasetId, S.getRevision(datasetId), { title: "churn-A" }),
  );
  await mount(
    sheetProp(datasetId, S.getRevision(datasetId), {
      title: "churn-B",
      nonce: 1,
    }),
  );
  await new Promise((r) => setTimeout(r, 40));
  const afterChurn = { ...S.getMetrics(datasetId) };

  const beforeAppend = { ...S.getMetrics(datasetId) };
  const head = S.getRowAt(datasetId, 0).created_time + 250000;
  const ten = Array.from({ length: 10 }, (_, i) =>
    trade("ins-" + i, head + i, 3, 0.55),
  );
  const applied = S.applyBatch(datasetId, ten);
  await mount(
    sheetProp(datasetId, applied.revision, {
      title: "after-append",
      nonce: Date.now(),
    }),
  );
  await new Promise((r) => setTimeout(r, 40));
  const afterAppend = { ...S.getMetrics(datasetId) };

  // --- Minute (same actual chart instance; WorkspaceCanvas-style sheet churn) ---
  await clickTimeframe("Minute");
  const afterMinuteBind = { ...S.getMetrics(datasetId) };

  await mount(
    sheetProp(datasetId, S.getRevision(datasetId), {
      title: "minute-churn",
      nonce: 2,
    }),
  );
  await new Promise((r) => setTimeout(r, 40));
  const afterMinuteChurn = { ...S.getMetrics(datasetId) };

  const beforeMinuteAppend = { ...S.getMetrics(datasetId) };
  const mHead = S.getRowAt(datasetId, 0).created_time + 250000;
  const mTen = Array.from({ length: 10 }, (_, i) =>
    trade("mins-" + i, mHead + i, 3, 0.55),
  );
  const mApplied = S.applyBatch(datasetId, mTen);
  await mount(
    sheetProp(datasetId, mApplied.revision, {
      title: "minute-after-append",
      nonce: Date.now(),
    }),
  );
  await new Promise((r) => setTimeout(r, 40));
  const afterMinuteAppend = { ...S.getMetrics(datasetId) };

  return {
    all: {
      seedFullReads: afterSeed.fullReads,
      churnFullReadsDelta: afterChurn.fullReads - afterSeed.fullReads,
      appendFullReads: afterAppend.fullReads - beforeAppend.fullReads,
      hubText:
        document.querySelector("[data-testid=hub-chart]")?.textContent || "",
    },
    minute: {
      bindFullReads: afterMinuteBind.fullReads - afterAppend.fullReads,
      churnFullReadsDelta: afterMinuteChurn.fullReads - afterMinuteBind.fullReads,
      appendFullReads: afterMinuteAppend.fullReads - beforeMinuteAppend.fullReads,
      hubText:
        document.querySelector("[data-testid=hub-chart]")?.textContent || "",
    },
  };
};
`,
);

const aliasPlugin = {
  name: "alias-at",
  setup(build) {
    build.onResolve({ filter: /^@\// }, (args) => {
      if (args.path.includes("HubKalshiLiveDemoTradesChart")) {
        return { path: stubHub };
      }
      const rel = args.path.slice(2);
      const candidates = [
        path.join(SRC, rel),
        path.join(SRC, rel + ".js"),
        path.join(SRC, rel + ".jsx"),
        path.join(SRC, rel.replace(/\.jsx?$/, "") + ".js"),
        path.join(SRC, rel.replace(/\.jsx?$/, "") + ".jsx"),
      ];
      for (const c of candidates) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) {
          return { path: c };
        }
      }
      return { path: path.join(SRC, rel) };
    });
    build.onResolve({ filter: /HubKalshiLiveDemoTradesChart/ }, () => ({
      path: stubHub,
    }));
  },
};

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  outfile: path.join(OUT, "bundle.js"),
  format: "esm",
  jsx: "automatic",
  plugins: [aliasPlugin],
  logLevel: "warning",
});

console.log("bundled", path.join(OUT, "bundle.js"));
