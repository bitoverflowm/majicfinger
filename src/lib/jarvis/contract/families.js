/**
 * Capability families later workstreams implement. Names are stable IDs,
 * not a claim that executors exist yet.
 */
export const JARVIS_CAPABILITY_FAMILIES = Object.freeze([
  { id: "catalog", operations: ["list", "describe"] },
  { id: "research", operations: ["resolve_entity", "search_events", "search_markets", "list_markets", "rank_markets", "search_wallets"] },
  { id: "data", operations: ["estimate_query", "query", "integration_query", "materialize", "continue", "read_preview", "read_schema", "sample", "filter", "sort", "join", "aggregate", "transform", "derive", "export"] },
  { id: "datasets", operations: ["attach_live", "stop", "refresh"] },
  { id: "workspace", operations: ["create", "list", "open", "read", "rename", "duplicate"] },
  { id: "tabs", operations: ["create", "rename", "reorder", "remove"] },
  { id: "sheets", operations: ["create", "read", "mutate", "filter", "sort", "bucket", "derive", "formula"] },
  { id: "charts", operations: ["create", "read", "update_config", "update_style", "update_mapping", "update_text", "change_type", "resize", "move"] },
  { id: "text", operations: ["create", "update", "style"] },
  { id: "blocks", operations: ["move", "copy", "resize", "delete"] },
  { id: "terminal", operations: ["open", "read_state", "apply_controls"] },
  { id: "map", operations: ["set_view", "set_projection", "set_filters", "toggle_supported_layer"] },
  { id: "alerts", operations: ["create", "list", "update", "pause", "resume", "delete"] },
  { id: "publish", operations: ["preview", "publish", "unpublish", "configure_domain"] },
  { id: "exports", operations: ["preview", "create", "download"] },
  { id: "watch", operations: ["create", "list", "pause", "resume", "delete"] },
  { id: "pulse", operations: ["read_preferences", "write_preferences"] },
  { id: "tool", operations: ["discover"] },
]);

export function familyCapabilityIds() {
  return JARVIS_CAPABILITY_FAMILIES.flatMap((family) =>
    family.operations.map((operation) => `${family.id}.${operation}`),
  );
}
