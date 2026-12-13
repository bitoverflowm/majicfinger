import assert from "node:assert/strict";
import { buildTradeLineOutcomeSeries } from "./sheetTradeLineNormalize.js";

{
  // Kalshi paired yes/no prices → two series, never one merged path.
  const series = buildTradeLineOutcomeSeries(
    [
      { created_time: 1, yes_price_dollars: 0.42, no_price_dollars: 0.58 },
      { created_time: 2, yes_price_dollars: 0.4, no_price_dollars: 0.6 },
    ],
    { integrationId: "kalshi", title: "Trades · KX" },
  );
  assert.equal(series.length, 2);
  assert.deepEqual(
    series.map((s) => s.key),
    ["yes", "no"],
  );
  assert.equal(series[0].trades[0].yes_price_dollars, 0.42);
  assert.equal(series[1].trades[0].yes_price_dollars, 0.58);
}

{
  // Polymarket outcome column → separate Yes / No series.
  const series = buildTradeLineOutcomeSeries(
    [
      { created_time: 1, outcome: "Yes", yes_price_dollars: 0.55 },
      { created_time: 2, outcome: "No", yes_price_dollars: 0.45 },
      { created_time: 3, outcome: "Yes", yes_price_dollars: 0.57 },
    ],
    { integrationId: "polymarket", title: "Trades · Heat" },
  );
  assert.equal(series.length, 2);
  assert.equal(series[0].label, "Yes");
  assert.equal(series[1].label, "No");
  assert.equal(series[0].trades.length, 2);
  assert.equal(series[1].trades.length, 1);
}

{
  // Single-outcome / yes-priced tape stays one series (not a Yes+No merge).
  const series = buildTradeLineOutcomeSeries(
    [
      { created_time: 1, yes_price_dollars: 0.33 },
      { created_time: 2, yes_price_dollars: 0.34 },
    ],
    { integrationId: "kalshi", title: "Trades · Solo" },
  );
  assert.equal(series.length, 1);
  assert.equal(series[0].trades.length, 2);
}
