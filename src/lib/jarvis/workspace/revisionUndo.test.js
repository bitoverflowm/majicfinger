import test from "node:test";
import assert from "node:assert/strict";
import { latestRevision, run, seedWorkspace } from "./testHelpers.js";

test("stale expectedRevision reports conflict and leaves the document unchanged", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const before = await store.get(projectId);
  const first = await run(
    store,
    "sheets.mutate",
    { sheetId, title: "Renamed once" },
    { projectId, expectedRevision: before.revision },
  );
  assert.equal(first.status, "success");
  const conflict = await run(
    store,
    "sheets.mutate",
    { sheetId, title: "Stale write" },
    { projectId, expectedRevision: before.revision },
  );
  assert.equal(conflict.status, "error");
  assert.equal(conflict.errorCode, "REVISION_CONFLICT");
  const after = await store.get(projectId);
  assert.equal(after.revision, first.revision);
  const sheet = Object.values(after.document.blocks).flat().find((block) => block.id === sheetId);
  assert.equal(sheet.title, "Renamed once");
});

test("undo restores exactly the previous mutation", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const original = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === sheetId).title;
  const renamed = await run(
    store,
    "sheets.mutate",
    { sheetId, title: "After mutate" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(renamed.status, "success");
  const undone = await run(
    store,
    "workspace.undo",
    {},
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(undone.status, "success", undone.explanation);
  const sheet = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === sheetId);
  assert.equal(sheet.title, original);
});

test("chart title patch then undo restores the prior title and keeps other fields", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();
  const created = await run(
    store,
    "charts.create",
    { type: "line", sheetId, title: "Keep me" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  const chartId = created.data.chartId;
  const colored = await run(
    store,
    "charts.update_config",
    { chartId, field: "color", value: "#112233" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(colored.status, "success", colored.explanation);
  const titled = await run(
    store,
    "charts.update_text",
    { chartId, role: "title", text: "Temporary" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(titled.status, "success");
  const undone = await run(store, "workspace.undo", {}, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(undone.status, "success");
  const chart = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === chartId);
  assert.equal(chart.chartDesign.options.title, "Keep me");
  assert.equal(chart.chartDesign.options.color, "#112233");
});

test("idempotent retry does not apply the same mutation twice", async () => {
  const { store, projectId } = await seedWorkspace();
  const first = await run(
    store,
    "tabs.create",
    { name: "Notes" },
    { projectId, expectedRevision: await latestRevision(store, projectId), idempotencyKey: "idem-tabs-create-1", commandId: "cmd-tabs-create-1" },
  );
  assert.equal(first.status, "success");
  const retry = await run(
    store,
    "tabs.create",
    { name: "Notes" },
    { projectId, expectedRevision: first.revision, idempotencyKey: "idem-tabs-create-1", commandId: "cmd-tabs-create-1" },
  );
  assert.equal(retry.status, "success");
  assert.equal((await store.get(projectId)).document.tabs.filter((tab) => tab.name === "Notes").length, 1);
});
