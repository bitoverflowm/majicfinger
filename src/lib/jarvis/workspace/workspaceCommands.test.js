import test from "node:test";
import assert from "node:assert/strict";
import { latestRevision, run, seedWorkspace } from "./testHelpers.js";
import { createMemoryWorkspaceStore } from "./store.js";

test("workspace, tabs, text, blocks, layout, sheet formula, filter, and export work on real rows", () => {
  const { store, projectId, sheetId } = seedWorkspace();

  const renamed = run(store, "workspace.rename", { name: "Live book" }, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(renamed.status, "success");

  const tab = run(store, "tabs.create", { name: "Charts", margins: { left: 16, right: 16, top: 24, bottom: 40 } }, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(tab.status, "success", tab.explanation);

  const layout = run(store, "layout.set_margins", { tabId: tab.data.tab.id, margins: { left: 20, right: 20, top: 32, bottom: 48 } }, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(layout.status, "success", layout.explanation);

  const text = run(store, "text.create", { body: "Notes from the fixture sheet" }, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(text.status, "success");
  const xss = run(store, "text.update", { blockId: text.data.blockId, body: "<script>alert(1)</script>Safe" }, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(xss.status, "success");
  assert.equal(xss.data.body.includes("<script>"), false);

  const moved = run(store, "blocks.move", { blockId: text.data.blockId, x: 80, y: 120 }, { projectId, expectedRevision: latestRevision(store, projectId) });
  assert.equal(moved.status, "success");

  const formula = run(
    store,
    "sheets.formula",
    { sheetId, columnId: "close", row: 0, formula: "=1+2" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(formula.status, "success", formula.explanation);
  assert.equal(formula.data.value, 3);

  const filtered = run(
    store,
    "sheets.filter",
    { sheetId, columnId: "category", op: "eq", value: "Alpha" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(filtered.status, "success", filtered.explanation);
  assert.equal(filtered.data.rowCount, 2);

  const exported = run(
    store,
    "exports.create",
    { sheetId, format: "csv" },
    { projectId, expectedRevision: latestRevision(store, projectId) },
  );
  assert.equal(exported.status, "success", exported.explanation);
  assert.equal(exported.data.rowCount, 3);
  const download = run(store, "exports.download", { exportId: exported.data.exportId }, { projectId });
  assert.equal(download.status, "success");
  assert.match(download.data.payload.body, /Alpha/);
});

test("canonical publish preserves password fields unless the command changes them", () => {
  const { store, projectId } = seedWorkspace();
  store.setPublication(projectId, {
    project_id: projectId,
    slug: "research",
    published: true,
    mode: "live",
    visibility: "unlisted",
    tabs: ["welcome"],
    title: "Research",
    description: "Kept",
    seo_title: "SEO stays",
    seo_description: "Desc stays",
    keywords: ["alpha"],
    labels: ["keep"],
    category: "Crypto",
    password_on: true,
    password_hash: "secret-hash",
  });

  const preview = run(store, "publish.preview", { title: "Updated title" }, { projectId });
  assert.equal(preview.status, "success", preview.explanation);
  assert.equal(preview.data.preview.passwordOn, true);
  assert.equal(preview.data.preservesPassword, true);

  const published = run(
    store,
    "publish.publish",
    { title: "Updated title" },
    { projectId, confirmationToken: "confirm-publish-1" },
  );
  assert.equal(published.status, "success", published.explanation);
  const saved = store.getPublication(projectId);
  assert.equal(saved.password_on, true);
  assert.equal(saved.password_hash, "secret-hash");
  assert.equal(saved.seo_title, "SEO stays");
  assert.equal(saved.title, "Updated title");
});

test("publish without confirmation is refused", () => {
  const { store, projectId } = seedWorkspace();
  const result = run(store, "publish.publish", { title: "Nope" }, { projectId });
  assert.equal(result.status, "needs_confirmation");
});

test("custom domain configure stays unavailable", () => {
  const store = createMemoryWorkspaceStore();
  const created = run(store, "workspace.create", { projectId: "fixture-project-1", name: "X" }, { projectId: "fixture-project-1" });
  const result = run(store, "publish.configure_domain", { host: "example.com" }, { projectId: created.data.projectId });
  assert.equal(result.status, "unavailable");
});
