import { createHash } from "node:crypto";
import {
  jarvisTtsModel,
  jarvisTranscribeModel,
  jarvisVoiceModel,
  resolveJarvisServerApiKey,
} from "./keys.js";

function safetyId(userId) {
  return createHash("sha256").update(String(userId || "anon")).digest("hex").slice(0, 64);
}

export async function mintRealtimeClientSecret({ userId, conversationId, env = process.env }) {
  const { key } = resolveJarvisServerApiKey(env);
  if (!key) {
    return {
      available: false,
      reason: "voice_not_configured",
      textFallback: true,
    };
  }

  const model = jarvisVoiceModel(env);
  const transcribeModel = jarvisTranscribeModel(env);
  const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "OpenAI-Safety-Identifier": safetyId(userId),
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model,
        instructions:
          "You are the Lychee Jarvis voice front-end. Transcribe the user. Do not research, browse, or call tools. After the user finishes, wait. Spoken answers come from the backend planner, not from you.",
        tools: [],
        tool_choice: "none",
        audio: {
          input: {
            transcription: { model: transcribeModel },
            turn_detection: { type: "server_vad" },
          },
          output: { voice: "marin" },
        },
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      available: false,
      reason: "voice_session_failed",
      textFallback: true,
      status: response.status,
    };
  }

  const value = data?.value || data?.client_secret?.value || data?.client_secret;
  if (!value || typeof value !== "string") {
    return { available: false, reason: "missing_ephemeral_secret", textFallback: true };
  }

  return {
    available: true,
    mode: "realtime",
    model,
    conversationId: conversationId || null,
    clientSecret: value,
    expiresAt: data?.expires_at || data?.client_secret?.expires_at || null,
    toolsEnabled: false,
    planner: "backend",
    textFallback: true,
  };
}

export async function transcribeAudioBuffer({ buffer, mimeType, env = process.env }) {
  const { key } = resolveJarvisServerApiKey(env);
  if (!key) {
    return { ok: false, reason: "voice_not_configured" };
  }
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const form = new FormData();
  form.append(
    "file",
    new Blob([bytes], { type: mimeType || "audio/webm" }),
    "speech.webm",
  );
  form.append("model", env?.JARVIS_FILE_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { ok: false, reason: "transcribe_failed", status: response.status };
  }
  return {
    ok: true,
    text: String(data?.text || "").trim(),
    segmentId: data?.id || null,
  };
}

export async function synthesizeSpeech({ text, env = process.env }) {
  const { key } = resolveJarvisServerApiKey(env);
  if (!key) return { ok: false, reason: "voice_not_configured" };
  const input = String(text || "").trim().slice(0, 1200);
  if (!input) return { ok: false, reason: "empty" };

  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: jarvisTtsModel(env),
      voice: "alloy",
      input,
      format: "mp3",
    }),
  });
  if (!response.ok) {
    return { ok: false, reason: "tts_failed", status: response.status };
  }
  const arrayBuffer = await response.arrayBuffer();
  return { ok: true, mimeType: "audio/mpeg", buffer: Buffer.from(arrayBuffer) };
}
