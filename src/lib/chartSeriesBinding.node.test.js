import assert from "node:assert/strict";
import { cleanChartAnnotations } from "./chartAnnotations.js";
import { cleanChartDesign } from "./chartDesign.js";
import { cleanSavedChartDesign } from "./cleanChartDesign.js";
import { withChartOverlays } from "./chartOverlays.js";
import {
  annotationAnchor,
  chartOverlaySeriesId,
  chartPlotLabels,
  chartSeriesId,
  listChartSeries,
  migrateLegacyAnnotationSeries,
  resolveAnnotationSeries,
  seriesValueAt,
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
      if (row.cells[index] == null || row.cells[index] === "") return null;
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

const sparse = model([
  ["2026-12-30T10:00:00.000Z", "0.40", "0.60"],
  ["2026-12-30T12:00:00.000Z", "0.60", "0.40"],
], { x: 0, y: [1, 2] });
const between = annotationAnchor({ id: "mid", seriesId: "y-1", sourceId: "s", x: "2026-12-30T11:00:00.000Z" }, sparse);
assert.equal(between.matched, true);
assert.equal(between.id, "mid");
assert.equal(between.seriesId, "y-1");
assert.equal(between.value, null);
assert.equal(between.interpolated, true);
assert.ok(Math.abs(between.fraction - 0.5) < 1e-9);
assert.equal(seriesValueAt(sparse, listChartSeries(sparse)[0], "2026-12-30T11:00:00.000Z"), null);

const irregular = model([
  ["2026-12-30T10:00:00.000Z", "0.40", "0.60"],
  ["2026-12-30T10:30:00.000Z", "0.50", "0.50"],
  ["2026-12-30T12:00:00.000Z", "0.60", "0.40"],
], { x: 0, y: [1, 2] });
const irregularAnchor = annotationAnchor({ id: "irr", seriesId: "y-1", sourceId: "s", x: "2026-12-30T11:00:00.000Z" }, irregular);
assert.equal(irregularAnchor.matched, true);
assert.equal(irregularAnchor.seriesId, "y-1");
assert.ok(Math.abs(irregularAnchor.fraction - (0.5 + 0.5 / 3)) < 1e-9);

const identical = listChartSeries({ ...sparse, options: { color: "#22c55e", color2: "#22c55e" } });
assert.deepEqual(identical.map((item) => item.id), ["y-1", "y-2"]);
const identicalAnchor = annotationAnchor({ id: "same", seriesId: "y-2", sourceId: "s", x: "2026-12-30T11:00:00.000Z" }, { ...sparse, options: { color: "#22c55e", color2: "#22c55e" } });
assert.equal(identicalAnchor.matched, true);
assert.equal(identicalAnchor.seriesId, "y-2");

assert.notEqual(chartSeriesId(1, "A B"), chartSeriesId(1, "A_20B"));
assert.equal(chartSeriesId(1, "A B"), "y-1-g-A_20B");
assert.equal(chartSeriesId(1, "A_20B"), "y-1-g-A_5f20B");

const groupedOnly = model([
  ["2026-12-30T10:00:00.000Z", "0.40", "A_20B"],
  ["2026-12-30T12:00:00.000Z", "0.60", "A_20B"],
], { x: 0, y: [1], group: 2 });
const legacyGrouped = resolveAnnotationSeries({ id: "g", seriesId: "y-1-g-A_20B" }, listChartSeries(groupedOnly));
assert.equal(legacyGrouped.status, "bound");
assert.equal(legacyGrouped.series.id, "y-1-g-A_5f20B");
const migratedGrouped = migrateLegacyAnnotationSeries([{ id: "g", seriesId: "y-1-g-A_20B", x: "2026-12-30T10:00:00.000Z" }], listChartSeries(groupedOnly));
assert.equal(migratedGrouped.annotations[0].seriesId, "y-1-g-A_5f20B");

const groupedBoth = model([
  ["2026-12-30T10:00:00.000Z", "0.40", "A B"],
  ["2026-12-30T12:00:00.000Z", "0.60", "A_20B"],
], { x: 0, y: [1], group: 2 });
const currentGrouped = resolveAnnotationSeries({ id: "g", seriesId: "y-1-g-A_20B" }, listChartSeries(groupedBoth));
assert.equal(currentGrouped.status, "bound");
assert.equal(currentGrouped.series.id, "y-1-g-A_20B");
assert.equal(currentGrouped.series.group, "A B");
const rowGrouped = resolveAnnotationSeries(
  { id: "g", seriesId: "y-1-g-A_20B", rows: [1] },
  listChartSeries(groupedBoth),
  groupedBoth,
);
assert.equal(rowGrouped.status, "bound");
assert.equal(rowGrouped.series.id, "y-1-g-A_5f20B");
assert.equal(rowGrouped.series.group, "A_20B");
const migratedRow = migrateLegacyAnnotationSeries(
  [{ id: "g", seriesId: "y-1-g-A_20B", rows: [1], x: "2026-12-30T12:00:00.000Z" }],
  listChartSeries(groupedBoth),
  groupedBoth,
);
assert.equal(migratedRow.annotations[0].seriesId, "y-1-g-A_5f20B");

const groupedPlot = model([
  ["2026-01-01", "10", "A B"],
  ["2026-01-03", "24", "A B"],
  ["2026-01-10", "16", "A B"],
  ["2026-01-01", "12", "A_20B"],
  ["2026-01-03", "18", "A_20B"],
  ["2026-01-10", "16", "A_20B"],
], { x: 0, y: [1], group: 2 });
assert.deepEqual(chartPlotLabels(groupedPlot), ["2026-01-01", "2026-01-03", "2026-01-10"]);
const groupedPeak = annotationAnchor({
  id: "peak",
  seriesId: "y-1-g-A_5f20B",
  sourceId: "s",
  x: "2026-01-03",
  rows: [4],
}, groupedPlot);
assert.equal(groupedPeak.matched, true);
assert.equal(groupedPeak.seriesId, "y-1-g-A_5f20B");
assert.equal(groupedPeak.fraction, 0.5);
assert.equal(groupedPeak.value, 18);
const groupedSpace = annotationAnchor({
  id: "space",
  seriesId: "y-1-g-A_20B",
  sourceId: "s",
  x: "2026-01-03",
  rows: [1],
}, groupedPlot);
assert.equal(groupedSpace.matched, true);
assert.equal(groupedSpace.seriesId, "y-1-g-A_20B");
assert.equal(groupedSpace.series.group, "A B");
assert.equal(groupedSpace.fraction, 0.5);
assert.equal(groupedSpace.value, 24);
const groupedBetween = annotationAnchor({
  id: "between",
  seriesId: "y-1-g-A_20B",
  sourceId: "s",
  x: "2026-01-06",
}, groupedPlot);
assert.equal(groupedBetween.matched, true);
assert.equal(groupedBetween.seriesId, "y-1-g-A_20B");
assert.ok(groupedBetween.fraction > 0.5 && groupedBetween.fraction < 1);

const gapModel = model([
  ["2026-12-30T10:00:00.000Z", "0.40", "0.60"],
  ["2026-12-30T11:00:00.000Z", "", "0.50"],
  ["2026-12-30T12:00:00.000Z", "0.60", "0.40"],
], { x: 0, y: [1, 2] });
const gapAnchor = annotationAnchor({ id: "gap", seriesId: "y-1", sourceId: "s", x: "2026-12-30T11:30:00.000Z" }, gapModel);
assert.equal(gapAnchor.matched, false);
assert.equal(gapAnchor.status, "gap");

const reloaded = cleanSavedChartDesign(withChartOverlays({ type: "line", style: "default", mapping: { x: 0, y: [1, 2] }, options: {} }, [
  { id: "ann", kind: "annotation", marker: "avatar", placement: "align", legend: true, columns: [1], legendColumns: [1], seriesId: "y-1", items: cleanChartAnnotations([
    { id: "mid", sourceId: "sheet", seriesId: "y-1", x: "2026-12-30T11:00:00.000Z", label: "Mid" },
  ]) },
]));
assert.equal(reloaded.options.annotations[0].seriesId, "y-1");
assert.equal(reloaded.options.annotations[0].x, "2026-12-30T11:00:00.000Z");
const reloadedAnchor = annotationAnchor(reloaded.options.annotations[0], sparse);
assert.equal(reloadedAnchor.matched, true);
assert.equal(reloadedAnchor.seriesId, "y-1");

console.log("chartSeriesBinding.node.test.js ok");
