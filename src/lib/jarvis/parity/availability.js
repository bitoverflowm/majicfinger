const AVAILABLE_PRODUCT_STATUSES = new Set(["product_present", "partial"]);
const EXEMPT_PRODUCT_STATUSES = new Set(["unavailable"]);

export function isAvailableProductControl(control) {
  return AVAILABLE_PRODUCT_STATUSES.has(control?.productStatus);
}

export function isPermissionGatedProductControl(control) {
  return control?.productStatus === "permission_gated";
}

/** Only genuinely unavailable product features may skip a working Jarvis executor. */
export function unavailableExemption(control) {
  if (!EXEMPT_PRODUCT_STATUSES.has(control?.productStatus)) return null;
  const reason = String(control?.unavailableReason || "").trim();
  if (!reason) return null;
  return {
    controlId: control.id,
    productStatus: control.productStatus,
    reason,
    source: control.source,
  };
}

export function capabilityIsWorking(record) {
  return Boolean(record && record.availability === "jarvis_wired" && record.executor);
}

const UI_KINDS = new Set([
  "shell",
  "terminal",
  "terminal_view",
  "holder_panel",
  "holder_feed",
  "holder_period",
  "holder_category",
  "holder_heatmap",
  "holder_flag",
  "market_explore_feed",
  "market_explore_category",
  "war_room_desk",
  "war_room_overlay",
  "social_signals_filter",
  "social_signals_overlay",
]);

export function isUiCommandControl(control, capability) {
  if (capability?.sideEffect === "view" || capability?.usageCategory === "ui") return true;
  if (!control) return false;
  return control.family === "terminal" || control.family === "map" || UI_KINDS.has(control.kind);
}
