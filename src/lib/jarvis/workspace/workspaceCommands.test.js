import test from "node:test";
import assert from "node:assert/strict";
import { latestRevision, run, seedWorkspace } from "./testHelpers.js";
import { createMemoryWorkspaceStore } from "./store.js";
import { CHART_EXPORT_FORMATS, SHEET_EXPORT_FORMATS } from "./exports.js";
import { extractFormatIds } from "../parity/parseSource.js";
import { readRepoFile } from "../parity/repo.js";

test("server export format ids match the product client format lists", () => {
  assert.deepEqual(
    [...SHEET_EXPORT_FORMATS],
    extractFormatIds(readRepoFile("src/components/dashboardComposer/blockExport.js"), "SHEET_EXPORT_FORMATS"),
  );
  assert.deepEqual(
    [...CHART_EXPORT_FORMATS],
    extractFormatIds(readRepoFile("src/components/dashboardComposer/chartMotionExport.js"), "CHART_EXPORT_FORMATS"),
  );
});

test("workspace, tabs, text, blocks, layout, sheet formula, filter, and export work on real rows", async () => {
  const { store, projectId, sheetId } = await seedWorkspace();

  const renamed = await run(store, "workspace.rename", { name: "Live book" }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(renamed.status, "success");

  const tab = await run(store, "tabs.create", { name: "Charts", margins: { left: 16, right: 16, top: 24, bottom: 40 } }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(tab.status, "success", tab.explanation);

  const layout = await run(store, "layout.set_margins", { tabId: tab.data.tab.id, margins: { left: 20, right: 20, top: 32, bottom: 48 } }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(layout.status, "success", layout.explanation);

  const text = await run(store, "text.create", { body: "Notes from the fixture sheet" }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(text.status, "success");
  const xss = await run(store, "text.update", { blockId: text.data.blockId, body: "<script>alert(1)</script>Safe" }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(xss.status, "success");
  assert.equal(xss.data.body.includes("<script>"), false);

  const moved = await run(store, "blocks.move", { blockId: text.data.blockId, x: 80, y: 120 }, { projectId, expectedRevision: await latestRevision(store, projectId) });
  assert.equal(moved.status, "success");

  const formula = await run(
    store,
    "sheets.formula",
    { sheetId, columnId: "close", row: 0, formula: "=1+2" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(formula.status, "success", formula.explanation);
  assert.equal(formula.data.value, 3);

  const filtered = await run(
    store,
    "sheets.filter",
    { sheetId, columnId: "category", op: "eq", value: "Alpha" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(filtered.status, "success", filtered.explanation);
  assert.equal(filtered.data.rowCount, 2);

  const exported = await run(
    store,
    "exports.create",
    { sheetId, format: "csv" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(exported.status, "success", exported.explanation);
  assert.equal(exported.data.rowCount, 3);
  assert.equal(exported.data.fileCreated, false);
  const download = await run(store, "exports.download", { exportId: exported.data.exportId }, { projectId });
  assert.equal(download.status, "success");
  assert.match(download.data.payload.body, /Alpha/);

  const styled = await run(
    store,
    "text.style",
    { blockId: text.data.blockId, textAlign: "center", bold: true, fontSize: "xl", fontFamily: "serif", color: "#112233" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(styled.status, "success", styled.explanation);
  assert.equal(styled.data.textTheme.textAlign, "center");
  assert.equal(styled.data.textTheme.fontFamily, "serif");
  const unsafe = await run(
    store,
    "text.style",
    { blockId: text.data.blockId, color: "javascript:alert(1)" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(unsafe.status, "error");
  const kept = Object.values((await store.get(projectId)).document.blocks).flat().find((block) => block.id === text.data.blockId);
  assert.equal(kept.textTheme.textAlign, "center");
  assert.equal(kept.textTheme.color, "#112233");

  const xlsx = await run(
    store,
    "exports.create",
    { sheetId, format: "xlsx" },
    { projectId, expectedRevision: await latestRevision(store, projectId) },
  );
  assert.equal(xlsx.status, "partial", xlsx.explanation);
  assert.equal(xlsx.data.fileCreated, false);
  assert.equal(xlsx.data.clientCommand.type, "ui.intent");
  assert.match(xlsx.explanation, /No file was created/);
});

test("canonical publish preserves password fields unless the command changes them", async () => {
  const { store, projectId } = await seedWorkspace();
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

  const preview = await run(store, "publish.preview", { title: "Updated title" }, { projectId });
  assert.equal(preview.status, "success", preview.explanation);
  assert.equal(preview.data.preview.passwordOn, true);
  assert.equal(preview.data.preservesPassword, true);

  const published = await run(
    store,
    "publish.publish",
    { title: "Updated title" },
    { projectId, confirmationToken: "confirm-publish-1" },
  );
  assert.equal(published.status, "success", published.explanation);
  const saved = await store.getPublication(projectId);
  assert.equal(saved.password_on, true);
  assert.equal(saved.password_hash, "secret-hash");
  assert.equal(saved.seo_title, "SEO stays");
  assert.equal(saved.title, "Updated title");
});

test("publish without confirmation is refused", async () => {
  const { store, projectId } = await seedWorkspace();
  const result = await run(store, "publish.publish", { title: "Nope" }, { projectId });
  assert.equal(result.status, "needs_confirmation");
});

test("custom domain configure stays unavailable", async () => {
  const store = createMemoryWorkspaceStore();
  const created = await run(store, "workspace.create", { projectId: "fixture-project-1", name: "X" }, { projectId: "fixture-project-1" });
  const result = await run(store, "publish.configure_domain", { host: "example.com" }, { projectId: created.data.projectId });
  assert.equal(result.status, "unavailable");
});
