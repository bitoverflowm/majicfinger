import { classifyMediaError } from "./micStates.js";
import {
  detectWakeWordSupport,
  readWakeWordSetting,
  writeWakeWordSetting,
} from "./wakeWordAssets.js";
import { shouldAcceptWakeDetection, wakeWordLabel } from "./wakeWordGate.js";
import { createWakeTabLock } from "./wakeWordTabs.js";

function defaultNow() {
  return Date.now();
}

function stopStream(stream) {
  if (!stream?.getTracks) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* already stopped */
    }
  }
}

function trackEnded(stream) {
  const tracks = stream?.getAudioTracks?.() || stream?.getTracks?.() || [];
  return tracks.some((track) => track.readyState === "ended");
}

/**
 * Optional local "Hey Jarvis" controller.
 * Detection stays on-device. Voice sessions reuse the existing client.
 */
export function createWakeWordController({
  mediaDevices,
  createListener,
  loadRuntime,
  storage,
  tabLock,
  tabId = "tab",
  now = defaultNow,
  getVisibility = () => "visible",
  signedIn = () => false,
  onState,
  onActivate,
  onError,
  support = detectWakeWordSupport,
} = {}) {
  let enabled = readWakeWordSetting(storage);
  let state = "disabled";
  let reason = enabled ? "idle" : "opt_out";
  let stream = null;
  let listenerHandle = null;
  let loopToken = 0;
  let activating = false;
  let sessionActive = false;
  let speaking = false;
  let lastActivationAt = 0;
  let lastRms = 0;
  let noisy = false;
  let permission = "unknown";
  let initToken = 0;
  let heartbeatTimer = null;
  const lock =
    tabLock ||
    createWakeTabLock({
      tabId,
      storage,
      now,
    });
  const apiCalls = [];

  function setState(next, nextReason = reason) {
    state = next;
    reason = nextReason;
    onState?.({
      state,
      reason,
      enabled,
      label: wakeWordLabel(state),
      permission,
    });
    return snapshot();
  }

  function snapshot() {
    return {
      state,
      reason,
      enabled,
      permission,
      sessionActive,
      speaking,
      hasStream: Boolean(stream),
      label: wakeWordLabel(state),
      apiCalls: apiCalls.slice(),
    };
  }

  function releaseMic() {
    stopStream(stream);
    stream = null;
  }

  async function stopListener() {
    const handle = listenerHandle;
    listenerHandle = null;
    if (handle?.stop) {
      try {
        await handle.stop();
      } catch {
        /* stopped */
      }
    }
  }

  function stopHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    lock.stopHeartbeat?.();
  }

  function startHeartbeat() {
    stopHeartbeat();
    if (typeof lock.startHeartbeat === "function") {
      lock.startHeartbeat(1500);
      return;
    }
    heartbeatTimer = setInterval(() => {
      const beat = lock.heartbeat?.();
      if (beat && beat.ok === false) {
        void suspend("ownership_lost");
      }
    }, 1500);
    if (heartbeatTimer && typeof heartbeatTimer.unref === "function") heartbeatTimer.unref();
  }

  async function suspend(nextReason) {
    initToken += 1;
    loopToken += 1;
    activating = false;
    sessionActive = false;
    stopHeartbeat();
    await stopListener();
    releaseMic();
    lock.release();
    if (!enabled) return setState("disabled", nextReason || "opt_out");
    return setState("paused", nextReason || "paused");
  }

  async function arm() {
    const tokenAtStart = ++initToken;
    if (!enabled) return setState("disabled", "opt_out");
    if (!signedIn()) {
      await suspend("signed_out");
      return setState("disabled", "signed_out");
    }
    if (getVisibility() === "hidden") {
      return suspend("hidden");
    }
    const claimed = lock.claim();
    if (!claimed.ok) {
      await stopListener();
      releaseMic();
      return setState("paused", "other_tab");
    }
    if (!stream) {
      if (!mediaDevices?.getUserMedia) {
        return setState("disabled", "unsupported");
      }
      try {
        const nextStream = await mediaDevices.getUserMedia({ audio: true, video: false });
        if (tokenAtStart !== initToken || !enabled || !signedIn() || getVisibility() === "hidden") {
          stopStream(nextStream);
          return snapshot();
        }
        stream = nextStream;
        permission = "granted";
        for (const track of stream.getAudioTracks?.() || []) {
          track.addEventListener?.("ended", () => {
            void handlePermissionRevoked();
          });
        }
      } catch (error) {
        permission = classifyMediaError(error);
        enabled = false;
        writeWakeWordSetting(storage, false);
        await suspend(permission);
        onError?.(permission);
        return setState("disabled", permission);
      }
    }
    if (trackEnded(stream)) {
      permission = "permission_denied";
      return suspend("permission_revoked").then(() => setState("disabled", "permission_revoked"));
    }

    await stopListener();
    try {
      if (typeof loadRuntime === "function") await loadRuntime();
      if (tokenAtStart !== initToken) return snapshot();
      listenerHandle = await createListener({ stream });
      if (tokenAtStart !== initToken) {
        await stopListener();
        return snapshot();
      }
    } catch (error) {
      await stopListener();
      releaseMic();
      lock.release();
      onError?.(error);
      enabled = false;
      writeWakeWordSetting(storage, false);
      return setState("disabled", "init_failed");
    }

    const token = ++loopToken;
    startHeartbeat();
    setState("local-listening", "armed");
    void listenLoop(token);
    return snapshot();
  }

  async function listenLoop(token) {
    while (token === loopToken && listenerHandle && state === "local-listening") {
      let detection;
      try {
        detection = await listenerHandle.waitForDetection();
      } catch {
        if (token === loopToken && enabled && state === "local-listening") {
          await suspend("listener_stopped");
        }
        return;
      }
      if (token !== loopToken) return;
      if (!lock.isOwner()) {
        await suspend("ownership_lost");
        return;
      }
      lock.heartbeat?.();
      const decision = shouldAcceptWakeDetection({
        detection,
        rms: lastRms,
        noisy,
        now: now(),
        lastActivationAt,
        speaking,
        sessionActive,
        hidden: getVisibility() === "hidden",
        ownsTab: lock.isOwner(),
      });
      if (!decision.accept) continue;
      await activate(detection);
      return;
    }
  }

  async function activate(detection) {
    if (activating || sessionActive) return snapshot();
    activating = true;
    sessionActive = true;
    lastActivationAt = now();
    setState("active-voice", "detected");
    const ownedStream = stream;
    try {
      await onActivate?.({
        detection,
        stream: ownedStream,
        followOn: true,
      });
    } catch (error) {
      onError?.(error);
    } finally {
      activating = false;
      sessionActive = false;
      speaking = false;
      if (enabled && signedIn() && getVisibility() !== "hidden") {
        await arm();
      } else if (enabled) {
        await suspend(getVisibility() === "hidden" ? "hidden" : "signed_out");
      } else {
        await suspend("opt_out");
      }
    }
    return snapshot();
  }

  async function enable() {
    if (!signedIn()) {
      enabled = false;
      writeWakeWordSetting(storage, false);
      return setState("disabled", "signed_out");
    }
    const caps = support();
    if (!caps.ok) {
      enabled = false;
      writeWakeWordSetting(storage, false);
      return setState("disabled", "unsupported");
    }
    enabled = true;
    writeWakeWordSetting(storage, true);
    return arm();
  }

  async function disable(nextReason = "opt_out") {
    enabled = false;
    writeWakeWordSetting(storage, false);
    await suspend(nextReason);
    return setState("disabled", nextReason);
  }

  async function handleVisibility(visibility = getVisibility()) {
    if (!enabled) return snapshot();
    if (visibility === "hidden") return suspend("hidden");
    if (sessionActive) return snapshot();
    return arm();
  }

  async function handleSignedIn(nextSignedIn) {
    if (!nextSignedIn) {
      await suspend("signed_out");
      return setState(enabled ? "paused" : "disabled", "signed_out");
    }
    if (enabled) return arm();
    return snapshot();
  }

  async function handleLogout() {
    await disable("logout");
    return snapshot();
  }

  async function handlePermissionRevoked() {
    permission = "permission_denied";
    await disable("permission_revoked");
    return snapshot();
  }

  async function noteSpeaking(nextSpeaking) {
    speaking = Boolean(nextSpeaking);
    return snapshot();
  }

  function noteNoise({ rms = 0, noisy: nextNoisy = false } = {}) {
    lastRms = Number(rms) || 0;
    noisy = Boolean(nextNoisy);
  }

  function getStream() {
    return stream;
  }

  async function pauseForManualVoice() {
    if (!enabled) return snapshot();
    loopToken += 1;
    await stopListener();
    if (state === "local-listening") setState("paused", "manual_voice");
    return snapshot();
  }

  async function resumeAfterManualVoice() {
    if (!enabled || sessionActive) return snapshot();
    return arm();
  }

  async function resumeIfEnabled() {
    if (!enabled) return setState("disabled", "opt_out");
    if (!signedIn()) return setState("disabled", "signed_out");
    const permissionState = await mediaDevices?.permissionsQuery?.();
    if (permissionState === "granted") return arm();
    return setState("paused", "awaiting_permission");
  }

  return {
    snapshot,
    enable,
    disable,
    arm,
    suspend,
    activate,
    handleVisibility,
    handleSignedIn,
    handleLogout,
    handlePermissionRevoked,
    noteSpeaking,
    noteNoise,
    getStream,
    pauseForManualVoice,
    resumeAfterManualVoice,
    resumeIfEnabled,
    recordApiCall(url) {
      apiCalls.push(String(url || ""));
    },
  };
}
