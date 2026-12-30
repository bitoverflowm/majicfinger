/**
 * Server-only model credentials. Never expose these through NEXT_PUBLIC_*.
 */
export function resolveJarvisServerApiKey(env = process.env) {
  const primary = String(env?.JARVIS_LLM_API_KEY || "").trim();
  if (primary) return { key: primary, source: "JARVIS_LLM_API_KEY" };
  const fallback = String(env?.OPENAI_API_KEY || "").trim();
  if (fallback) return { key: fallback, source: "OPENAI_API_KEY" };
  return { key: "", source: null };
}

export function jarvisVoiceModel(env = process.env) {
  return String(env?.JARVIS_REALTIME_MODEL || "gpt-realtime-2.1").trim();
}

export function jarvisTranscribeModel(env = process.env) {
  return String(env?.JARVIS_TRANSCRIBE_MODEL || "gpt-live-transcribe").trim();
}

export function jarvisTtsModel(env = process.env) {
  return String(env?.JARVIS_TTS_MODEL || "gpt-4o-mini-tts").trim();
}

export function assertNoPublicSecret(env = process.env) {
  const leaked = Object.keys(env || {}).filter(
    (name) =>
      name.startsWith("NEXT_PUBLIC_") &&
      /(KEY|SECRET|TOKEN|PASSWORD)/i.test(name),
  );
  return leaked;
}
