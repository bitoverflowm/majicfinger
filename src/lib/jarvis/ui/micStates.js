export const JARVIS_MIC_STATES = Object.freeze([
  "idle",
  "permission_requesting",
  "permission_denied",
  "connecting",
  "listening",
  "muted",
  "transcribing",
  "thinking",
  "speaking",
  "paused",
  "interrupting",
  "disconnected",
  "ended",
  "unsupported",
  "no_device",
]);

const ALLOWED = {
  idle: [
    "permission_requesting",
    "connecting",
    "unsupported",
    "ended",
  ],
  permission_requesting: [
    "connecting",
    "permission_denied",
    "no_device",
    "unsupported",
    "idle",
  ],
  permission_denied: ["permission_requesting", "idle", "ended"],
  connecting: ["listening", "disconnected", "permission_denied", "ended"],
  listening: [
    "muted",
    "transcribing",
    "thinking",
    "paused",
    "interrupting",
    "disconnected",
    "ended",
    "idle",
  ],
  muted: ["listening", "paused", "ended", "disconnected"],
  transcribing: ["thinking", "listening", "disconnected", "ended"],
  thinking: ["speaking", "listening", "interrupting", "disconnected", "ended"],
  speaking: ["listening", "interrupting", "paused", "ended", "disconnected"],
  paused: ["listening", "muted", "ended", "idle"],
  interrupting: ["listening", "thinking", "ended", "disconnected"],
  disconnected: ["connecting", "idle", "ended", "permission_requesting"],
  ended: ["idle", "permission_requesting", "connecting"],
  unsupported: ["idle"],
  no_device: ["permission_requesting", "idle"],
};

export function canTransitionMic(from, to) {
  if (from === to) return true;
  return Boolean(ALLOWED[from]?.includes(to));
}

export function transitionMic(from, to) {
  if (!JARVIS_MIC_STATES.includes(to)) {
    throw new Error(`Unknown microphone state ${to}`);
  }
  if (!canTransitionMic(from, to)) {
    throw new Error(`Cannot move microphone from ${from} to ${to}`);
  }
  return to;
}

export function micStateLabel(state) {
  switch (state) {
    case "idle":
      return "Microphone idle";
    case "permission_requesting":
      return "Requesting microphone permission";
    case "permission_denied":
      return "Microphone permission denied";
    case "connecting":
      return "Connecting voice";
    case "listening":
      return "Listening";
    case "muted":
      return "Microphone muted";
    case "transcribing":
      return "Transcribing";
    case "thinking":
      return "Working";
    case "speaking":
      return "Speaking";
    case "paused":
      return "Voice paused";
    case "interrupting":
      return "Interrupted";
    case "disconnected":
      return "Voice disconnected";
    case "ended":
      return "Voice session ended";
    case "unsupported":
      return "Voice is not supported in this browser";
    case "no_device":
      return "No microphone found";
    default:
      return "Microphone";
  }
}

export function textComposerEnabled() {
  return true;
}

export function voiceBlocksText() {
  return false;
}

export function classifyMediaError(error) {
  const name = String(error?.name || "");
  const message = String(error?.message || "").toLowerCase();
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "permission_denied";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "no_device";
  }
  if (name === "NotSupportedError" || message.includes("not supported")) {
    return "unsupported";
  }
  return "disconnected";
}

export function isMicCaptureActive(state) {
  return state === "listening" || state === "transcribing" || state === "interrupting";
}
