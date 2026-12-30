/**
 * Deterministic planner provider for tests. It never calls a paid model.
 * When strictProtocol is true, each completion after a tool call must include
 * the original assistant tool_calls message and one tool result per call id.
 */

function protocolError(message) {
  const err = new Error(message);
  err.code = "MOCK_PROTOCOL";
  return err;
}

export function assertToolCallProtocol(messages = []) {
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (message?.role !== "assistant" || !Array.isArray(message.tool_calls) || !message.tool_calls.length) {
      continue;
    }
    const expected = message.tool_calls.map((call) => call.id);
    const seen = [];
    for (let j = i + 1; j < messages.length; j += 1) {
      const next = messages[j];
      if (next?.role === "assistant" && Array.isArray(next.tool_calls) && next.tool_calls.length) break;
      if (next?.role !== "tool") continue;
      if (!next.tool_call_id) {
        throw protocolError("Tool result is missing tool_call_id.");
      }
      seen.push(next.tool_call_id);
    }
    if (seen.length !== expected.length) {
      throw protocolError("Each tool call must have exactly one linked result before the next completion.");
    }
    for (let k = 0; k < expected.length; k += 1) {
      if (seen[k] !== expected[k]) {
        throw protocolError(`Tool result ${seen[k]} is not linked to ${expected[k]}.`);
      }
    }
  }
}

export function createStrictMockProvider({
  script = [],
  handler,
  strictProtocol = true,
} = {}) {
  let index = 0;
  const calls = [];

  return {
    id: "strict-mock",
    model: "strict-mock",
    calls,
    async complete({ messages = [], tools = [], signal } = {}) {
      if (signal?.aborted) {
        const err = new Error("Provider call aborted");
        err.code = "ABORTED";
        throw err;
      }
      if (strictProtocol) assertToolCallProtocol(messages);
      calls.push({
        messages: JSON.parse(JSON.stringify(messages)),
        tools: tools.map((tool) => ({
          name: tool.name,
          capabilityId: tool.capabilityId,
          parameters: tool.parameters,
        })),
      });

      const step = handler
        ? await handler({ messages, tools, index, calls })
        : script[index] || { text: "Done.", toolCalls: [] };
      index += 1;

      if (step?.throw) {
        const err = new Error(step.throw.message || "mock provider failure");
        err.code = step.throw.code || "MODEL_UNAVAILABLE";
        err.usage = step.usage;
        throw err;
      }

      const allowed = new Set(tools.map((tool) => tool.capabilityId || tool.name));
      const toolCalls = (step.toolCalls || []).map((call, callIndex) => ({
        id: call.id || `call_${index}_${callIndex}`,
        name: call.name,
        capabilityId: call.capabilityId,
        args: call.args,
        rawArguments: call.rawArguments,
        parseError: call.parseError || false,
      })).filter((call) => allowed.has(call.capabilityId) || allowed.has(call.name) || call.keepUnallowed);

      return {
        text: step.text || "",
        toolCalls,
        assistantMessage: {
          role: "assistant",
          content: step.text || null,
          tool_calls: toolCalls.map((call) => ({
            id: call.id,
            type: "function",
            function: {
              name: call.name || String(call.capabilityId || "").replace(".", "_"),
              arguments: call.rawArguments != null ? call.rawArguments : JSON.stringify(call.args ?? {}),
            },
          })),
        },
        usage: step.usage || { inputTokens: 12, outputTokens: 10, cachedTokens: 0, reasoningTokens: 0 },
        model: "strict-mock",
      };
    },
  };
}
