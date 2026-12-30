export const WAKEWORD_NAME = "hey_jarvis";
export const WAKEWORD_THRESHOLD = 0.6;
export const WAKEWORD_NOISE_THRESHOLD = 0.74;
export const WAKEWORD_DEBOUNCE_MS = 2000;
export const WAKEWORD_NOISE_RMS = 0.12;

export function wakeWordLabel(state) {
  switch (state) {
    case "local-listening":
      return "Listening locally for Hey Jarvis";
    case "active-voice":
      return "Voice session active";
    case "paused":
      return "Hands-free paused";
    case "disabled":
    default:
      return "Hands-free off";
  }
}

export function adaptiveWakeThreshold({ rms = 0, noisy = false } = {}) {
  if (noisy || rms >= WAKEWORD_NOISE_RMS) return WAKEWORD_NOISE_THRESHOLD;
  return WAKEWORD_THRESHOLD;
}

/**
 * Extra acceptance policy on top of LiveKit's DetectionGate.
 * Rejects low-confidence spikes, noise-floor chatter, and self-triggers.
 */
export function shouldAcceptWakeDetection({
  detection,
  rms = 0,
  noisy = false,
  now = 0,
  lastActivationAt = 0,
  speaking = false,
  sessionActive = false,
  hidden = false,
  ownsTab = true,
} = {}) {
  if (!detection) return { accept: false, reason: "none" };
  if (hidden) return { accept: false, reason: "hidden" };
  if (!ownsTab) return { accept: false, reason: "other_tab" };
  if (speaking) return { accept: false, reason: "speaking" };
  if (sessionActive) return { accept: false, reason: "session_active" };
  if (now && lastActivationAt && now - lastActivationAt < WAKEWORD_DEBOUNCE_MS) {
    return { accept: false, reason: "debounce" };
  }
  const name = String(detection.name || "");
  if (name && name !== WAKEWORD_NAME && name !== "hey_jarvis.onnx") {
    return { accept: false, reason: "unknown_model" };
  }
  const confidence = Number(detection.confidence);
  const threshold = adaptiveWakeThreshold({ rms, noisy });
  if (!Number.isFinite(confidence) || confidence < threshold) {
    return { accept: false, reason: noisy || rms >= WAKEWORD_NOISE_RMS ? "noise" : "below_threshold" };
  }
  return { accept: true, reason: "detected", threshold };
}

export function createScoreWindow(limit = 8) {
  const scores = [];
  return {
    push(value) {
      scores.push(Number(value) || 0);
      if (scores.length > limit) scores.shift();
    },
    recent() {
      return scores.slice();
    },
    consecutiveAbove(threshold, count = 2) {
      if (scores.length < count) return false;
      return scores.slice(-count).every((score) => score >= threshold);
    },
  };
}

export function createSilenceFinalizer({
  speechLevel = 0.08,
  silenceLevel = 0.035,
  silenceMs = 1100,
  maxListenMs = 10000,
  now = () => Date.now(),
} = {}) {
  let startedAt = 0;
  let heardSpeech = false;
  let silentSince = 0;
  let armed = false;

  return {
    start() {
      armed = true;
      startedAt = now();
      heardSpeech = false;
      silentSince = 0;
    },
    stop() {
      armed = false;
    },
    observe(level) {
      if (!armed) return { finalize: false };
      const t = now();
      if (t - startedAt >= maxListenMs) {
        armed = false;
        return { finalize: true, reason: heardSpeech ? "timeout" : "no_speech" };
      }
      if (level >= speechLevel) {
        heardSpeech = true;
        silentSince = 0;
        return { finalize: false };
      }
      if (heardSpeech && level <= silenceLevel) {
        if (!silentSince) silentSince = t;
        if (t - silentSince >= silenceMs) {
          armed = false;
          return { finalize: true, reason: "silence" };
        }
      }
      return { finalize: false };
    },
  };
}
