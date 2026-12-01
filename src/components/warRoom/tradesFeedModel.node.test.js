import assert from "node:assert/strict";
import {
  WHALE_NOTIONAL_USD,
  annotateTradeIntents,
  mapKalshiTradeRow,
  mapPolymarketTradeRow,
  mergeSeedWithNoTrades,
  mergeSeedWithTrades,
  polymarketNoTradePoints,
  unwrapPolymarketTradeRows,
  yesChartPrice,
} from "./tradesFeedModel.ts";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

test("Kalshi maps book side + outcome (not PRINT)", () => {
  const row = mapKalshiTradeRow(
    {
      trade_id: "t1",
      yes_price_dollars: "0.46",
      count_fp: "100",
      taker_book_side: "bid",
      taker_outcome_side: "yes",
      taker_side: "yes",
      created_time: "2026-11-27T00:00:00Z",
      is_block_trade: false,
    },
    0,
    "KXTEST",
  );
  assert.equal(row?.action, "buy");
  assert.equal(row?.outcome, "yes");
  assert.equal(row?.fillPrice, 0.46);
  assert.equal(row?.big, false);
});

test("Kalshi block trade and large notional mark BIG", () => {
  const block = mapKalshiTradeRow(
    {
      trade_id: "t2",
      yes_price_dollars: "0.10",
      count_fp: "10",
      taker_book_side: "ask",
      taker_outcome_side: "no",
      created_time: "2026-11-27T00:00:00Z",
      is_block_trade: true,
    },
    0,
    "KXTEST",
  );
  assert.equal(block?.action, "sell");
  assert.equal(block?.outcome, "no");
  assert.equal(block?.big, true);
  assert.equal(block?.blockTrade, true);

  const whale = mapKalshiTradeRow(
    {
      trade_id: "t3",
      yes_price_dollars: "0.50",
      count_fp: String(WHALE_NOTIONAL_USD / 0.5),
      taker_book_side: "bid",
      taker_outcome_side: "yes",
      created_time: "2026-11-27T00:00:00Z",
    },
    0,
    "KXTEST",
  );
  assert.equal(whale?.big, true);
});

test("Polymarket unwraps v2 skipFlatten envelope and maps identity", () => {
  const rows = unwrapPolymarketTradeRows([
    {
      data: [
        {
          proxy_wallet: "0xabc",
          name: "honeli",
          pseudonym: "Watery-Confidentiality",
          side: "BUY",
          outcome: "No",
          price: 0.46,
          size: 200,
          timestamp: 1_700_000_000,
          transaction_hash: "0xhash",
        },
      ],
      pagination: {},
    },
  ]);
  assert.equal(rows.length, 1);
  const mapped = mapPolymarketTradeRow(rows[0], 0, "0xcond", null);
  assert.equal(mapped?.action, "buy");
  assert.equal(mapped?.outcome, "no");
  assert.equal(mapped?.traderLabel, "honeli");
  assert.equal(mapped?.price, Number((1 - 0.46).toFixed(6)));
  assert.equal(mapped?.fillPrice, 0.46);
});

test("Pedro-style YES 9¢ + NO 91¢ stay on separate chart series", () => {
  const yesTok = "yes-token";
  const yes = mapPolymarketTradeRow(
    {
      outcome: "Yes",
      price: 0.09,
      size: 24,
      timestamp: 1_700_000_100,
      token_id: yesTok,
      transaction_hash: "0xyes",
      side: "BUY",
    },
    0,
    "0xcond",
    yesTok,
  );
  const no = mapPolymarketTradeRow(
    {
      outcome: "No",
      price: 0.91,
      size: 11,
      timestamp: 1_700_000_200,
      token_id: "no-token",
      transaction_hash: "0xno",
      side: "BUY",
    },
    1,
    "0xcond",
    yesTok,
  );
  assert.equal(yes?.outcome, "yes");
  assert.equal(no?.outcome, "no");
  assert.equal(yes?.fillPrice, 0.09);
  assert.equal(no?.fillPrice, 0.91);
  assert.equal(yesChartPrice(yes), 0.09);
  assert.equal(yesChartPrice(no), 0.09);
  assert.equal(no?.price, 0.09);

  const seed = [{ time: 1_700_000_000, value: 0.1 }];
  const merged = mergeSeedWithTrades(seed, [yes, no], "polymarket");
  assert.deepEqual(
    merged.map((p) => p.value),
    [0.1, 0.09],
  );
  assert.ok(!merged.some((p) => p.value >= 0.9), "NO fill must not spike the YES line");

  const noLine = polymarketNoTradePoints([yes, no]);
  assert.equal(noLine.length, 1);
  assert.equal(noLine[0].value, 0.91);

  const noSeed = [
    { time: 1_700_000_000, value: 0.88 },
    { time: 1_700_000_050, value: 0.9 },
  ];
  const noMerged = mergeSeedWithNoTrades(noSeed, [yes, no]);
  assert.deepEqual(
    noMerged.map((p) => p.value),
    [0.88, 0.9, 0.91],
  );
  assert.ok(!noMerged.some((p) => p.value <= 0.1), "YES fill must not land on the NO line");
});

test("intent heuristics need traderId and real prior fills", () => {
  const annotated = annotateTradeIntents([
    {
      id: "1",
      price: 0.5,
      fillPrice: 0.5,
      action: "buy",
      outcome: "yes",
      traderId: "0x1",
      at: 3,
    },
    {
      id: "2",
      price: 0.5,
      fillPrice: 0.5,
      action: "buy",
      outcome: "yes",
      traderId: "0x1",
      at: 2,
    },
    {
      id: "3",
      price: 0.5,
      fillPrice: 0.5,
      action: "buy",
      outcome: "no",
      traderId: "0x1",
      at: 1,
    },
    {
      id: "4",
      price: 0.5,
      fillPrice: 0.5,
      action: "sell",
      outcome: "yes",
      traderId: "0x2",
      at: 0,
    },
    {
      id: "5",
      price: 0.5,
      fillPrice: 0.5,
      action: "buy",
      outcome: "yes",
      traderId: null,
      at: 0,
    },
  ]);
  assert.equal(annotated[0].intent, "loading_up");
  assert.equal(annotated[1].intent, "building_opposite");
  assert.equal(annotated[2].intent ?? null, null);
  assert.equal(annotated[3].intent, "offloading");
  assert.equal(annotated[4].intent ?? null, null);
});
