import assert from "node:assert/strict";
import test from "node:test";

import {
  filterWidgetsForFastTrackJoins,
  widgetTypesForFastTrackJoins,
} from "./kalshiVsPolymarketFastTrackJoins.js";

test("widgetTypesForFastTrackJoins maps trades + orderbook", () => {
  const types = widgetTypesForFastTrackJoins(["trades", "orderbook"]);
  assert.ok(types);
  assert.equal(types.has("stats"), true);
  assert.equal(types.has("summary"), true);
  assert.equal(types.has("liveline"), true);
  assert.equal(types.has("trades"), true);
  assert.equal(types.has("orderbook"), true);
  assert.equal(types.has("depth"), true);
});

test("filterWidgetsForFastTrackJoins keeps matching widgets", () => {
  const widgets = [
    { id: "liveline", type: "liveline" },
    { id: "stats", type: "stats" },
    { id: "summary", type: "summary" },
    { id: "orderbook", type: "orderbook" },
    { id: "holders", type: "holders" },
  ];
  const next = filterWidgetsForFastTrackJoins(widgets, ["getTradesByMarket"]);
  assert.ok(next);
  assert.deepEqual(
    next.map((row) => row.type),
    ["liveline", "stats", "summary"],
  );
});

test("empty joins keep defaults (null filter)", () => {
  assert.equal(widgetTypesForFastTrackJoins([]), null);
  assert.equal(filterWidgetsForFastTrackJoins([{ type: "stats" }], []), null);
});
