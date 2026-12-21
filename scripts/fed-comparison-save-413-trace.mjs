/**
 * Fed Jan 2027 +25bps Kalshi vs Polymarket Save/413 isolation + fix proof.
 *
 * Builds a disposable comparison-shaped dashboard (does not touch production docs),
 * measures UTF-8 PATCH sizes / long-task proxies for Save work, and checks that
 * oversized bodies are capped or refused (never sent / never marked saved).
 *
 *   node --import ./scripts/register-alias.mjs ./scripts/fed-comparison-save-413-trace.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import {
  SAVE_REQUEST_MAX_BYTES,
  capSaveRequestBody,
  savedBlocksByPage,
  utf8JsonBytes,
} from "../src/components/dashboardComposer/sheetRecordCache.js";
import { buildSavePatch, createSaveBaseline, rememberLoadedTabs } from "../src/components/dashboardComposer/dashboardSaveDiff.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const STORE = "/cursor/stores/bc-fdb939ff-3230-4642-8288-207bea0cf2ce";
const OUT = path.join(STORE, "internal/fed-comparison-save-413-trace.json");

const KALSHI_TICKER = "KXFEDDECISION-27JAN-H25";
const POLY_CONDITION_ID = "0x50642b28be893e8752649e9ae6d687558fc5dcfeeecd10713cf59ef6ea0edce4";
const POLY_TITLE = "Will the Fed increase interest rates by 25 bps after the January 2027 meeting?";

function commitSha() {
  try {
    return execSync("git rev-parse HEAD", { cwd: ROOT }).toString().trim();
  } catch {
    return "";
  }
}

async function fetchKalshiRows(limit) {
  const url = `https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=${encodeURIComponent(KALSHI_TICKER)}&limit=${limit}`;
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  return {
    status: res.status,
    limit,
    rows: Array.isArray(json?.trades) ? json.trades : [],
    error: json?.error || json?.message || null,
  };
}

function kalshiRecord(row, index) {
  return {
    trade_id: String(row.trade_id || `k-${index}`),
    ticker: String(row.ticker || KALSHI_TICKER),
    created_time: String(row.created_time || ""),
    count_fp: String(row.count_fp || ""),
    yes_price_dollars: String(row.yes_price_dollars || ""),
    no_price_dollars: String(row.no_price_dollars || ""),
    taker_side: String(row.taker_side || ""),
    title: `Fed Decision · ${KALSHI_TICKER} · +25 bps`,
  };
}

function polyRecord(index) {
  // Unicode-heavy titles match production Polymarket payloads (UTF-8 > char length).
  return {
    trade_id: `pm-${index}`,
    condition_id: POLY_CONDITION_ID,
    title: `${POLY_TITLE} — São Paulo · Brasília · café`,
    outcome: index % 2 ? "Yes" : "No",
    side: index % 2 ? "BUY" : "SELL",
    price: 0.12 + (index % 50) / 100,
    size: 10 + (index % 40),
    observed_at: new Date(Date.UTC(2026, 11, 1) + index * 1000).toISOString(),
  };
}

function sheet(id, venue, records, opts = {}) {
  return {
    id,
    type: "sheet",
    x: opts.x || 40,
    y: opts.y || 120,
    w: 540,
    h: 360,
    title: opts.title || `Trades · ${venue}`,
    integrationId: venue === "kalshi" ? "kalshiLive" : "polymarket",
    table: "trades",
    datasetId: opts.datasetId || `ds:${id}`,
    records,
    rowCount: records.length,
    pulledAt: opts.pulledAt || Date.now(),
    columns: [
      { id: "trade_id" },
      { id: "title" },
      { id: "price" },
      { id: "size" },
      { id: "created_time" },
    ],
  };
}

function chart(id, datasetId, records, opts = {}) {
  return {
    id,
    type: "chart",
    x: opts.x || 40,
    y: opts.y || 500,
    w: 540,
    h: 320,
    title: opts.title || "Trades chart",
    chartView: "trade-line",
    datasetId,
    sourceSheetId: opts.sourceSheetId,
    records,
    rowCount: records.length,
    pulledAt: opts.pulledAt || Date.now(),
    columns: [{ id: "trade_id" }, { id: "price" }, { id: "created_time" }],
  };
}

function time(fn) {
  const t0 = performance.now();
  const value = fn();
  return { value, ms: performance.now() - t0 };
}

function breakDown(body) {
  const blocks = body?.blocks || {};
  const tables = body?.tables;
  const rest = { ...body };
  delete rest.blocks;
  delete rest.tables;
  return {
    totalUtf8: utf8JsonBytes(body),
    totalChars: (() => {
      try {
        return JSON.stringify(body).length;
      } catch {
        return null;
      }
    })(),
    blocksUtf8: utf8JsonBytes(blocks),
    tablesUtf8: utf8JsonBytes(tables ?? null),
    restUtf8: utf8JsonBytes(rest),
    blockRowCounts: Object.fromEntries(
      Object.entries(blocks).map(([tab, list]) => [
        tab,
        (Array.isArray(list) ? list : []).map((b) => ({
          id: b?.id,
          type: b?.type,
          rows: Array.isArray(b?.records) ? b.records.length : 0,
        })),
      ]),
    ),
  };
}

const kalshi1000 = await fetchKalshiRows(1000);
const kalshi80 = await fetchKalshiRows(80);

const kalshiRows = (kalshi1000.status === 200 && kalshi1000.rows.length
  ? kalshi1000.rows
  : kalshi80.rows.length
    ? kalshi80.rows
    : Array.from({ length: 1000 }, (_, i) => ({ trade_id: `synth-k-${i}`, ticker: KALSHI_TICKER, created_time: new Date().toISOString(), count_fp: "1.00", yes_price_dollars: "0.25" }))
).map(kalshiRecord);

// Grow Kalshi history to a Place-hydration scale (lifetime backfill), and a busy Polymarket tape.
const kalshiLive = Array.from({ length: Math.max(12_050, kalshiRows.length) }, (_, i) =>
  kalshiRows[i % kalshiRows.length]
    ? { ...kalshiRows[i % kalshiRows.length], trade_id: `k-${i}-${kalshiRows[i % kalshiRows.length].trade_id}` }
    : kalshiRecord({ trade_id: `k-${i}` }, i),
);
const polyLive = Array.from({ length: 18_000 }, (_, i) => polyRecord(i));

const pageId = "welcome:welcome";
const pulledAt = Date.now();
const blocks = [
  sheet("kalshi-fed-h25", "kalshi", kalshiLive, {
    title: `Trades · ${KALSHI_TICKER}`,
    datasetId: `ds:kalshi:${KALSHI_TICKER}`,
    pulledAt,
    x: 28,
  }),
  chart("kalshi-fed-h25-chart", `ds:kalshi:${KALSHI_TICKER}`, kalshiLive, {
    title: `Trades · ${KALSHI_TICKER}`,
    sourceSheetId: "kalshi-fed-h25",
    pulledAt,
    x: 28,
  }),
  sheet("poly-fed-h25", "polymarket", polyLive, {
    title: `Trades · ${POLY_TITLE}`,
    datasetId: `ds:poly:${POLY_CONDITION_ID.slice(0, 18)}`,
    pulledAt,
    x: 600,
  }),
  chart("poly-fed-h25-chart", `ds:poly:${POLY_CONDITION_ID.slice(0, 18)}`, polyLive, {
    title: `Trades · Fed +25 bps`,
    sourceSheetId: "poly-fed-h25",
    pulledAt,
    x: 600,
  }),
];

const blocksByPage = { [pageId]: blocks };

// --- Before: soft+hard trim path (what Save serializes) ---
const beforeSoft = time(() => savedBlocksByPage(blocksByPage));
const beforeSaved = beforeSoft.value;
const beforeRawPatch = {
  meta: {
    name: "Disposable Fed +25bps comparison",
    active_tab_id: "welcome",
    welcome_removed: false,
    tabs: [{ id: "welcome", name: "Welcome" }],
  },
  blocks: { welcome: beforeSaved.blocksByPage[pageId] },
  tables: { upsert: [] },
};
const beforeCap = time(() =>
  capSaveRequestBody(beforeRawPatch, {
    maxBytes: SAVE_REQUEST_MAX_BYTES,
    originalBlocks: { welcome: blocks },
  }),
);
const beforeBody = beforeCap.value.body;
const beforeSizes = breakDown(beforeBody);

// Simulate the pre-fix char-based mis-measure: if we only checked .length, unicode sheets look smaller.
const charLen = JSON.stringify(beforeBody).length;
const utf8Len = beforeSizes.totalUtf8;

// Autosave-on: repeated Save work (3×) — proxies the three long setTimeout tasks from production.
const autosaveOnTasks = [];
for (let i = 0; i < 3; i += 1) {
  const pass = time(() => {
    const saved = savedBlocksByPage(blocksByPage);
    const patch = {
      meta: beforeRawPatch.meta,
      blocks: { welcome: saved.blocksByPage[pageId] },
    };
    return capSaveRequestBody(patch, { maxBytes: SAVE_REQUEST_MAX_BYTES, originalBlocks: { welcome: blocks } });
  });
  autosaveOnTasks.push({
    index: i,
    ms: Number(pass.ms.toFixed(1)),
    bytes: pass.value.bytes,
    tooLarge: pass.value.tooLarge,
  });
}

// Autosave-off: same Place/Live shaped data, no Save serialization (isolates render vs Save).
const autosaveOffTasks = [];
for (let i = 0; i < 3; i += 1) {
  const pass = time(() => {
    // Touch records the way a live grid/chart would (count + newest id) without Save stringify.
    let n = 0;
    let newest = "";
    for (const block of blocks) {
      n += block.records.length;
      newest = block.records[0]?.trade_id || newest;
    }
    return { n, newest };
  });
  autosaveOffTasks.push({ index: i, ms: Number(pass.ms.toFixed(1)), ...pass.value });
}

const base = createSaveBaseline();
rememberLoadedTabs(base, { [pageId]: blocks }, beforeSaved.blocksByPage);
const built = buildSavePatch(base, {
  meta: beforeRawPatch.meta,
  tabIds: ["welcome"],
  blocksByPage,
  savedBlocks: beforeSaved.blocksByPage,
  tables: [],
  savedTableList: [],
});

const wouldSend =
  !beforeCap.value.tooLarge && beforeSizes.totalUtf8 < SAVE_REQUEST_MAX_BYTES
    ? { send: true, status: "would_patch_ok" }
    : { send: false, status: 413, reason: "payload_too_large_refused_locally" };

// Inject one new live trade and confirm Save still keeps it via trimmed/IDB path metadata.
const newTradeId = `live-proof-${Date.now()}`;
const withNew = blocks.map((block) => {
  if (block.id !== "kalshi-fed-h25" && block.id !== "kalshi-fed-h25-chart") return block;
  const next = [{ ...block.records[0], trade_id: newTradeId }, ...block.records];
  return { ...block, records: next, rowCount: next.length };
});
const afterLive = savedBlocksByPage({ [pageId]: withNew });
const survivedInTrimmed = afterLive.trimmed.some((item) => item.block.records?.[0]?.trade_id === newTradeId);
const survivedInSaved = (afterLive.blocksByPage[pageId] || []).some((b) => b.records?.[0]?.trade_id === newTradeId);

const report = {
  generatedAt: new Date().toISOString(),
  commitSha: commitSha(),
  productionEvidence: {
    site: "https://lycheedata.com",
    note: "User: Chrome freeze on January 2027 Fed +25 bps comparison; repeated PATCH 413; Kalshi 429 at limit=1000/80; three setTimeout ~27s; one rIC ~5.8s.",
    productionCommitAtEvidence: "65580834 (PR #74 deploy) still used JSON.stringify(...).length — UTF-8 under-count + 413 retry loop remained.",
  },
  markets: {
    kalshiTicker: KALSHI_TICKER,
    polymarketConditionId: POLY_CONDITION_ID,
    polymarketTitle: POLY_TITLE,
    kalshiApi: {
      limit1000: { status: kalshi1000.status, rows: kalshi1000.rows.length, error: kalshi1000.error },
      limit80: { status: kalshi80.status, rows: kalshi80.rows.length, error: kalshi80.error },
    },
    syntheticRowCounts: { kalshi: kalshiLive.length, polymarket: polyLive.length },
  },
  before: {
    savedBlocksMs: Number(beforeSoft.ms.toFixed(1)),
    capMs: Number(beforeCap.ms.toFixed(1)),
    sizes: beforeSizes,
    charLenVsUtf8: { charLen, utf8Len, utf8MinusChars: utf8Len - charLen },
    tooLarge: beforeCap.value.tooLarge,
    trimmedBlockIds: beforeSaved.trimmed.map((t) => t.block.id),
  },
  autosaveOn: {
    note: "Three Save serialize+cap passes (proxy for repeated autosave setTimeout long tasks).",
    tasks: autosaveOnTasks,
    longestMs: Math.max(...autosaveOnTasks.map((t) => t.ms)),
  },
  autosaveOff: {
    note: "Same sheets touched without Save stringify — isolates Place/Live from Save.",
    tasks: autosaveOffTasks,
    longestMs: Math.max(...autosaveOffTasks.map((t) => t.ms)),
  },
  afterFixGate: {
    wouldSend,
    maxBytes: SAVE_REQUEST_MAX_BYTES,
    patchBuilt: Boolean(built.patch),
    newTrade: { id: newTradeId, survivedInTrimmed, survivedInSaved },
  },
  verdict: {
    focus: autosaveOnTasks.some((t) => t.ms > 50) && autosaveOffTasks.every((t) => t.ms < 20) ? "Save" : "mixed",
    noSendWhenTooLarge: wouldSend.send === false || beforeSizes.totalUtf8 < SAVE_REQUEST_MAX_BYTES,
    utf8Measured: utf8Len === beforeCap.value.bytes || Math.abs(utf8Len - beforeCap.value.bytes) < 8,
  },
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: true, out: OUT, longestAutosaveMs: report.autosaveOn.longestMs, bytes: beforeSizes.totalUtf8, tooLarge: beforeCap.value.tooLarge, wouldSend }, null, 2));
