import assert from "node:assert/strict";
import {
  isCursorDesignModeSelectionActive,
  isCursorDesignToolingTarget,
  shouldIgnoreDialogEscapeDismiss,
  shouldIgnoreDialogOutsideDismiss,
} from "./dialogOutsideDismiss.js";

function test(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    throw err;
  }
}

function el(tag, attrs = {}) {
  const node = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    attrs: { ...attrs },
    parentElement: null,
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name);
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (matches(cur, selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
  };
  return node;
}

function matches(node, selector) {
  const parts = String(selector)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.some((part) => {
    if (part.startsWith("#")) {
      return node.attrs.id === part.slice(1);
    }
    if (part.startsWith("[") && part.endsWith("]")) {
      const body = part.slice(1, -1);
      const eq = body.indexOf("=");
      if (eq === -1) return node.hasAttribute(body);
      const name = body.slice(0, eq);
      const raw = body.slice(eq + 1).replace(/^["']|["']$/g, "");
      return node.getAttribute(name) === raw;
    }
    return false;
  });
}

test("backdrop click is not ignored (intentional dismiss)", () => {
  const overlay = el("div", { "data-dialog-overlay": "" });
  assert.equal(shouldIgnoreDialogOutsideDismiss({ target: overlay }), false);
});

test("child of backdrop is not ignored", () => {
  const overlay = el("div", { "data-dialog-overlay": "" });
  const child = el("div");
  child.parentElement = overlay;
  assert.equal(shouldIgnoreDialogOutsideDismiss({ target: child }), false);
});

test("Design Mode tooling target is ignored", () => {
  const host = el("div", { "data-cursor-root": "" });
  assert.equal(isCursorDesignToolingTarget(host), true);
  assert.equal(shouldIgnoreDialogOutsideDismiss({ target: host }), true);
});

test("stamped cursor element id is treated as tooling", () => {
  const stamped = el("h1", { "data-cursor-element-id": "cursor-el-1" });
  assert.equal(isCursorDesignToolingTarget(stamped), true);
  assert.equal(shouldIgnoreDialogOutsideDismiss({ target: stamped }), true);
});

test("foreign outside target (non-backdrop) is ignored", () => {
  const foreign = el("div", { id: "design-note-ui" });
  assert.equal(shouldIgnoreDialogOutsideDismiss({ target: foreign }), true);
});

test("alsoIgnore can force ignore even on backdrop", () => {
  const overlay = el("div", { "data-dialog-overlay": "" });
  assert.equal(
    shouldIgnoreDialogOutsideDismiss(
      { target: overlay },
      { alsoIgnore: () => true },
    ),
    true,
  );
});

test("Escape ignore follows Design Mode selection stamp", () => {
  const doc = {
    querySelector(sel) {
      if (sel === "[data-cursor-element-id]") return el("span", { "data-cursor-element-id": "cursor-el-1" });
      return null;
    },
  };
  assert.equal(isCursorDesignModeSelectionActive(doc), true);
  assert.equal(shouldIgnoreDialogEscapeDismiss(doc), true);
  assert.equal(
    shouldIgnoreDialogEscapeDismiss({ querySelector: () => null }),
    false,
  );
});

test("backdrop wins over stamped cursor attrs on the overlay node", () => {
  // Cursor browser may stamp addressing attrs onto many nodes, including overlay.
  const overlay = el("div", {
    "data-dialog-overlay": "",
    "data-cursor-ref": "x",
  });
  assert.equal(shouldIgnoreDialogOutsideDismiss({ target: overlay }), false);
});
