import test from "node:test";
import assert from "node:assert/strict";
import { chartOptions, getChartType } from "@/lib/chartDesign";
import { textFormatKey } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { listChartCommandControls, listChartTextControls, listChartTypes } from "./chartCatalog.js";
import { optionSpec } from "./chartCatalog.js";
import { fixtureActor, latestRevision, run, seedWorkspace } from "./testHelpers.js";

function sampleValue(type, key) {
  if (key === "sourceCaption") return "Source: fixture";
  if (key === "labelFontSize") return 18;
  if (key === "labelFontWeight") return "700";
  if (key === "labelFontStyle") return "italic";
  const spec = optionSpec(type, key);
  if (!spec && String(key).endsWith("Format")) {
    return { fontSize: 16, fontWeight: "600", fontStyle: "italic", fontFamily: "serif", underline: true };
  }
  if (!spec) return "x";
  if (spec.kind === "boolean") return !spec.default;
  if (spec.kind === "number") {
    if (spec.optional && spec.default === "") return spec.min ?? 1;
    const next = Number(spec.default) + (spec.step || 1);
    if (spec.max != null && next > spec.max) return spec.min ?? spec.default;
    return next;
  }
  if (spec.kind === "text") return `Set ${key}`;
  if (spec.kind === "color") return "#112233";
  if (spec.kind === "select") {
    const other = spec.choices.find((choice) => choice.value !== spec.default);
    return other ? other.value : spec.default;
  }
  if (spec.kind === "columns") return [0];
  return spec.default;
}

function mappingValue(field, columns) {
  const numeric = columns.findIndex((column) => column.type === "number");
  const date = columns.findIndex((column) => column.type === "date");
  const text = columns.findIndex((column) => column.type === "text" || column.type === "date");
  if (field.accepts === "number") return field.multi ? [numeric] : numeric;
  if (field.accepts === "date") return date;
  return text >= 0 ? text : 0;
}

test("command catalog covers every chart type, style, mapping field, option, and latest text control", async () => {
  const controls = listChartCommandControls();
  const types = listChartTypes();
  const text = listChartTextControls();
  assert.equal(types.length, 20);
  assert.ok(types.some((chart) => chart.id === "liveline"));
  for (const chart of types) {
    assert.ok(controls.some((item) => item.kind === "type" && item.type === chart.id), chart.id);
    for (const style of chart.styles) {
      assert.ok(controls.some((item) => item.kind === "style" && item.type === chart.id && item.key === style));
    }
    for (const field of chart.fields) {
      assert.ok(controls.some((item) => item.kind === "mapping" && item.type === chart.id && item.key === field.key));
    }
    for (const option of chartOptions(chart.id)) {
      assert.ok(controls.some((item) => item.kind === "option" && item.type === chart.id && item.key === option.key), `${chart.id}.${option.key}`);
    }
    for (const key of text.labelFormatKeys) {
      assert.ok(controls.some((item) => item.kind === "labelFormat" && item.type === chart.id && item.key === key));
    }
    for (const role of text.formatRoles) {
      assert.ok(controls.some((item) => item.kind === "textFormat" && item.type === chart.id && item.key === textFormatKey(role)));
    }
    assert.ok(controls.some((item) => item.kind === "text" && item.type === chart.id && item.key === "sourceCaption"));
    assert.ok(controls.some((item) => item.kind === "option" && item.type === chart.id && item.key === "annotations"));
    assert.ok(controls.some((item) => item.kind === "option" && item.type === chart.id && item.key === "overlays"));
  }
});

for (const chart of listChartTypes()) {
  test(`parameterized chart controls apply for ${chart.id}`, async () => {
    const { store, sheetId, projectId } = await seedWorkspace();
    const created = await run(
      store,
      "charts.create",
      { type: chart.id, sheetId, title: `${chart.label} fixture` },
      { projectId, expectedRevision: await latestRevision(store, projectId) },
    );
    assert.equal(created.status, "success", created.explanation);
    assert.equal(created.data.sample, false);
    assert.equal(created.data.chartDesign.type, chart.id);
    const chartId = created.data.chartId;

    for (const style of chart.styles) {
      const styled = await run(
        store,
        "charts.update_style",
        { chartId, style },
        { projectId, expectedRevision: await latestRevision(store, projectId) },
      );
      assert.equal(styled.status, "success", `${chart.id} style ${style}: ${styled.explanation}`);
      assert.equal(styled.data.chartDesign.style, style);
    }

    const liveType = getChartType(chart.id);
    for (const field of liveType.fields) {
      const mapped = await run(
        store,
        "charts.update_mapping",
        { chartId, field: field.key, value: mappingValue(field, [
          { type: "date" }, { type: "text" }, { type: "number" }, { type: "number" }, { type: "number" },
          { type: "number" }, { type: "number" }, { type: "number" }, { type: "number" }, { type: "text" },
          { type: "number" }, { type: "number" }, { type: "number" }, { type: "number" }, { type: "text" },
          { type: "number" }, { type: "number" }, { type: "text" }, { type: "text" },
        ]) },
        { projectId, expectedRevision: await latestRevision(store, projectId) },
      );
      assert.equal(mapped.status, "success", `${chart.id} mapping ${field.key}: ${mapped.explanation}`);
    }

    for (const option of chartOptions(chart.id)) {
      const before = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === chartId);
      const preservedTitle = before.chartDesign.options?.title;
      const preservedStyle = before.chartDesign.style;
      const patched = await run(
        store,
        "charts.update_config",
        { chartId, field: option.key, value: sampleValue(chart.id, option.key) },
        { projectId, expectedRevision: await latestRevision(store, projectId) },
      );
      assert.equal(patched.status, "success", `${chart.id}.${option.key}: ${patched.explanation}`);
      assert.equal(patched.data.chartDesign.style, preservedStyle);
      if (option.key !== "title") {
        assert.equal(patched.data.chartDesign.options.title, preservedTitle);
      } else {
        assert.equal(patched.data.chartDesign.options.title, sampleValue(chart.id, "title"));
      }
    }

    for (const key of ["sourceCaption", "labelFontSize", "labelFontWeight", "labelFontStyle"]) {
      const patched = await run(
        store,
        "charts.update_config",
        { chartId, field: key, value: sampleValue(chart.id, key) },
        { projectId, expectedRevision: await latestRevision(store, projectId) },
      );
      assert.equal(patched.status, "success", `${chart.id}.${key}: ${patched.explanation}`);
    }

    const textPatch = await run(
      store,
      "charts.update_text",
      { chartId, role: "title", text: "Exact title", format: { fontSize: 24, fontWeight: "700", fontStyle: "italic", fontFamily: "mono", underline: true } },
      { projectId, expectedRevision: await latestRevision(store, projectId) },
    );
    assert.equal(textPatch.status, "success", textPatch.explanation);
    assert.equal(textPatch.data.chartDesign.options.title, "Exact title");
    assert.match(String(textPatch.data.chartDesign.options.titleFormat), /24/);

    const read = await run(store, "charts.read", { chartId }, { projectId });
    assert.equal(read.status, "success");
    assert.equal(read.data.sample, false);
    assert.equal(read.data.chartDesign.options.title, "Exact title");
  });
}

test("real chart create refuses sample fallback when the sheet is empty", async () => {
  const { store, projectId } = await seedWorkspace();
  const empty = await run(
    store,
    "sheets.create",
    { title: "Empty" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId: empty.data.sheetId },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "no_data");
  assert.equal(created.errorCode, "CHART_NO_DATA");
});

test("arbitrary JSON patch and whole-design overwrite are rejected", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "bar", sheetId },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  const rejected = await run(
    store,
    "charts.update_config",
    { chartId: created.data.chartId, patch: [{ op: "replace", path: "/options/title", value: "Nope" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(rejected.status, "error");
  assert.equal(rejected.errorCode, "ARBITRARY_PATCH");
  const overwrite = await run(
    store,
    "charts.update_config",
    { chartId: created.data.chartId, design: { type: "bar", style: "default", mapping: {}, options: { title: "All" } } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(overwrite.errorCode, "ARBITRARY_PATCH");
});

test("charts.create binds a sheet by canonical dataset id and can make a liveline", async () => {
  const { store, projectId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "liveline", datasetId: "ds-fixture-1", title: "Live fixture" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  assert.equal(created.data.chartDesign.type, "liveline");
  assert.equal(created.data.datasetId, "ds-fixture-1");
  assert.equal(created.data.sample, false);
});

test("chart annotations and overlays persist from the bound sheet", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Annotated" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const annotated = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: { mode: "rows", rows: [0, 2], xColumn: 0 } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(annotated.status, "success", annotated.explanation);
  assert.equal(annotated.data.chartDesign.options.annotations.length, 2);
  assert.equal(annotated.data.chartDesign.options.annotations[0].sourceId, sheetId);
  const overlaid = await run(
    store,
    "charts.update_config",
    { chartId, field: "overlays", value: [{ kind: "bar", y: 2, sourceId: sheetId }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(overlaid.status, "success", overlaid.explanation);
  assert.ok((overlaid.data.chartDesign.options.overlays || []).some((item) => item.kind === "bar"));
  assert.equal(overlaid.data.chartDesign.options.annotations.length, 2);
});

test("bar chart color commands accept the product base-color label", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "bar", sheetId, title: "Same title" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const base = await run(
    store,
    "charts.update_style",
    { chartId, field: "base", value: "#2563eb" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(base.status, "success", base.explanation);
  assert.equal(base.data.chartDesign.options.color, "#2563eb");
  const series = await run(
    store,
    "charts.update_style",
    { chartId, field: "series", value: "#2563eb" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(series.status, "success", series.explanation);
  assert.equal(series.data.chartDesign.options.color, "#2563eb");
});

test("line chart mapping color recolors the series and keeps the annotation bound", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Binding proof" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const annotated = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: [{ x: "2026-01-02", y: 12, series: "Close", label: "Peak" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(annotated.status, "success", annotated.explanation);
  const seriesId = annotated.data.chartDesign.options.annotations[0].seriesId;
  const recolored = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "color", value: "#2563eb" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(recolored.status, "success", recolored.explanation);
  assert.equal(recolored.data.chartDesign.options.color, "#2563eb");
  assert.equal(recolored.data.chartDesign.options.annotations.length, 1);
  assert.equal(recolored.data.chartDesign.options.annotations[0].x, "2026-01-02");
  assert.equal(recolored.data.chartDesign.options.annotations[0].seriesId, seriesId);
  assert.equal(recolored.data.chartDesign.options.annotations[0].label, "Peak");
  const mapped = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "y", value: 5 },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(mapped.status, "success", mapped.explanation);
  assert.deepEqual(mapped.data.chartDesign.mapping.y, [5]);
});

test("grouped annotation accepts the plotted group name and keeps each series id", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Grouped annotations" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const mappedY = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "y", value: "close" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(mappedY.status, "success", mappedY.explanation);
  const mappedGroup = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "group", value: "group" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(mappedGroup.status, "success", mappedGroup.explanation);
  const annotated = await run(
    store,
    "charts.update_config",
    {
      chartId,
      field: "annotations",
      value: [
        { x: "2026-01-01", series: "A", label: "Group A" },
        { x: "2026-01-02", series: "B", label: "Group B" },
      ],
    },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(annotated.status, "success", annotated.explanation);
  const items = annotated.data.chartDesign.options.annotations;
  assert.equal(items.length, 2);
  assert.equal(items[0].seriesId, "y-5-g-A");
  assert.equal(items[0].x, "2026-01-01");
  assert.equal(items[1].seriesId, "y-5-g-B");
  assert.equal(items[1].x, "2026-01-02");
  const columnOnly = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: [{ x: "2026-01-01", series: "Close", label: "Column" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(columnOnly.status, "error");
});

test("adding one annotation keeps the annotation already on the chart", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Annotation add" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const peak = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: [{ x: "2026-01-02", series: "Close", label: "Peak" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(peak.status, "success", peak.explanation);
  const between = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: [{ x: "2026-01-06", series: "Close", label: "Between" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(between.status, "success", between.explanation);
  const items = between.data.chartDesign.options.annotations;
  assert.equal(items.length, 2);
  assert.equal(items[0].label, "Peak");
  assert.equal(items[0].x, "2026-01-02");
  assert.equal(items[1].label, "Between");
  assert.equal(items[1].x, "2026-01-06");
});

test("split series by a column is a mapping change, not a color patch", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Split series" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const split = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "series", value: "group" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(split.status, "success", split.explanation);
  assert.equal(split.data.chartDesign.mapping.group, 14);
  assert.equal(split.data.chartDesign.options.color, undefined);
  const recolor = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "color", value: "#2563eb" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(recolor.status, "success", recolor.explanation);
  assert.equal(recolor.data.chartDesign.options.color, "#2563eb");
  assert.equal(recolor.data.chartDesign.mapping.group, 14);
});

test("splitting series rebinds a row annotation and reports one that matches no row", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Split binding" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const peak = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: [{ x: "2026-01-02", series: "Close", label: "Peak" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(peak.status, "success", peak.explanation);
  const between = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: [{ x: "2026-01-06", series: "Close", label: "Between" }] },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(between.status, "success", between.explanation);
  assert.equal(between.data.chartDesign.options.annotations.length, 2);
  const split = await run(
    store,
    "charts.update_mapping",
    { chartId, field: "series", columnId: "group", mapping: { series: "group" } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(split.status, "success", split.explanation);
  assert.equal(split.data.chartDesign.mapping.group, 14);
  const items = split.data.chartDesign.options.annotations;
  assert.equal(items.length, 2);
  const rebound = items.find((item) => item.label === "Peak");
  const unmatched = items.find((item) => item.label === "Between");
  assert.match(rebound.seriesId, /^y-\d+-g-/);
  assert.equal(unmatched.seriesId, between.data.chartDesign.options.annotations.find((item) => item.label === "Between").seriesId);
  assert.match(split.explanation, /Rebound Peak/);
  assert.match(split.explanation, /Between at 2026-01-06/);
});

test("a chart save without a live client acknowledgment is partial", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Ack" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  const chartId = created.data.chartId;
  const disconnected = await run(
    store,
    "charts.update_text",
    { chartId, role: "title", text: "After disconnect" },
    {
      projectId,
      expectedRevision: await latestRevision(store, projectId),
      actor: fixtureActor({ clientId: "cli-disconnected" }),
    },
  );
  assert.equal(disconnected.status, "partial", disconnected.explanation);
  assert.equal(disconnected.data.clientApplied, false);
  const saved = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === chartId);
  assert.equal(saved.chartDesign.options.title, "After disconnect");
});

test("spoken annotation JSON binds the plotted series and timestamp", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Edit proof" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const annotated = await run(
    store,
    "charts.update_config",
    { chartId, field: "annotations", value: "[{\"x\":\"2026-01-02\",\"y\":12,\"series\":\"Close\",\"label\":\"Peak\"}]" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(annotated.status, "success", annotated.explanation);
  assert.equal(annotated.data.chartDesign.options.annotations.length, 1);
  assert.equal(annotated.data.chartDesign.options.annotations[0].x, "2026-01-02");
  assert.equal(annotated.data.chartDesign.options.annotations[0].label, "Peak");
  assert.equal(annotated.data.chartDesign.options.annotations[0].sourceId, sheetId);
  assert.match(String(annotated.data.chartDesign.options.annotations[0].seriesId), /^y-\d+$/);
});

test("spoken Y axis title and bold weight persist on the product text controls", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Edit proof" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(created.status, "success", created.explanation);
  const chartId = created.data.chartId;
  const titled = await run(
    store,
    "charts.update_text",
    { chartId, role: "title", format: { fontWeight: "bold", fontFamily: "serif", underline: true } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(titled.status, "success", titled.explanation);
  assert.match(String(titled.data.chartDesign.options.titleFormat), /"fontWeight":"700"/);
  assert.match(String(titled.data.chartDesign.options.titleFormat), /"fontFamily":"serif"/);
  assert.match(String(titled.data.chartDesign.options.titleFormat), /"underline":true/);
  const axis = await run(
    store,
    "charts.update_text",
    { chartId, role: "yAxis", text: "Price" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(axis.status, "success", axis.explanation);
  assert.equal(axis.data.chartDesign.options.yLabel, "Price");
});

test("chart title format accepts black, white, font family, and underline", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "bar", sheetId },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  const chartId = created.data.chartId;
  const black = await run(
    store,
    "charts.update_text",
    { chartId, role: "title", format: { color: "#000000", fontFamily: "serif", underline: true, fontSize: 16 } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(black.status, "success", black.explanation);
  assert.match(String(black.data.chartDesign.options.titleFormat), /#000000/);
  const white = await run(
    store,
    "charts.update_text",
    { chartId, role: "title", format: { color: "#ffffff", fontSize: 14 } },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(white.status, "success", white.explanation);
  assert.match(String(white.data.chartDesign.options.titleFormat), /#ffffff/);
  assert.match(String(white.data.chartDesign.options.titleFormat), /14/);
});
