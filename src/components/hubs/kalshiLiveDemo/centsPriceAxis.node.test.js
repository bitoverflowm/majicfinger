import assert from "node:assert/strict";
import { centsPriceAxis } from "./centsPriceAxis.js";

// Near ~1¢: zoom into a low band instead of 0–100.
{
  const axis = centsPriceAxis([1, 1.2, 0.8, 1.5]);
  assert.ok(axis.domain[1] <= 25, `expected tight hi, got ${axis.domain[1]}`);
  assert.equal(axis.domain[0], 0);
  assert.ok(axis.ticks.length >= 2);
  assert.ok(axis.ticks.every((t) => t >= 0 && t <= 100));
}

// Tight mid-range (e.g. 41–43¢) zooms around the cluster.
{
  const axis = centsPriceAxis([41, 42, 42.5, 43]);
  assert.ok(axis.domain[0] >= 30, `lo should lift off 0, got ${axis.domain[0]}`);
  assert.ok(axis.domain[1] <= 55, `hi should stay under 100, got ${axis.domain[1]}`);
  assert.ok(axis.domain[1] - axis.domain[0] < 40);
}

// Wide span still covers the data (may approach 0–100).
{
  const axis = centsPriceAxis([5, 50, 95]);
  assert.ok(axis.domain[0] <= 5);
  assert.ok(axis.domain[1] >= 95);
}

// Empty → full 0–100 fallback.
{
  const axis = centsPriceAxis([]);
  assert.deepEqual(axis.domain, [0, 100]);
  assert.deepEqual(axis.ticks, [0, 25, 50, 75, 100]);
}

console.log("centsPriceAxis.node.test.js: ok");
