import assert from "node:assert/strict";
import {
  SAVE_REQUEST_MAX_BYTES,
  SAVED_SHEET_ROWS,
  capSaveRequestBody,
  commitSheetRecords,
  enforceSaveRequestByteCap,
  savedBlocksByPage,
  savedTables,
  utf8JsonBytes,
} from "./sheetRecordCache.js";

const trade = (index) => ({
  title: "Will Luiz Inácio Lula da Silva win the 2026 Brazilian presidential election?",
  outcome: index % 2 ? "Yes" : "No",
  side: "BUY",
  price: 0.42,
  size: 120 + index,
  observed_at: "2026-10-16T06:00:00Z",
});
const sheet = (id, count) => ({
  id,
  type: "sheet",
  columns: [{ id: "title" }, { id: "price" }],
  rowCount: count,
  pulledAt: 1,
  records: Array.from({ length: count }, (_, index) => trade(index)),
});

{
  const small = sheet("small", 300);
  const page = { "welcome:tab-a": [small, { id: "note", type: "text" }] };
  const saved = savedBlocksByPage(page);
  assert.equal(saved.blocksByPage, page);
  assert.deepEqual(saved.trimmed, []);
}

{
  const big = sheet("trades", 72912);
  const holders = sheet("holders", 2000);
  const saved = savedBlocksByPage({ "welcome:tab-a": [big, holders] });
  const [savedBig, savedHolders] = saved.blocksByPage["welcome:tab-a"];
  assert.equal(savedBig.records.length, SAVED_SHEET_ROWS);
  assert.equal(savedBig.rowCount, 72912);
  assert.equal(savedHolders, holders);
  assert.deepEqual(saved.trimmed.map((item) => item.block.id), ["trades"]);
  assert.equal(big.records.length, 72912);
}

{
  // Chart-only (>10k): same payload cap + browser-cache trim as sheets.
  const chartOnly = {
    id: "chart-trades",
    type: "chart",
    datasetId: "ds:chart-only",
    columns: [{ id: "trade_id" }, { id: "yes_price_dollars" }],
    rowCount: 12050,
    pulledAt: 42,
    records: Array.from({ length: 12050 }, (_, index) => trade(index)),
  };
  const saved = savedBlocksByPage({ "welcome:tab-a": [chartOnly] });
  const [savedChart] = saved.blocksByPage["welcome:tab-a"];
  assert.equal(savedChart.records.length, SAVED_SHEET_ROWS);
  assert.equal(savedChart.rowCount, 12050);
  assert.equal(savedChart.type, "chart");
  assert.deepEqual(saved.trimmed.map((item) => item.block.id), ["chart-trades"]);
  assert.ok(JSON.stringify(saved.blocksByPage).length <= SAVE_REQUEST_MAX_BYTES);
  assert.equal(chartOnly.records.length, 12050);
}

{
  const pages = { "welcome:tab-a": Array.from({ length: 12 }, (_, index) => sheet(`trades-${index}`, 30000)) };
  const saved = savedBlocksByPage(pages);
  const bytes = JSON.stringify(saved.blocksByPage).length;
  assert.ok(bytes <= SAVE_REQUEST_MAX_BYTES, `saved ${bytes} bytes (max ${SAVE_REQUEST_MAX_BYTES})`);
  assert.ok(saved.blocksByPage["welcome:tab-a"].every((block) => block.records.length >= 50));
  assert.equal(saved.trimmed.length, 12);
}

{
  // Multi-game dashboard: complete serialized blocks stay under 4,000,000 bytes.
  const games = ["KXGAMEA", "KXGAMEB", "KXGAMEC"].flatMap((ticker, g) => {
    const records = Array.from({ length: 12050 }, (_, index) => ({
      ...trade(index),
      trade_id: `${ticker}-${index}`,
      ticker,
    }));
    return [
      {
        id: `sheet-${g}`,
        type: "sheet",
        datasetId: `ds:${ticker}`,
        title: `Trades · ${ticker}`,
        rowCount: records.length,
        pulledAt: 1,
        columns: [{ id: "trade_id" }, { id: "ticker" }, { id: "price" }],
        records,
      },
      {
        id: `chart-${g}`,
        type: "chart",
        datasetId: `ds:${ticker}`,
        title: `Trades · ${ticker}`,
        chartView: "trade-line",
        rowCount: records.length,
        pulledAt: 1,
        columns: [{ id: "trade_id" }, { id: "ticker" }, { id: "price" }],
        records,
      },
    ];
  });
  const saved = savedBlocksByPage({ "welcome:tab-a": games });
  const bytes = JSON.stringify(saved.blocksByPage).length;
  assert.ok(bytes <= SAVE_REQUEST_MAX_BYTES, `multi-game saved ${bytes} bytes`);
  const enforced = enforceSaveRequestByteCap(saved.blocksByPage, SAVE_REQUEST_MAX_BYTES);
  assert.ok(enforced.bytes <= SAVE_REQUEST_MAX_BYTES);
  assert.ok(saved.trimmed.length >= 3);

  // Complete serialized Save request (meta + blocks + tables) stays under 4,000,000 bytes.
  const tabBlocks = { welcome: saved.blocksByPage["welcome:tab-a"] };
  const request = {
    name: "Multi-game",
    active_tab_id: "welcome",
    welcome_removed: false,
    tabs: [{ id: "welcome", name: "Welcome" }],
    blocks: tabBlocks,
    tables: [],
    charts: [],
  };
  const capped = capSaveRequestBody(request, {
    maxBytes: SAVE_REQUEST_MAX_BYTES,
    originalBlocks: { welcome: games },
  });
  assert.ok(capped.bytes < SAVE_REQUEST_MAX_BYTES, `complete request ${capped.bytes} bytes`);
  assert.equal(capped.tooLarge, false);
  assert.ok(utf8JsonBytes(capped.body) < SAVE_REQUEST_MAX_BYTES);
}

{
  // Character-length under the cap can still exceed UTF-8 bytes (accented titles).
  // Cap must measure UTF-8 and refuse a body that remains ≥ 4,000,000 bytes.
  const heavy = (index) => ({
    title: "Will Luiz Inácio Lula da Silva win the 2026 Brazilian presidential election? — São Paulo · Brasília",
    outcome: index % 2 ? "Sim" : "Não",
    side: "BUY",
    price: 0.42,
    size: 120 + index,
    observed_at: "2026-10-16T06:00:00Z",
    note: "café résumé naïve — 東京 🚀",
  });
  const records = Array.from({ length: 22000 }, (_, index) => heavy(index));
  const block = {
    id: "unicode-trades",
    type: "sheet",
    columns: [{ id: "title" }, { id: "outcome" }, { id: "note" }],
    rowCount: records.length,
    pulledAt: 1,
    records,
  };
  const request = {
    name: "Fed comparison",
    active_tab_id: "welcome",
    welcome_removed: false,
    tabs: [{ id: "welcome", name: "Welcome" }],
    blocks: { welcome: [block] },
    tables: [],
    charts: [],
  };
  const charLen = JSON.stringify(request).length;
  const utf8 = utf8JsonBytes(request);
  assert.ok(utf8 > charLen, `utf8 ${utf8} should exceed char length ${charLen}`);
  const capped = capSaveRequestBody(request, {
    maxBytes: SAVE_REQUEST_MAX_BYTES,
    originalBlocks: { welcome: [block] },
  });
  assert.ok(capped.bytes < SAVE_REQUEST_MAX_BYTES || capped.tooLarge, "must shrink or mark tooLarge");
  if (!capped.tooLarge) {
    assert.ok(utf8JsonBytes(capped.body) < SAVE_REQUEST_MAX_BYTES);
  }
  // Exact ceiling: body at exactly 4,000,000 UTF-8 bytes must be refused.
  const pad = "é".repeat(2000);
  const exact = { meta: { name: pad }, blocks: {} };
  let exactBytes = utf8JsonBytes(exact);
  // Grow ASCII padding until UTF-8 lands at/over the ceiling without relying on char length.
  while (exactBytes < SAVE_REQUEST_MAX_BYTES) {
    exact.meta.name += "x".repeat(Math.min(50_000, SAVE_REQUEST_MAX_BYTES - exactBytes));
    exactBytes = utf8JsonBytes(exact);
  }
  const refused = capSaveRequestBody(exact, { maxBytes: SAVE_REQUEST_MAX_BYTES });
  assert.equal(refused.tooLarge, true);
  assert.ok(refused.bytes >= SAVE_REQUEST_MAX_BYTES);
}

{
  const pages = { "welcome:tab-a": [sheet("run-live-trades", 60)] };
  const tables = [
    { id: "run-live-trades", rows: Array.from({ length: 72912 }, (_, index) => trade(index)), rowCount: 72912 },
    { id: "other-tab", rows: Array.from({ length: 400 }, (_, index) => trade(index)), rowCount: 400 },
    { id: "empty", rowCount: 0 },
  ];
  const [own, other, empty] = savedTables(tables, pages);
  assert.equal(own.rows.length, 0);
  assert.equal(own.rowCount, 72912);
  assert.equal(other.rows.length, 50);
  assert.equal(empty, tables[2]);
}

await (async () => {
  // commitSheetRecords must reject (not resolve) when IDB is forced to fail —
  // Save must not report full success.
  globalThis.__pr1aForceIdbFail = true;
  let rejected = null;
  try {
    await commitSheetRecords("owner-x", [
      {
        pageId: "welcome:tab-a",
        block: {
          id: "chart-fail",
          type: "chart",
          records: Array.from({ length: 12 }, (_, index) => trade(index)),
          rowCount: 12,
          pulledAt: 1,
          columns: [{ id: "title" }],
        },
      },
    ]);
  } catch (err) {
    rejected = err;
  } finally {
    globalThis.__pr1aForceIdbFail = false;
  }
  assert.ok(rejected, "commitSheetRecords should reject on forced IDB failure");
  assert.equal(rejected.cacheOk, false);
  assert.match(String(rejected.message || ""), /IndexedDB|forced/i);
})();

console.log("sheetRecordCache tests passed");
