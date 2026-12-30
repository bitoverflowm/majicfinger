import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getFreeTextRowEditorClasses, getFreeTextRowEditorStyle } from "./dashboardFreeTextTheme.js";
import { sanitizeWorkspaceDashboard } from "./workspaceDashboardDocument.js";
import { editingRevisionConflict, expectedRevisionOf, readDocumentRevision, withDocumentRevision } from "./workspaceRevision.js";

const saved = sanitizeWorkspaceDashboard({
  name: "Notes",
  tabs: [{ id: "welcome", name: "Untitled 1" }],
  blocks: {
    welcome: [{
      id: "text-1",
      type: "text",
      body: "Saved heading",
      textVariant: "heading",
      textTheme: {
        textAlign: "center",
        bold: true,
        italic: true,
        underline: true,
        strikethrough: false,
        color: "#112233",
        fontSize: "xl",
        fontFamily: "serif",
      },
      x: 0,
      y: 0,
      w: 320,
      h: 88,
    }],
  },
});

const block = saved.blocks.welcome[0];
assert.equal(block.textVariant, "heading");
assert.equal(block.textTheme.textAlign, "center");
assert.equal(block.textTheme.fontFamily, "serif");
assert.equal(block.textTheme.color, "#112233");

const classes = getFreeTextRowEditorClasses(block);
assert.match(classes, /text-center/);
assert.match(classes, /italic/);
assert.match(classes, /underline/);
assert.match(classes, /font-serif/);
assert.match(classes, /font-bold/);

const style = getFreeTextRowEditorStyle(block);
assert.equal(style.color, "#112233");
assert.equal(style.fontSize, "1.875rem");

assert.equal(readDocumentRevision({}), 1);
assert.equal(withDocumentRevision({ name: "Legacy" }).document_revision, 1);
assert.equal(readDocumentRevision({ document_revision: 4 }), 4);
assert.equal(expectedRevisionOf({}), null);
assert.equal(expectedRevisionOf({ expected_revision: 3 }), 3);
assert.equal(editingRevisionConflict(true, null, 1), true);
assert.equal(editingRevisionConflict(true, 2, 3), true);
assert.equal(editingRevisionConflict(true, 1, 1), false);
assert.equal(editingRevisionConflict(false, null, 4), false);

const canvas = readFileSync(new URL("../components/dashboardComposer/workspaceCanvas.jsx", import.meta.url), "utf8");
assert.match(canvas, /getFreeTextRowEditorClasses\(formatted\)/);
assert.match(canvas, /getFreeTextRowEditorStyle\(formatted\)/);
assert.match(canvas, /expectedRevision: revisionRef\.current/);

console.log("workspace text theme render helpers ok");
