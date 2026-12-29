import {
  classifyMediaError,
  transitionMic,
} from "./micStates.js";
import { createTranscriptGate } from "./transcriptDedup.js";

function defaultMediaDevices() {
  if (typeof navigator === "undefined") return null;
  return navigator.mediaDevices || null;
}

/**
 * Voice client: listen, transcribe, delegate finalized intent to the planner.
 * Does not plan or execute tools.
 */
export function createVoiceClient({
  mediaDevices = defaultMediaDevices(),
  mintSession,
  connectRealtime,
  transcribeAudio,
  speakText,
  stopSpeech,
  planner,
  onState,
  onLevel,
  onPartial,
  onFinalTranscript,
  onTurnComplete,
} = {}) {
  let state = "idle";
  let stream = null;
  let audioContext = null;
  let analyser = null;
  let raf = 0;
  let recorder = null;
  let chunks = [];
  let realtime = null;
  let muted = false;
  let continuous = false;
  const gate = createTranscriptGate();

  function setState(next) {
    state = transitionMic(state, next);
    onState?.(state);
    return state;
  }

  function emitLevel(value) {
    onLevel?.(Math.max(0, Math.min(1, value)));
  }

  function stopMeter() {
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    raf = 0;
    emitLevel(0);
  }

  function startMeter() {
    if (!analyser || typeof requestAnimationFrame !== "function") return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      emitLevel(Math.sqrt(sum / data.length) * 2.2);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function releaseTracks() {
    stopMeter();
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    recorder = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    stream = null;
    if (audioContext) {
      audioContext.close?.().catch?.(() => {});
    }
    audioContext = null;
    analyser = null;
  }

  async function handleFinalTranscript(payload) {
    const text = String(payload?.text || "").trim();
    const decision = gate.consider({
      text,
      segmentId: payload?.segmentId,
      turnId: payload?.turnId,
      isFinal: payload?.isFinal !== false,
      partial: payload?.partial === true,
      source: "voice",
    });
    if (!decision.submit) {
      return { skipped: true, reason: decision.reason };
    }
    onFinalTranscript?.(decision.record);
    setState("thinking");
    const result = await planner.submitTurn({
      text,
      conversationId: payload?.conversationId,
      source: "voice",
      segmentId: payload?.segmentId,
      turnId: payload?.turnId,
      isFinal: true,
    });
    onTurnComplete?.(result, decision.record);
    const spoken = result?.spokenText || result?.events?.find?.((event) => event.type === "run.completed")?.payload?.text;
    if (spoken && typeof speakText === "function") {
      setState("speaking");
      await speakText(spoken);
      if (state === "speaking") setState(continuous && !muted ? "listening" : "idle");
    } else if (state === "thinking") {
      setState(continuous && !muted ? "listening" : "idle");
    }
    return result;
  }

  async function start({ conversationId, pushToTalk = true } = {}) {
    continuous = !pushToTalk;
    if (!mediaDevices?.getUserMedia) {
      setState("unsupported");
      return { ok: false, state, textFallback: true };
    }

    setState("permission_requesting");
    try {
      stream = await mediaDevices.getUserMedia({ audio: true, video: false });
    } catch (error) {
      const next = classifyMediaError(error);
      setState(next);
      return { ok: false, state, textFallback: true, error: next };
    }

    setState("connecting");
    try {
      const AudioCtx =
        typeof window !== "undefined"
          ? window.AudioContext || window.webkitAudioContext
          : null;
      if (AudioCtx) {
        audioContext = new AudioCtx();
        const source = audioContext.createMediaStreamSource(stream);
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        startMeter();
      }
    } catch {
      /* meter is optional; capture can continue */
    }

    let session = null;
    try {
      session = mintSession ? await mintSession({ conversationId }) : { available: false };
    } catch {
      session = { available: false, reason: "mint_failed" };
    }

    if (session?.available && typeof connectRealtime === "function") {
      try {
        realtime = await connectRealtime({
          session,
          stream,
          onPartial: (text) => onPartial?.(text),
          onFinal: (payload) =>
            handleFinalTranscript({ ...payload, conversationId }),
        });
        setState("listening");
        return { ok: true, state, mode: "realtime", textFallback: true };
      } catch {
        realtime = null;
      }
    }

    if (typeof MediaRecorder !== "undefined" && stream) {
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data?.size) chunks.push(event.data);
      };
      recorder.start(400);
    }

    if (!session?.available && typeof transcribeAudio !== "function") {
      setState("listening");
      return {
        ok: true,
        state,
        mode: "capture_only",
        textFallback: true,
        transcription: "unavailable",
      };
    }

    setState("listening");
    return {
      ok: true,
      state,
      mode: session?.available ? "realtime" : "streaming_transcribe",
      textFallback: true,
    };
  }

  async function stopAndFinalize({ conversationId } = {}) {
    if (state === "listening" || state === "muted") setState("transcribing");
    if (realtime?.stop) {
      await realtime.stop();
      realtime = null;
    }

    let blob = null;
    if (recorder) {
      blob = await new Promise((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
        };
        try {
          recorder.stop();
        } catch {
          resolve(null);
        }
      });
    }

    releaseTracks();

    if (blob && typeof transcribeAudio === "function") {
      try {
        const transcript = await transcribeAudio(blob);
        if (transcript?.text) {
          return handleFinalTranscript({
            text: transcript.text,
            segmentId: transcript.segmentId,
            turnId: transcript.turnId || conversationId,
            conversationId,
            isFinal: true,
          });
        }
      } catch {
        setState("disconnected");
        return { ok: false, textFallback: true };
      }
    }

    if (state === "transcribing") setState("ended");
    return { ok: true, textFallback: true, transcribed: false };
  }

  function mute(nextMuted = true) {
    muted = Boolean(nextMuted);
    if (stream) {
      for (const track of stream.getAudioTracks()) track.enabled = !muted;
    }
    if (muted && (state === "listening" || state === "transcribing")) setState("muted");
    if (!muted && state === "muted") setState("listening");
  }

  async function interrupt() {
    if (typeof stopSpeech === "function") stopSpeech();
    if (state === "speaking" || state === "thinking") setState("interrupting");
    if (state === "interrupting") setState("listening");
  }

  async function dispose() {
    if (typeof stopSpeech === "function") stopSpeech();
    if (realtime?.stop) await realtime.stop();
    realtime = null;
    releaseTracks();
    return { ok: true, state };
  }

  async function end() {
    await dispose();
    if (state !== "ended") {
      try {
        setState("ended");
      } catch {
        state = "ended";
        onState?.(state);
      }
    }
    return { ok: true, state };
  }

  return {
    getState: () => state,
    start,
    stopAndFinalize,
    mute,
    interrupt,
    end,
    dispose,
    handleFinalTranscript,
    gate,
    textFallbackAvailable: () => true,
  };
}
