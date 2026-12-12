/**
 * Radix Dialog dismisses on any pointer/focus outside DialogContent.
 * Cursor / Grok Build Design Mode mounts selection chrome (and steals focus)
 * outside that content tree, so those events look like "outside" and close
 * modals mid-select.
 *
 * Policy for surfaces that opt in:
 * - Intentional backdrop click (`[data-dialog-overlay]`) → allow dismiss
 * - Design tooling / other non-backdrop outside (overlay host, focus steal) → ignore
 * - Escape while Design Mode has a selection stamp → ignore (Esc belongs to Design Mode)
 * - X / DialogClose is unaffected
 */

const DESIGN_TOOLING_SELECTOR = [
  "[data-cursor-element-id]",
  "[data-cursor-ref]",
  "[data-cursor-root]",
  "[data-cursor-design-mode]",
  "[data-design-mode]",
  "#cursor-design-mode",
].join(", ");

function isElementLike(target) {
  return Boolean(target && typeof target.closest === "function");
}

/** True when the event target is Design Mode / Cursor browser tooling chrome. */
export function isCursorDesignToolingTarget(target) {
  if (!isElementLike(target)) return false;
  return Boolean(target.closest(DESIGN_TOOLING_SELECTOR));
}

/**
 * Design Mode stamps `data-cursor-element-id` on the selected node while a
 * selection/note is active. Escape should clear that tooling first, not the modal.
 */
export function isCursorDesignModeSelectionActive(doc = typeof document !== "undefined" ? document : null) {
  if (!doc?.querySelector) return false;
  return Boolean(doc.querySelector("[data-cursor-element-id]"));
}

/**
 * @param {Event & { target?: EventTarget | null }} event
 * @param {{ alsoIgnore?: (event: Event) => boolean }} [options]
 * @returns {boolean} true → caller should `event.preventDefault()` to keep the dialog open
 */
export function shouldIgnoreDialogOutsideDismiss(event, options = {}) {
  if (typeof options.alsoIgnore === "function" && options.alsoIgnore(event)) {
    return true;
  }

  const target = event?.target;
  // Backdrop click is the intentional outside dismiss path.
  if (isElementLike(target) && target.closest("[data-dialog-overlay]")) {
    return false;
  }

  if (isCursorDesignToolingTarget(target)) return true;

  // Focus steals and foreign portals (Design Mode host, notes UI, etc.)
  return true;
}

/** @returns {boolean} true → caller should prevent Escape from closing the dialog */
export function shouldIgnoreDialogEscapeDismiss(doc = typeof document !== "undefined" ? document : null) {
  return isCursorDesignModeSelectionActive(doc);
}
