import test from "node:test";
import assert from "node:assert/strict";
import { chartOptions, getChartType } from "@/lib/chartDesign";
import { textFormatKey } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { listChartCommandControls, listChartTextControls, listChartTypes } from "./chartCatalog.js";
import { optionSpec } from "./chartCatalog.js";
import { latestRevision, run, seedWorkspace } from "./testHelpers.js";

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
  assert.equal(types.length, 19);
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
