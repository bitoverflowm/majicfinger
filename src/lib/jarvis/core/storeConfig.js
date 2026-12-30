import { createMemoryStore } from "./stores/memory.js";
import { createFixtureProvider, providerAvailable } from "./provider.js";
import { createOpenAiCompatibleAdapter } from "./openaiAdapter.js";
import { createStrictMockProvider } from "./strictMockProvider.js";

function truthy(value) {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

export function isJarvisFixtureMode(env = process.env) {
  return truthy(env.JARVIS_FIXTURE_MODE) || String(env.JARVIS_CORE_STORE || "") === "memory";
}

export function mongoConfigured(env = process.env) {
  return Boolean(String(env.MONGODB_URI_DEV || env.MONGODB_URI || "").trim());
}

export async function loadJarvisCoreStore(env = process.env) {
  if (String(env.JARVIS_CORE_STORE || "") === "memory") {
    return createMemoryStore();
  }
  if (!mongoConfigured(env)) {
    const err = new Error(
      "Jarvis durable state requires MONGODB_URI or MONGODB_URI_DEV. Set JARVIS_CORE_STORE=memory only for isolated fixture tests.",
    );
    err.code = "STORE_UNAVAILABLE";
    throw err;
  }
  const { createMongoStore } = await import("./stores/mongo.js");
  return createMongoStore();
}

export function loadJarvisPlannerProvider({
  env = process.env,
  script,
  handler,
} = {}) {
  if (isJarvisFixtureMode(env) || env.JARVIS_LLM_DISABLED === "1") {
    if (handler || script) {
      return createStrictMockProvider({ script, handler });
    }
    return createFixtureProvider({
      script: script || [{ text: "Fixture planner is active. Discovery tools still work.", toolCalls: [] }],
    });
  }
  if (!providerAvailable(env)) {
    const err = new Error("Planner model is not configured. Set JARVIS_LLM_API_KEY or OPENAI_API_KEY.");
    err.code = "MODEL_UNAVAILABLE";
    throw err;
  }
  return createOpenAiCompatibleAdapter({ env });
}
