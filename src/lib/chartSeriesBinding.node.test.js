import assert from "node:assert/strict";
import { cleanChartAnnotations } from "./chartAnnotations.js";
import { cleanChartDesign } from "./chartDesign.js";
import { cleanSavedChartDesign } from "./cleanChartDesign.js";
import { withChartOverlays } from "./chartOverlays.js";
import {
  annotationAnchor,
  chartOverlaySeriesId,
  chartSeriesId,
  listChartSeries,
  migrateLegacyAnnotationSeries,
  resolveAnnotationSeries,
} from "./chartSeriesBinding.js";

function model(rows, mapping, overlays = []) {
  return {
    def: { id: "line" },
    mapping,
    rows: rows.map((cells, index) => ({ cells, index })),
    overlays,
    options: {},
    titleOf: (index) => ["Created time", "Yes Price Dollars", "No Price Dollars"][index] || `Column ${index + 1}`,
    labelOf: (row) => String(row.cells[mapping.x] ?? ""),
    valueOf: (row, index) => {
      const n = Number(row.cells[index]);
      return Number.isFinite(n) ? n : null;
    },
  };
}

const rows = [
  ["2026-12-30T10:00:00.000Z", "0.41", "0.59"],
  ["2026-12-30T11:00:00.000Z", "0.52", "0.48"],
  ["2026-12-30T12:00:00.000Z", "0.48", "0.52"],
];

const single = model(rows, { x: 0, y: [1] });
const multi = model(rows, { x: 0, y: [1, 2] }, [{ id: "bars", kind: "bar", y: 2 }]);

assert.equal(chartSeriesId(1), "y-1");
assert.equal(chartOverlaySeriesId("bars"), "overlay-bars");
assert.deepEqual(listChartSeries(single).map((item) => item.id), ["y-1"]);
assert.deepEqual(listChartSeries(multi).map((item) => item.id), ["y-1", "y-2", "overlay-bars"]);
assert.equal(listChartSeries(multi)[0].dataKey, "y-1");

const legacySingle = resolveAnnotationSeries({ id: "a", x: rows[0][0] }, listChartSeries(single));
assert.equal(legacySingle.status, "legacy");
assert.equal(legacySingle.series.id, "y-1");

const legacyMulti = resolveAnnotationSeries({ id: "a", x: rows[0][0] }, listChartSeries(multi));
assert.equal(legacyMulti.status, "needs-selection");
assert.equal(legacyMulti.series, null);

const bound = resolveAnnotationSeries({ id: "a", seriesId: "y-2", x: rows[1][0] }, listChartSeries(multi));
assert.equal(bound.status, "bound");
assert.equal(bound.series.id, "y-2");

const missing = resolveAnnotationSeries({ id: "a", seriesId: "y-9", x: rows[1][0] }, listChartSeries(multi));
assert.equal(missing.status, "missing");
assert.equal(missing.series, null);

const onNo = annotationAnchor({ id: "a", seriesId: "y-2", sourceId: "s", x: rows[1][0] }, multi);
assert.equal(onNo.matched, true);
assert.equal(onNo.seriesId, "y-2");
assert.equal(onNo.value, 0.48);
assert.equal(onNo.fraction, 0.5);

const outOfRange = annotationAnchor({ id: "a", seriesId: "y-1", sourceId: "s", x: "2099-01-01T00:00:00.000Z" }, single);
assert.equal(outOfRange.matched, false);
assert.equal(outOfRange.status, "out-of-range");

const missingAnchor = annotationAnchor({ id: "a", seriesId: "y-9", sourceId: "s", x: rows[0][0] }, multi);
assert.equal(missingAnchor.matched, false);
assert.equal(missingAnchor.status, "missing");

const ambiguous = annotationAnchor({ id: "a", sourceId: "s", x: rows[0][0] }, multi);
assert.equal(ambiguous.matched, false);
assert.equal(ambiguous.status, "needs-selection");

const migrated = migrateLegacyAnnotationSeries([{ id: "a", x: rows[0][0] }], listChartSeries(single));
assert.equal(migrated.changed, true);
assert.equal(migrated.annotations[0].seriesId, "y-1");
assert.equal(migrateLegacyAnnotationSeries([{ id: "a", x: rows[0][0] }], listChartSeries(multi)).changed, false);

const savedItems = cleanChartAnnotations([
  { id: "a1", sourceId: "sheet", seriesId: "y-2", x: rows[0][0], label: "No" },
]);
assert.equal(savedItems[0].seriesId, "y-2");

const design = withChartOverlays({ type: "line", style: "default", mapping: { x: 0, y: [1, 2] }, options: {} }, [
  { id: "ann", kind: "annotation", marker: "avatar", placement: "align", legend: true, columns: [2], legendColumns: [2], seriesId: "y-2", items: savedItems },
]);
assert.equal(cleanChartDesign(design).options.annotations[0].seriesId, "y-2");
assert.equal(cleanSavedChartDesign(design).options.overlays[0].seriesId, "y-2");
assert.equal(cleanSavedChartDesign(design).options.annotations[0].seriesId, "y-2");

const recolored = listChartSeries({ ...multi, options: { color: "#22c55e", color2: "#22c55e" } });
assert.deepEqual(recolored.map((item) => item.id), ["y-1", "y-2", "overlay-bars"]);

console.log("chartSeriesBinding.node.test.js ok");
