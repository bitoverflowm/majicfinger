import assert from "node:assert/strict";
import {
  buildMarketSheetTitleMap,
  deepCopyTabBlocks,
  joinIdsFromKalshiVsPolymarketBlocks,
  marketSheetRoleKey,
  prepareCalculationSheetsForRerun,
  remapFormulaSheetTitles,
  sheetLooksLikeFunctionOrCalculation,
  summarizeTabBlocks,
  tabHasKalshiVsPolymarketRecipe,
  tuckCalculationSheetsBelow,
} from "./workspaceTabDuplicate.js";

const xVenue = (overrides) => ({
  type: "sheet",
  id: overrides.id || "s1",
  title: overrides.title,
  table: overrides.table,
  presentation: overrides.presentation,
  integrationId: overrides.integrationId,
  provenance: {
    kind: "enrichment",
    operation: "kalshiVsPolymarket",
    detail: overrides.detail || {},
  },
  ...overrides.extra,
});

{
  const blocks = [
    xVenue({
      id: "k-sum",
      title: "Kalshi · Fight A",
      table: "market-summary",
      presentation: "market-card",
      integrationId: "kalshiLive",
      detail: { summaryVenue: "kalshi", phase: "summary" },
    }),
    xVenue({
      id: "p-sum",
      title: "Polymarket · Fight A",
      table: "market-summary",
      presentation: "market-card",
      integrationId: "polymarket",
      detail: { summaryVenue: "polymarket", phase: "summary" },
    }),
    xVenue({
      id: "k-tr",
      title: "Kalshi · Trades · Fight A",
      table: "trades",
      integrationId: "kalshiLive",
      detail: { tradeVenue: "kalshi" },
    }),
    {
      type: "chart",
      id: "c1",
      title: "Trades chart",
      sourceSheetId: "k-tr",
    },
    {
      type: "sheet",
      id: "calc",
      role: "calculation",
      title: "Function",
      cells: {
        "0,0": "=SUM('Kalshi · Trades · Fight A'!count_fp)",
        "1,0": "Fighter Name",
      },
    },
  ];

  assert.equal(tabHasKalshiVsPolymarketRecipe(blocks), true);
  const summary = summarizeTabBlocks(blocks);
  assert.ok(summary.canRerun);
  assert.ok(summary.lines.some((line) => /Kalshi vs Polymarket/i.test(line)));
  assert.ok(summary.lines.some((line) => /Function\/calculation/i.test(line)));
  assert.ok(summary.lines.some((line) => /chart/i.test(line)));

  assert.deepEqual(joinIdsFromKalshiVsPolymarketBlocks(blocks).sort(), ["trades"]);
  assert.equal(marketSheetRoleKey(blocks[2]), "kalshi|trades");
}

{
  const { blocks, idMap } = deepCopyTabBlocks([
    { id: "a", type: "sheet", title: "A", cells: { "0,0": "1" } },
    { id: "b", type: "chart", title: "Chart", sourceSheetId: "a" },
  ]);
  assert.equal(blocks.length, 2);
  assert.notEqual(blocks[0].id, "a");
  assert.equal(blocks[1].sourceSheetId, idMap.get("a"));
  assert.equal(idMap.get("a"), blocks[0].id);
}

{
  const remapped = remapFormulaSheetTitles(
    "=SUM('Kalshi · Trades · Old'!Size)+SUMIF(Trades!Outcome,\"yes\",Trades!Size)",
    {
      "Kalshi · Trades · Old": "Kalshi · Trades · New",
      Trades: "Trades New",
    },
  );
  assert.equal(
    remapped,
    "=SUM('Kalshi · Trades · New'!Size)+SUMIF('Trades New'!Outcome,\"yes\",'Trades New'!Size)",
  );
  // Handwritten literal stays put.
  assert.equal(remapFormulaSheetTitles('="Jon Jones"', { Trades: "X" }), '="Jon Jones"');
}

{
  const oldBlocks = [
    xVenue({
      id: "old-k",
      title: "Kalshi · Trades · Alpha",
      table: "trades",
      integrationId: "kalshiLive",
      detail: { tradeVenue: "kalshi" },
    }),
  ];
  const newBlocks = [
    xVenue({
      id: "new-k",
      title: "Kalshi · Trades · Beta",
      table: "trades",
      integrationId: "kalshiLive",
      detail: { tradeVenue: "kalshi" },
    }),
  ];
  assert.deepEqual(buildMarketSheetTitleMap(oldBlocks, newBlocks), {
    "Kalshi · Trades · Alpha": "Kalshi · Trades · Beta",
  });

  const prepared = prepareCalculationSheetsForRerun({
    sourceBlocks: [
      ...oldBlocks,
      {
        type: "sheet",
        id: "calc",
        role: "calculation",
        title: "Function",
        x: 10,
        y: 10,
        w: 400,
        h: 200,
        cells: {
          "0,0": "=SUM('Kalshi · Trades · Alpha'!count_fp)",
          "0,1": "Usman",
        },
      },
    ],
    placedBlocks: newBlocks,
    makeId: () => "calc-new",
  });
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0].id, "calc-new");
  assert.equal(prepared[0].cells["0,0"], "=SUM('Kalshi · Trades · Beta'!count_fp)");
  assert.equal(prepared[0].cells["0,1"], "Usman");
  assert.ok(prepared[0].y > 0);
}

{
  // Informal Function sheet (formulas, no role) must still be cloned on Duplicate → Rerun.
  assert.equal(
    sheetLooksLikeFunctionOrCalculation({
      type: "sheet",
      title: "Function",
      cells: { "0,0": "=A1+1" },
    }),
    true,
  );
  const prepared = prepareCalculationSheetsForRerun({
    sourceBlocks: [
      {
        type: "sheet",
        id: "calc-loose",
        title: "Function",
        cells: { "0,0": "=A1+1" },
      },
    ],
    placedBlocks: [],
    makeId: () => "calc-loose-new",
  });
  assert.equal(prepared.length, 1);
  assert.equal(prepared[0].role, "calculation");
  assert.equal(prepared[0].id, "calc-loose-new");
  assert.equal(prepared[0].cells["0,0"], "=A1+1");
}

{
  const empty = summarizeTabBlocks([]);
  assert.equal(empty.canRerun, false);
  assert.ok(empty.rerunDisabledReason);
  assert.deepEqual(empty.lines, ["Empty tab (no blocks yet)"]);
}

{
  // Function parked mid-canvas (early remap) must tuck below Place content — no top gap.
  const tucked = tuckCalculationSheetsBelow([
    { id: "fn", type: "sheet", role: "calculation", title: "Function", x: 56, y: 1528, w: 720, h: 360 },
    { id: "stats", type: "sheet", title: "Kalshi · Market", x: 56, y: 88, w: 720, h: 200 },
    { id: "chart", type: "chart", source: "sheet-chart", sourceSheetId: "trades", x: 56, y: 320, w: 720, h: 280 },
    { id: "trades", type: "sheet", title: "Kalshi · Trades", table: "trades", x: 56, y: 620, w: 720, h: 520 },
  ]);
  assert.equal(tucked[tucked.length - 1].id, "fn");
  assert.ok(tucked[tucked.length - 1].y >= 620 + 520);
  assert.equal(
    tucked.find((block) => block.id === "stats")?.y,
    88,
    "Place stats keep their packed y",
  );
}

console.log("workspaceTabDuplicate.test.js ok");
