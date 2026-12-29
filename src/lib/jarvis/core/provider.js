/**
 * Provider-neutral planner interface. Adapters must not expose web search,
 * shell, code interpreter, exchange APIs, or arbitrary HTTP tools.
 */

export function createFixtureProvider({ script = [] } = {}) {
  let index = 0;
  return {
    id: "fixture",
    model: "fixture-deterministic",
    async complete({ tools = [], signal } = {}) {
      if (signal?.aborted) {
        const err = new Error("Provider call aborted");
        err.code = "ABORTED";
        throw err;
      }
      const step = script[index] || { text: "Done.", toolCalls: [] };
      index += 1;
      const allowed = new Set(tools.map((tool) => tool.capabilityId || tool.name));
      const toolCalls = (step.toolCalls || []).filter((call) =>
        allowed.has(call.capabilityId) || allowed.has(call.name),
      );
      return {
        text: step.text || "",
        toolCalls,
        usage: step.usage || { inputTokens: 8, outputTokens: 8, cachedTokens: 0 },
        model: "fixture-deterministic",
      };
    },
  };
}

export function resolvePlannerModel(env = process.env) {
  return (
    String(env.JARVIS_PLANNER_MODEL || "").trim() ||
    String(env.JARVIS_LLM_MODEL || "").trim() ||
    "gpt-4.1"
  );
}

export function resolveProviderApiKey(env = process.env) {
  return String(env.JARVIS_LLM_API_KEY || env.OPENAI_API_KEY || "").trim();
}

export function providerAvailable(env = process.env) {
  return Boolean(resolveProviderApiKey(env)) && env.JARVIS_LLM_DISABLED !== "1";
}
