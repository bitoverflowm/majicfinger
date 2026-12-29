import {
  providerAvailable,
  resolvePlannerModel,
  resolveProviderApiKey,
} from "./provider.js";
import { sanitizeModelText } from "./security.js";

function toOpenAiTools(tools) {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters || { type: "object", properties: {}, additionalProperties: false },
      strict: true,
    },
  }));
}

function parseToolCalls(message, tools) {
  const byName = new Map(tools.map((tool) => [tool.name, tool.capabilityId]));
  return (message?.tool_calls || []).map((call) => {
    let args = {};
    try {
      args = JSON.parse(call.function?.arguments || "{}");
    } catch {
      args = {};
    }
    const name = call.function?.name || "";
    return {
      id: call.id,
      name,
      capabilityId: byName.get(name) || name.replace("_", "."),
      args,
    };
  });
}

/**
 * OpenAI-compatible adapter. Uses Chat Completions function calling so the
 * existing openai@4 client and JARVIS_LLM_BASE_URL providers keep working.
 * Responses API can be selected later without changing the planner contract.
 * Built-in web_search / code interpreter tools are never attached.
 */
export function createOpenAiCompatibleAdapter({
  env = process.env,
  clientFactory,
} = {}) {
  const model = resolvePlannerModel(env);
  let client = null;

  async function getClient() {
    if (client) return client;
    if (clientFactory) {
      client = await clientFactory();
      return client;
    }
    const { default: OpenAI } = await import("openai");
    client = new OpenAI({
      apiKey: resolveProviderApiKey(env),
      baseURL: env.JARVIS_LLM_BASE_URL || undefined,
      timeout: 30_000,
      maxRetries: 1,
    });
    return client;
  }

  return {
    id: "openai-compatible",
    model,
    available: providerAvailable(env),
    async complete({ messages, tools = [], signal }) {
      if (!providerAvailable(env) && !clientFactory) {
        const err = new Error("Planner model is not configured");
        err.code = "MODEL_UNAVAILABLE";
        throw err;
      }
      const openai = await getClient();
      const response = await openai.chat.completions.create(
        {
          model,
          temperature: 0.2,
          messages,
          tools: tools.length ? toOpenAiTools(tools) : undefined,
          tool_choice: tools.length ? "auto" : undefined,
        },
        signal ? { signal } : undefined,
      );
      const choice = response.choices?.[0]?.message || {};
      const usage = response.usage || {};
      return {
        text: sanitizeModelText(choice.content || ""),
        toolCalls: parseToolCalls(choice, tools),
        usage: {
          inputTokens: usage.prompt_tokens || 0,
          outputTokens: usage.completion_tokens || 0,
          cachedTokens: usage.prompt_tokens_details?.cached_tokens || 0,
          reasoningTokens: usage.completion_tokens_details?.reasoning_tokens || 0,
        },
        model: response.model || model,
      };
    },
  };
}
