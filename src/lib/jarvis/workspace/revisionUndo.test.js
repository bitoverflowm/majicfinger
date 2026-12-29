import test from "node:test";
import assert from "node:assert/strict";
import { latestRevision, run, seedWorkspace } from "./testHelpers.js";

test("stale expectedRevision reports conflict and leaves the document unchanged", () => {
  const { store, projectId, sheetId } = seedWorkspace();
  const before = store.get(projectId);
  const first = run(
    store,
    "sheets.mutate",
    { sheetId, title: "Renamed once" },
    { projectId, expectedRevision: before.revision },
  );
  assert.equal(first.status, "success");
  const conflict = run(
    store,
    "sheets.mutate",
    { sheetId, title: "Stale write" },
    { projectId, expectedRevision: before.revision },
  );
  assert.equal(conflict.status, "error");
  assert.equal(conflict.errorCode, "REVISION_CONFLICT");
  const after = store.get(projectId);
  assert.equal(after.revision, first.revision);
  const sheet = Object.values(after.document.blocks).flat().find((block) => block.id === sheetId);
  assert.equal(sheet.title, "Renamed once");
});

test("undo restores exactly the previous mutation", () => {
  const { store, projectId, sheetId } = seedWorkspace();
  const original = Object.values(store.get(projectId).document.blocks).flat().find((block) => block.id === sheetId).title;
  const renamed = run(
    store,
    "sheets.mutate",
    { sheetId, title: "After mutate" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(renamed.status, "success");
  const undone = run(
    store,
    "workspace.undo",
    {},
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(undone.status, "success", undone.explanation);
  const sheet = Object.values(store.get(projectId).document.blocks).flat().find((block) => block.id === sheetId);
  assert.equal(sheet.title, original);
});

test("chart title patch then undo restores the prior title and keeps other fields", () => {
  const { store, projectId, sheetId } = seedWorkspace();
  const created = run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Keep me" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  const chartId = created.data.chartId;
  const colored = run(
    store,
    "charts.update_config",
    { chartId, field: "color", value: "#112233" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(colored.status, "success", colored.explanation);
  const titled = run(
    store,
    "charts.update_text",
    { chartId, role: "title", text: "Temporary" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(titled.status, "success");
  const undone = run(store, "workspace.undo", {}, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(undone.status, "success");
  const chart = Object.values(store.get(projectId).document.blocks).flat().find((block) => block.id === chartId);
  assert.equal(chart.chartDesign.options.title, "Keep me");
  assert.equal(chart.chartDesign.options.color, "#112233");
});

test("idempotent retry does not apply the same mutation twice", () => {
  const { store, projectId } = seedWorkspace();
  const first = run(
    store,
    "tabs.create",
    { name: "Notes" },
    { projectId, expectedRevision: latestRevision(store, projectId), idempotencyKey: "idem-tabs-create-1", commandId: "cmd-tabs-create-1" },
  );
  assert.equal(first.status, "success");
  const retry = run(
    store,
    "tabs.create",
    { name: "Notes" },
    { projectId, expectedRevision: first.revision, idempotencyKey: "idem-tabs-create-1", commandId: "cmd-tabs-create-1" },
  );
  assert.equal(retry.status, "success");
  assert.equal(store.get(projectId).document.tabs.filter((tab) => tab.name === "Notes").length, 1);
});
