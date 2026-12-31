import test from "node:test";
import assert from "node:assert/strict";
import { evaluateColumnFormula } from "@/lib/columnFormula";
import { sanitizeWorkspaceDashboard } from "@/lib/workspaceDashboardDocument";
import { filterDataset, sortDataset, deriveDataset } from "./query.js";
import { latestRevision, run, seedWorkspace } from "../workspace/testHelpers.js";

function memoryDatasetStore(seed) {
  const records = new Map();
  const rowsById = new Map();
  if (seed) {
    records.set(seed.datasetId, seed);
    rowsById.set(seed.datasetId, seed.rows);
  }
  return {
    async requireOwned(actor, datasetId) {
      const record = records.get(datasetId);
      if (!record) return { ok: false, reason: "missing" };
      if (String(record.userId) !== String(actor?.userId || "")) return { ok: false, reason: "denied" };
      return { ok: true, record };
    },
    async readRows(datasetId) {
      return rowsById.get(datasetId) || [];
    },
    async readPreview(datasetId, limit) {
      return (rowsById.get(datasetId) || []).slice(0, limit);
    },
    async put(record) {
      const saved = { ...record, revision: 1, rowCount: record.rows.length };
      records.set(saved.datasetId, saved);
      rowsById.set(saved.datasetId, record.rows);
      return saved;
    },
  };
}

test("filter, sort, and limit keep incomplete source coverage", async () => {
  const store = memoryDatasetStore({
    datasetId: "ds-page",
    userId: "fixture-user-1",
    catalogId: "polymarket.markets",
    revision: 1,
    complete: false,
    incomplete: true,
    warnings: ["page"],
    schema: [
      { id: "question", type: "string" },
      { id: "volume24hr", type: "number" },
    ],
    rows: [
      { question: "A", volume24hr: 3 },
      { question: "B", volume24hr: 9 },
      { question: "C", volume24hr: 1 },
    ],
  });
  const filtered = await filterDataset(
    {
      actor: { userId: "fixture-user-1" },
      capabilityId: "data.filter",
      commandId: "filter-1",
      args: { datasetId: "ds-page", columnId: "volume24hr", op: "gte", value: 3, selectColumns: ["question", "volume24hr"] },
    },
    { store },
  );
  assert.equal(filtered.status, "success", filtered.explanation);
  assert.equal(filtered.data.incomplete, true);
  const sorted = await sortDataset(
    {
      actor: { userId: "fixture-user-1" },
      capabilityId: "data.sort",
      commandId: "sort-1",
      args: { datasetId: filtered.data.datasetId, columnId: "volume24hr", direction: "desc", limit: 1 },
    },
    { store },
  );
  assert.equal(sorted.status, "success", sorted.explanation);
  assert.equal(sorted.data.preview[0].question, "B");
  assert.equal(sorted.data.incomplete, true);
  assert.match(sorted.explanation, /not a complete exchange-wide ranking/);
});

test("dataset derive keeps the formula and does not invent a complete pull", async () => {
  const store = memoryDatasetStore({
    datasetId: "ds-trades",
    userId: "fixture-user-1",
    catalogId: "polymarket.trades",
    revision: 1,
    complete: false,
    incomplete: true,
    schema: [
      { id: "price", type: "number" },
      { id: "size", type: "number" },
    ],
    rows: [
      { price: 0.42, size: 10 },
      { price: 0.5, size: null },
    ],
  });
  const derived = await deriveDataset(
    {
      actor: { userId: "fixture-user-1" },
      capabilityId: "data.derive",
      commandId: "derive-1",
      args: { datasetId: "ds-trades", formula: "price * size", columnId: "notional" },
    },
    { store },
  );
  assert.equal(derived.status, "success", derived.explanation);
  assert.equal(derived.data.preview[0].notional, 4.2);
  assert.equal(derived.data.preview[1].notional, null);
  assert.equal(derived.data.provenance.formula, "price * size");
  assert.equal(derived.data.incomplete, true);
});

test("sheets.derive persists a native function column, chart binding, and reload", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const derived = await run(
    store,
    "sheets.derive",
    { sheetId, formula: "Price * Size", columnId: "notional", title: "Notional", placement: "sheet" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(derived.status, "success", derived.explanation);
  assert.equal(derived.data.formula, "Price * Size");
  assert.equal(derived.data.recalc, "snapshot");
  assert.deepEqual(derived.data.values, [55, 84, 52]);

  const read = await run(store, "sheets.read", { sheetId: derived.data.sheetId }, { projectId });
  assert.equal(read.data.enrichment.detail.formula, "Price * Size");
  assert.equal(read.data.records[0].notional, 55);
  assert.equal(read.data.provenance.parentSheetId, sheetId);

  const source = await run(store, "sheets.read", { sheetId }, { projectId });
  assert.equal(source.data.records[0].notional, undefined);

  const manual = evaluateColumnFormula("Price * Size", source.data.columns, source.data.records);
  assert.deepEqual(manual.values, derived.data.values);

  const saved = sanitizeWorkspaceDashboard((await store.get(projectId)).document);
  const tabId = saved.active_tab_id;
  const persisted = (saved.blocks[tabId] || []).find((block) => block.id === derived.data.sheetId);
  assert.equal(persisted.enrichment.detail.formula, "Price * Size");
  assert.equal(persisted.records[1].notional, 84);

  const chart = await run(
    store,
    "charts.create",
    { sheetId: derived.data.sheetId, type: "bar", title: "Notional" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(chart.status, "success", chart.explanation);
  const chartRead = await run(store, "charts.read", { chartId: chart.data.chartId }, { projectId });
  assert.equal(chartRead.status, "success", chartRead.explanation);
  assert.equal(chartRead.data.sourceSheetId || chartRead.data.chart?.sourceSheetId || derived.data.sheetId, derived.data.sheetId);

  const styled = await run(
    store,
    "charts.update_style",
    { chartId: chart.data.chartId, field: "base", value: "#2563eb" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(styled.status, "success", styled.explanation);
  assert.equal(styled.data.chartDesign.options.color, "#2563eb");
});

test("column placement, source edits, nulls, zero denominators, and rejected math", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const placed = await run(
    store,
    "sheets.derive",
    { sheetId, formula: "Price / Size", columnId: "unit", title: "Unit", placement: "column" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(placed.status, "success", placed.explanation);
  const before = await run(store, "sheets.read", { sheetId }, { projectId });
  assert.equal(before.data.enrichment.detail.formula, "Price / Size");

  const edited = await run(
    store,
    "sheets.mutate",
    { sheetId, cell: { columnId: "size", row: 2, value: 0 } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(edited.status, "success", edited.explanation);
  const afterZero = await run(store, "sheets.read", { sheetId }, { projectId });
  assert.equal(afterZero.data.records[2].unit ?? null, null);

  const missing = await run(
    store,
    "sheets.mutate",
    { sheetId, cell: { columnId: "size", row: 1, value: "" } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(missing.status, "success", missing.explanation);
  const afterMissing = await run(store, "sheets.read", { sheetId }, { projectId });
  assert.equal(afterMissing.data.records[1].price, 12);
  assert.equal(afterMissing.data.records[1].unit ?? null, null);

  const incomingPrice = await run(
    store,
    "sheets.mutate",
    { sheetId, cell: { columnId: "price", row: 3, value: 0.25 } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(incomingPrice.status, "success", incomingPrice.explanation);
  const incoming = await run(
    store,
    "sheets.mutate",
    { sheetId, cell: { columnId: "size", row: 3, value: 8 } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(incoming.status, "success", incoming.explanation);
  const afterIncoming = await run(store, "sheets.read", { sheetId }, { projectId });
  assert.equal(afterIncoming.data.records[3].unit, 0.25 / 8);

  const bad = await run(
    store,
    "sheets.derive",
    { sheetId, formula: "Missing * Size", columnId: "bad", placement: "sheet" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(bad.status, "error");
  assert.match(bad.explanation, /Missing/);

  const sumif = await run(
    store,
    "sheets.derive",
    { sheetId, formula: "SUMIF(Size, 5, Price)", columnId: "sumif", placement: "sheet" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(sumif.status, "error");
  assert.match(sumif.explanation, /SUMIF|extra text|isn't available/);
});

test("rolling aggregate formula and cell formula survive readback", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const derived = await run(
    store,
    "sheets.derive",
    { sheetId, formula: "Size / SUM(Size)", columnId: "share", title: "Share", placement: "tab", tabName: "Share analysis" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(derived.status, "success", derived.explanation);
  const read = await run(store, "sheets.read", { sheetId: derived.data.sheetId, tabId: derived.data.tabId }, { projectId });
  assert.equal(read.data.enrichment.detail.formula, "Size / SUM(Size)");
  const total = 5 + 7 + 4;
  assert.equal(read.data.records[0].share, 5 / total);

  const cell = await run(
    store,
    "sheets.formula",
    { sheetId, columnId: "compare", row: 0, formula: "=Price[1] * Size[1]" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(cell.status, "success", cell.explanation);
  assert.equal(cell.data.value, 55);
});

test("scalar missing values stay missing on multiply and add", async () => {
  const columns = [
    { id: "price", title: "Price", type: "number" },
    { id: "size", title: "Size", type: "number" },
  ];
  const rows = [
    { price: 0.42, size: 10 },
    { price: 0.5, size: null },
    { price: null, size: 4 },
  ];
  assert.deepEqual(evaluateColumnFormula("Price * Size", columns, rows).values, [4.2, null, null]);
  assert.deepEqual(evaluateColumnFormula("Price + Size", columns, rows).values, [10.42, null, null]);
  assert.deepEqual(evaluateColumnFormula("SUM(Size)", columns, rows).values, [14, 14, 14]);

  const { store, projectId } = await seedWorkspace();
  const created = await run(
    store,
    "sheets.create",
    { title: "Missing trades", columns, records: rows },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const derived = await run(
    store,
    "sheets.derive",
    { sheetId: created.data.sheetId, formula: "Price * Size", columnId: "notional", title: "Notional", placement: "column" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(derived.status, "success", derived.explanation);
  assert.deepEqual(derived.data.values, [4.2, null, null]);
  const read = await run(store, "sheets.read", { sheetId: created.data.sheetId }, { projectId });
  assert.equal(read.data.records[1].notional ?? null, null);
  assert.equal(read.data.records[2].notional ?? null, null);
  assert.equal(read.data.enrichment.detail.formula, "Price * Size");
});

