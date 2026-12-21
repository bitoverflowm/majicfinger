import assert from "node:assert/strict";
import { isMarketCardSheet, presentationForRunSheet } from "@/lib/visualizations/sheetCharts";
import { buildRelatedMarketSummarySheet } from "./relatedMarketSummarySheet.js";

function test(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result
        .then(() => console.log(`ok ${name}`))
        .catch((err) => {
          console.error(`FAIL ${name}`);
          throw err;
        });
    }
    console.log(`ok ${name}`);
    return undefined;
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

await test("kalshi related place builds market-card summary sheet", async () => {
  const sheet = await buildRelatedMarketSummarySheet({
    venue: "kalshi",
    integrationId: "kalshiLive",
    pick: {
      id: "market:KXTEST-YES",
      kind: "market",
      ticker: "KXTEST-YES",
      title: "Will it happen?",
      yesSubtitle: "Yes",
      noSubtitle: "No",
      eventTicker: "KXTEST",
      status: "ready",
      rows: [
        {
          ticker: "KXTEST-YES",
          last_price_dollars: 0.55,
          yes_bid_dollars: 0.54,
          yes_ask_dollars: 0.56,
          volume: 1200,
          status: "active",
          yes_sub_title: "Yes",
          no_sub_title: "No",
          event_ticker: "KXTEST",
        },
      ],
    },
  });
  assert.ok(sheet);
  assert.equal(sheet.presentation, "market-card");
  assert.equal(sheet.table, "market-summary");
  assert.equal(sheet.pull.chartView, "market-summary");
  assert.equal(sheet.pull.venue, "kalshi");
  assert.equal(sheet.pull.ticker, "KXTEST-YES");
  assert.equal(sheet.integrationId, "kalshiLive");
  assert.equal(sheet.rows.length, 1);
  assert.equal(sheet.rows[0].ticker, "KXTEST-YES");
  assert.equal(isMarketCardSheet(sheet), true);
  assert.equal(presentationForRunSheet(sheet), "market-card");
  assert.match(sheet.title, /^Kalshi ·/);
});

await test("polymarket related place builds market-card summary sheet", async () => {
  const sheet = await buildRelatedMarketSummarySheet({
    venue: "polymarket",
    integrationId: "polymarket",
    pick: {
      id: "cond-1",
      kind: "market",
      conditionId: "0xabc",
      slug: "will-it-happen",
      title: "Will it happen?",
      eventId: "42",
      outcomes: ["Yes", "No"],
      tokenIds: ["1", "2"],
    },
  });
  assert.ok(sheet);
  assert.equal(sheet.presentation, "market-card");
  assert.equal(sheet.table, "market-summary");
  assert.equal(sheet.pull.venue, "polymarket");
  assert.equal(sheet.pull.conditionId, "0xabc");
  assert.equal(sheet.pull.slug, "will-it-happen");
  assert.equal(sheet.pull.eventId, "42");
  assert.equal(isMarketCardSheet(sheet), true);
  assert.match(sheet.title, /^Polymarket ·/);
});

await test("polymarket related place stamps FURIA primary for reload", async () => {
  const sheet = await buildRelatedMarketSummarySheet({
    venue: "polymarket",
    integrationId: "polymarket",
    pick: {
      id: "0xfuria",
      kind: "market",
      conditionId: "0xfuria-natus",
      slug: "furia-vs-natus",
      title: "Counter-Strike: FURIA vs Natus Vincere (BO3)",
      outcomes: ["FURIA", "Natus Vincere"],
      tokenIds: ["tok-furia", "tok-natus"],
      prices: [0.58, 0.42],
    },
  });
  assert.ok(sheet);
  assert.equal(sheet.rows[0].first_outcome, "FURIA");
  assert.equal(sheet.pull.outcome, "FURIA");
  assert.equal(sheet.pull.quoteOutcome, "FURIA");
  assert.equal(sheet.enrichment?.detail?.polyOutcome, "FURIA");
});

await test("empty pick yields null", async () => {
  assert.equal(await buildRelatedMarketSummarySheet({ venue: "kalshi", pick: null }), null);
});

console.log("relatedMarketSummarySheet.node.test.js: ok");
