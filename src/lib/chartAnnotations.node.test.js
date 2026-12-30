import assert from "node:assert/strict";
import {
  annotationKind,
  annotationsFromDraft,
  cleanChartAnnotations,
  placeAnnotations,
} from "./chartAnnotations.js";
import { cleanChartDesign } from "./chartDesign.js";
import { cleanSavedChartDesign } from "./cleanChartDesign.js";
import { cleanChartOverlays, overlayChoices, readChartOverlays, withChartOverlays } from "./chartOverlays.js";

const sheet = {
  id: "sheet-trades",
  tabId: "welcome",
  columns: [
    { id: "created_time", title: "Created time" },
    { id: "yes_price_dollars", title: "Yes Price Dollars" },
  ],
  rows: [
    ["2026-12-30T10:00:00.000Z", "0.41"],
    ["2026-12-30T11:00:00.000Z", "0.52"],
    ["2026-12-30T12:00:00.000Z", "0.48"],
  ],
};

const drafted = annotationsFromDraft({ mode: "rows", rows: [0, 2], xColumn: 0 }, sheet);
assert.equal(drafted.length, 2);
assert.equal(drafted[0].x, "2026-12-30T10:00:00.000Z");
assert.equal(drafted[1].x, "2026-12-30T12:00:00.000Z");
assert.equal(drafted[0].xColumn, 0);

const cleaned = cleanChartAnnotations(drafted);
assert.equal(cleaned.length, 2);
assert.equal(cleaned[0].xColumn, 0);

const line = placeAnnotations(cleaned, sheet.rows.map((row) => row[0]), "liveline");
assert.equal(line[0].kind, "pin");
assert.equal(line[0].matched, true);
assert.equal(line[0].fraction, 0);
assert.equal(line[1].fraction, 1);

const bars = placeAnnotations(cleaned, sheet.rows.map((row) => row[0]), "bar");
assert.equal(bars[0].kind, "bar");
assert.equal(annotationKind("bar"), "bar");
assert.ok(bars[0].fraction > 0 && bars[0].fraction < 0.5);
assert.ok(bars[1].fraction > 0.5);

const news = placeAnnotations(
  [{ id: "n1", sourceId: "news", x: "2026-12-30T11:00:00.000Z", label: "Headline" }],
  sheet.rows.map((row) => row[0]),
  "price",
);
assert.equal(news[0].matched, true);
assert.ok(Math.abs(news[0].fraction - 0.5) < 0.01);

const design = cleanChartDesign({
  type: "line",
  style: "default",
  mapping: {},
  options: { title: "Trades", annotations: drafted },
});
assert.equal(design.options.annotations.length, 2);

const saved = cleanSavedChartDesign({
  type: "bar",
  style: "default",
  mapping: {},
  options: { annotations: drafted },
});
assert.equal(saved.options.annotations.length, 2);
assert.equal(saved.options.annotations[0].xColumn, 0);
const valued = annotationsFromDraft({ mode: "rows", rows: [0], xColumn: 0, columns: [1] }, sheet);
assert.equal(valued[0].values.some((entry) => entry.value === "0.41"), true);

const overlayDesign = withChartOverlays({ type: "line", style: "default", mapping: {}, options: {} }, [
  { id: "ann", kind: "annotation", marker: "letter", placement: "drag", legend: true, columns: [1], legendColumns: [1], items: drafted },
  { id: "bars", kind: "bar", y: 1 },
]);
assert.equal(overlayDesign.options.overlays.length, 2);
assert.equal(overlayDesign.options.annotations.length, 2);
assert.equal(readChartOverlays(overlayDesign)[0].marker, "letter");
assert.equal(cleanChartOverlays(overlayDesign.options.overlays)[1].kind, "bar");
assert.deepEqual(overlayChoices("line").map((item) => item.id), ["annotation", "line", "area", "bar"]);
const cleanedOverlay = cleanChartDesign(overlayDesign);
assert.equal(cleanedOverlay.options.overlays.length, 2);
assert.equal(cleanSavedChartDesign(overlayDesign).options.overlays[1].y, 1);

console.log("chartAnnotations.node.test.js ok");
