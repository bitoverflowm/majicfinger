/**
 * Versioned development price schedule. Commercial retail rates come later.
 * Discovery stays explicitly zero. Weights match src/lib/mcp/config.js
 * MCP_CREDIT_COSTS so Jarvis and MCP share one logical meter. Core tests
 * copy the numbers instead of importing MCP config, which pulls Next site
 * helpers that Node's unit runner does not resolve.
 */
export const JARVIS_PRICE_SCHEDULE_VERSION = "dev-mcp-placeholder-1";

const MCP_PLACEHOLDER_COSTS = Object.freeze({
  orient: 1,
  sample: 8,
  analyze: 15,
  compose: 4,
  publish: 6,
  materialize_base: 80,
  materialize_per_1k_rows: 25,
});

export const JARVIS_PRICE_WEIGHTS = Object.freeze({
  orient: MCP_PLACEHOLDER_COSTS.orient,
  sample: MCP_PLACEHOLDER_COSTS.sample,
  analyze: MCP_PLACEHOLDER_COSTS.analyze,
  compose: MCP_PLACEHOLDER_COSTS.compose,
  publish: MCP_PLACEHOLDER_COSTS.publish,
  materialize: MCP_PLACEHOLDER_COSTS.materialize_base,
  export: MCP_PLACEHOLDER_COSTS.materialize_base,
  model: 2,
  voice: 3,
  watch: 1,
  ui: 0,
});

export function quoteCapabilityCredits(capability, { rows = 0, zeroPrice = false } = {}) {
  if (zeroPrice || capability?.usageCategory === "ui") return 0;
  if (capability?.id === "tool.discover" || capability?.id === "catalog.list") return 0;
  const category = String(capability?.usageCategory || "sample");
  if (category === "materialize" || category === "export") {
    const n = Math.max(0, Number(rows) || 0);
    return (
      MCP_PLACEHOLDER_COSTS.materialize_base +
      Math.ceil(n / 1000) * MCP_PLACEHOLDER_COSTS.materialize_per_1k_rows
    );
  }
  return JARVIS_PRICE_WEIGHTS[category] ?? JARVIS_PRICE_WEIGHTS.sample;
}

export function quoteModelUsageCredits(usage = {}, env = process.env) {
  const input = Math.max(0, Number(usage.inputTokens) || 0);
  const output = Math.max(0, Number(usage.outputTokens) || 0);
  const cached = Math.max(0, Number(usage.cachedTokens) || 0);
  const reasoning = Math.max(0, Number(usage.reasoningTokens) || 0);
  const billable = Math.max(0, input - cached) + output + reasoning;
  const perThousand = Number(env.JARVIS_MODEL_CREDITS_PER_1K_TOKENS);
  const rate = Number.isFinite(perThousand) && perThousand > 0 ? perThousand : 1;
  if (billable === 0) return quoteCapabilityCredits({ usageCategory: "model", id: "planner.turn" });
  return Math.max(1, Math.ceil((billable / 1000) * rate));
}
