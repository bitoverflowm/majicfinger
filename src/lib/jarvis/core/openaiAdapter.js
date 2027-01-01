import {
  providerAvailable,
  resolvePlannerModel,
  resolveProviderApiKey,
} from "./provider.js";
import { sanitizeModelText } from "./security.js";
import { stripNullArgs, toProviderParameters } from "./capabilitySchemas.js";

function modelDescription(tool) {
  const examples = Array.isArray(tool.examples) ? tool.examples.filter(Boolean) : [];
  const base = String(tool.description || "");
  if (!examples.length || /Examples:/i.test(base)) return base.slice(0, 1000);
  return `${base} Examples: ${examples.join("; ")}.`.slice(0, 1000);
}

function toOpenAiTools(tools) {
  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: modelDescription(tool),
      parameters: toProviderParameters(
        tool.parameters || { type: "object", properties: {}, additionalProperties: false },
      ),
      strict: true,
    },
  }));
}

export function parseToolArguments(raw) {
  if (raw == null || raw === "") return { ok: true, args: {} };
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return { ok: true, args: stripNullArgs(raw) };
  }
  if (typeof raw !== "string") {
    return { ok: false, args: null, error: "Tool arguments must be a JSON object." };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, args: null, error: "Tool arguments must be a JSON object." };
    }
    return { ok: true, args: stripNullArgs(parsed) };
  } catch {
    return { ok: false, args: null, error: "Tool arguments were not valid JSON." };
  }
}

function parseToolCalls(message, tools) {
  const byName = new Map(tools.map((tool) => [tool.name, tool.capabilityId]));
  return (message?.tool_calls || []).map((call) => {
    const parsed = parseToolArguments(call.function?.arguments);
    const name = call.function?.name || "";
    return {
      id: call.id,
      name,
      capabilityId: byName.get(name) || name.replace("_", "."),
      args: parsed.ok ? parsed.args : null,
      parseError: parsed.ok ? null : parsed.error,
      rawArguments: call.function?.arguments,
    };
  });
}

/**
 * OpenAI-compatible adapter. Uses Chat Completions function calling so the
 * existing openai client and JARVIS_LLM_BASE_URL providers keep working.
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
      let response;
      try {
        response = await openai.chat.completions.create(
          {
            model,
            temperature: 0.2,
            messages,
            tools: tools.length ? toOpenAiTools(tools) : undefined,
            tool_choice: tools.length ? "auto" : undefined,
          },
          signal ? { signal } : undefined,
        );
      } catch (err) {
        if (err?.usage) err.usage = normalizeUsage(err.usage);
        throw err;
      }
      const choice = response.choices?.[0]?.message || {};
      return {
        text: sanitizeModelText(choice.content || ""),
        toolCalls: parseToolCalls(choice, tools),
        assistantMessage: {
          role: "assistant",
          content: choice.content || null,
          tool_calls: choice.tool_calls || [],
        },
        usage: normalizeUsage(response.usage || {}),
        model: response.model || model,
      };
    },
  };
}

function normalizeUsage(usage = {}) {
  return {
    inputTokens: usage.prompt_tokens || usage.inputTokens || 0,
    outputTokens: usage.completion_tokens || usage.outputTokens || 0,
    cachedTokens: usage.prompt_tokens_details?.cached_tokens || usage.cachedTokens || 0,
    reasoningTokens: usage.completion_tokens_details?.reasoning_tokens || usage.reasoningTokens || 0,
  };
}

export { toOpenAiTools };
