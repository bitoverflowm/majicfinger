/**
 * Empty-state commands come from checkpoint capability availability.
 * No demo market data or fabricated research results.
 */
export const JARVIS_EMPTY_SUGGESTIONS = Object.freeze([
  {
    id: "discover",
    label: "What can you do with this chart?",
    capabilityId: "tool.discover",
  },
  {
    id: "catalog",
    label: "List registered capability families",
    capabilityId: "catalog.list",
  },
  {
    id: "chart-text",
    label: "Can you edit this chart title?",
    capabilityId: "charts.update_text",
  },
]);
