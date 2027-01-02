import assert from "node:assert/strict";
import { describeSheet } from "./datasetDescriptor.js";
import { galleryEntries } from "./galleryCatalog.js";
import { GALLERY_SHEETS } from "./galleryFixtures.js";
import { PRESETS, resolveVisualization, savedChartViews } from "./presetRegistry.js";

const entries = galleryEntries();
const keys = new Set(entries.map((entry) => entry.registryKey));

for (const key of Object.keys(PRESETS)) {
  assert.equal(keys.has(key), true, `gallery is missing PRESETS key ${key}`);
  const sheet = GALLERY_SHEETS[key];
  assert.ok(sheet, `gallery fixture missing for ${key}`);
  const dataset = describeSheet(sheet);
  assert.ok(dataset, `describeSheet failed for ${key}`);
  const resolved = resolveVisualization(dataset, {
    columnIds: sheet.columns.map((column) => column.id),
    observations: sheet.records.length,
  });
  assert.equal(resolved.view, PRESETS[key].view, `${key} resolved to ${resolved.view}`);
}

for (const view of savedChartViews()) {
  assert.equal(
    entries.some((entry) => entry.view === view || entry.registryKey === view),
    true,
    `gallery is missing saved view ${view}`,
  );
}

assert.equal(entries.some((entry) => entry.id === "holder-heatmap"), true);
assert.equal(entries.some((entry) => entry.id === "market-summary"), true);
assert.equal(entries.some((entry) => entry.id === "data-sheet"), true);
