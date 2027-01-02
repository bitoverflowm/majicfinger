"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useUser } from "@/lib/hooks";
import { clearJarvisConversationCache, createConversationStore } from "@/lib/jarvis/ui/conversationStore";
import { createJarvisId, nowIso } from "@/lib/jarvis/ui/ids";
import { appendTurnUserMessage, clearWorkingRun, isOpenRunStatus, reduceJarvisEvents } from "@/lib/jarvis/ui/eventReduce";
import { createPlannerClient } from "@/lib/jarvis/ui/plannerClient";
import {
  computePanelLayout,
  readPanelState,
  writePanelState,
} from "@/lib/jarvis/ui/panelLayout";
import { connectRealtimeBrowser } from "@/lib/jarvis/ui/realtimeBrowser";
import { createVoiceClient } from "@/lib/jarvis/ui/voiceClient";
import { readWakeWordSetting } from "@/lib/jarvis/ui/wakeWordAssets";
import { createWakeWordController } from "@/lib/jarvis/ui/wakeWordController";
import { wakeWordLabel } from "@/lib/jarvis/ui/wakeWordGate";
import { isJarvisUiSurface } from "@/lib/jarvis/ui/flag";
import { JarvisContext } from "./JarvisContext";
import { JarvisEntryButton } from "./JarvisEntryButton";
import { JarvisPanel } from "./JarvisPanel";
import { JarvisClientBridge } from "./JarvisClientBridge";
import { flushBrowserClientContext, jarvisClientId, markJarvisAction, publicContextChips, readBrowserClientContext, subscribeBrowserClientContext } from "@/lib/jarvis/ui/clientContext";
import { fetchOwnedRunEvents, followOwnedRunEvents, resumeOwnedConversation } from "@/lib/jarvis/ui/runStreamClient";
import {
  matchesVoiceShortcut,
  readVoiceShortcut,
  shortcutMicAction,
  shouldIgnoreVoiceShortcut,
  writeVoiceShortcut,
} from "@/lib/jarvis/ui/voiceShortcut";

const MARKETING_PATHS = new Set(["/", "/jarvis", "/charts", "/help", "/privacy", "/terms", "/university"]);
const AUTH_PATHS = new Set(["/login", "/signup", "/register", "/forgot-password"]);

function isAuthPath(pathname) {
  const path = String(pathname || "");
  return AUTH_PATHS.has(path) || path.startsWith("/login/");
}

function speakBrowser(text) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      resolve();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(String(text || ""));
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  });
}

async function speakPlannerText(text) {
  try {
    const response = await fetch("/api/jarvis/voice/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ text }),
    });
    if (response.ok) {
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      await audio.play();
      URL.revokeObjectURL(url);
      return;
    }
  } catch {
    /* browser speech fallback */
  }
  await speakBrowser(text);
}

export function JarvisRoot({ enabled: enabledProp = false, children }) {
  const user = useUser();
  const pathname = usePathname();
  const enabled = Boolean(enabledProp && isJarvisUiSurface(pathname));
  const userId = user?.userId || user?._id || user?.id || user?.email || null;
  const store = useMemo(
    () =>
      createConversationStore(
        typeof window === "undefined" ? null : window.localStorage,
        { userId },
      ),
    [userId],
  );
  const planner = useMemo(() => createPlannerClient(), []);
  const [viewportWidth, setViewportWidth] = useState(1280);
  const [panel, setPanel] = useState({
    open: false,
    full: false,
    expanded: false,
    width: 1120,
    conversationId: null,
  });
  const [conversations, setConversations] = useState({
    conversations: [],
    selectedId: null,
  });
  const [draft, setDraft] = useState("");
  const [micState, setMicState] = useState("idle");
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [partial, setPartial] = useState("");
  const [voiceHint, setVoiceHint] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [contextEpoch, setContextEpoch] = useState(0);
  const [wake, setWake] = useState({
    state: "disabled",
    reason: "opt_out",
    enabled: false,
    label: wakeWordLabel("disabled"),
  });
  const [voiceShortcut, setVoiceShortcut] = useState({ enabled: true, label: "Shift+J" });
  const micStateRef = useRef("idle");
  micStateRef.current = micState;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const voiceRef = useRef(null);
  const selectedRef = useRef(null);
  const followerRef = useRef(null);
  const activeRunIdRef = useRef(null);
  const activeConversationIdRef = useRef(null);
  const ownedRunIdsRef = useRef(new Set());
  const pendingStopRef = useRef(false);
  const sendInFlightRef = useRef(false);
  const pageOwnedRunsReadyRef = useRef(false);
  const wakeRef = useRef(null);
  const userRef = useRef(user);
  const previousUserIdRef = useRef(userId);
  const wakeWaitRef = useRef(null);
  const signedInOnceRef = useRef(false);
  userRef.current = user;

  useEffect(() => {
    const storedPanel = readPanelState(window.localStorage);
    const storedConversations = store.load();
    const loginSurface = isAuthPath(window.location.pathname);
    setPanel(loginSurface ? { ...storedPanel, open: false, full: false, expanded: false } : storedPanel);
    setConversations(storedConversations);
    setViewportWidth(window.innerWidth);
    setVoiceShortcut(readVoiceShortcut(window.localStorage));
    setHydrated(true);
  }, [store]);

  useEffect(() => {
    if (!hydrated) return;
    const previousUserId = previousUserIdRef.current;
    if (previousUserId && previousUserId !== userId) {
      clearJarvisConversationCache(window.localStorage, previousUserId);
    }
    previousUserIdRef.current = userId;
    if (!userId || previousUserId !== userId) {
      setConversations(store.load());
    }
  }, [hydrated, store, userId]);

  useEffect(() => {
    if (!hydrated) return;
    if (isAuthPath(pathname)) return;
    writePanelState(window.localStorage, {
      ...panel,
      conversationId: conversations.selectedId,
    });
  }, [panel, conversations.selectedId, hydrated, pathname]);

  useEffect(() => {
    if (!hydrated) return;
    if (!isAuthPath(pathname)) return;
    setPanel((prev) => (prev.open || prev.full || prev.expanded ? { ...prev, open: false, full: false, expanded: false } : prev));
  }, [hydrated, pathname]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    let previous = JSON.stringify(publicContextChips(readBrowserClientContext()));
    return subscribeBrowserClientContext(() => {
      const next = JSON.stringify(publicContextChips(readBrowserClientContext()));
      if (next === previous) return;
      previous = next;
      setContextEpoch((value) => value + 1);
    });
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (micStateRef.current && micStateRef.current !== "idle" && micStateRef.current !== "ended") {
          event.preventDefault();
          void voiceRef.current?.end?.();
          void wakeRef.current?.resumeAfterManualVoice?.();
        }
        if (panel.open) {
          setPanel((prev) => ({ ...prev, open: false, full: false }));
        }
        return;
      }
      if (
        matchesVoiceShortcut(event, voiceShortcut) &&
        !shouldIgnoreVoiceShortcut(event, {
          enabled: voiceShortcut.enabled,
          featureEnabled: enabled,
          activeTab: document.visibilityState === "visible",
        })
      ) {
        event.preventDefault();
        if (userRef.current && !isAuthPath(window.location.pathname)) {
          setPanel((prev) => ({ ...prev, open: true }));
        }
        const action = shortcutMicAction(micStateRef.current);
        if (action === "suppress") return;
        if (action === "finalize" || action === "interrupt" || action === "start") {
          markJarvisAction();
          void onMicRef.current?.();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel.open, voiceShortcut, enabled]);

  const layout = computePanelLayout({
    viewportWidth,
    open: panel.open,
    full: panel.full,
    expanded: panel.expanded || panel.full,
    width: panel.width,
  });
  const marketingSurface = Boolean(pathname && MARKETING_PATHS.has(pathname));
  const authSurface = isAuthPath(pathname);
  const dockAllowed = Boolean(userId) && !authSurface;
  const dockOpen = dockAllowed && panel.open;
  const dockRef = useRef(null);
  const [dockHeight, setDockHeight] = useState(0);
  const insetPx = marketingSurface || authSurface || !dockOpen ? 0 : Math.max(layout.insetPx || 0, dockHeight);

  useEffect(() => {
    const node = dockRef.current;
    if (!dockOpen || !node || typeof ResizeObserver === "undefined") {
      setDockHeight(0);
      return undefined;
    }
    const measure = () => setDockHeight(Math.ceil(node.getBoundingClientRect().height) + 20);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [dockOpen, panel.expanded, panel.full, layout.mode]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--jarvis-dock-width", "0px");
    root.style.setProperty("--jarvis-dock-height", `${insetPx}px`);
    root.dataset.jarvisDock = dockOpen ? "open" : "closed";
    return () => {
      root.style.removeProperty("--jarvis-dock-width");
      root.style.removeProperty("--jarvis-dock-height");
      delete root.dataset.jarvisDock;
    };
  }, [insetPx, dockOpen]);

  const selected = store.selected(conversations);
  selectedRef.current = selected;

  const persistConversation = useCallback(
    (nextConversation) => {
      setConversations((prev) => {
        const next = store.update(prev, nextConversation.id, nextConversation);
        conversationsRef.current = next;
        return next;
      });
    },
    [store],
  );

  const closeFollower = useCallback(() => {
    followerRef.current?.close?.();
    followerRef.current = null;
  }, []);

  const followRun = useCallback(
    (runId, conversationId, streamUrl) => {
      if (!runId) return;
      closeFollower();
      activeRunIdRef.current = runId;
      if (conversationId) activeConversationIdRef.current = conversationId;
      ownedRunIdsRef.current.add(runId);
      followerRef.current = followOwnedRunEvents({
        runId,
        streamUrl,
        onEvent: (event) => {
          const current =
            conversationsRef.current.conversations.find((item) => item.id === conversationId) ||
            conversationsRef.current.conversations.find((item) => item.runId === runId) ||
            selectedRef.current;
          if (!current) return;
          persistConversation(reduceJarvisEvents({ ...current, id: current.id, runId }, [event]));
        },
        onDone: async () => {
          const current =
            conversationsRef.current.conversations.find((item) => item.id === conversationId) ||
            selectedRef.current;
          if (!current || !isOpenRunStatus(current.runStatus)) return;
          const listed = await fetchOwnedRunEvents({ runId });
          if (!listed.ok) return;
          const latest =
            conversationsRef.current.conversations.find((item) => item.id === (current.id || conversationId)) ||
            current;
          persistConversation(reduceJarvisEvents({ ...latest, runId }, listed.events || []));
        },
      });
    },
    [closeFollower, persistConversation],
  );

  const applyRunEvents = useCallback(
    (conversationId, events, runId) => {
      const current =
        conversationsRef.current.conversations.find((item) => item.id === conversationId) ||
        selectedRef.current;
      if (!current) return null;
      const reduced = reduceJarvisEvents(
        { ...current, id: conversationId || current.id, runId: runId || current.runId },
        events || [],
      );
      persistConversation(reduced);
      return reduced;
    },
    [persistConversation],
  );

  const stopActiveTurn = useCallback(async () => {
    pendingStopRef.current = true;
    closeFollower();
    const current = selectedRef.current;
    const conversationId =
      (current?.serverOwned ? current.id : null) || activeConversationIdRef.current || null;
    const runId = activeRunIdRef.current || null;
    if (!runId && sendInFlightRef.current) {
      if (current) persistConversation(clearWorkingRun(current, "canceled"));
      return;
    }
    if (!runId && !conversationId && !current?.runId) {
      if (current) persistConversation(clearWorkingRun(current, "canceled"));
      pendingStopRef.current = false;
      return;
    }
    const targetRunId = runId || current?.runId || null;
    try {
      const result = await planner.cancelRun(targetRunId, { conversationId });
      const settledId = conversationId || current?.id;
      const events = (result?.events || []).filter((event) => !targetRunId || !event?.runId || event.runId === (result?.runId || targetRunId));
      let reduced = settledId ? applyRunEvents(settledId, events, result?.runId || targetRunId) : null;
      const latest =
        conversationsRef.current.conversations.find((item) => item.id === settledId) || reduced || current;
      if (latest && isOpenRunStatus(latest.runStatus)) {
        const listed = targetRunId || result?.runId ? await fetchOwnedRunEvents({ runId: result?.runId || targetRunId }) : { events: [] };
        reduced = applyRunEvents(settledId, listed.events || [], result?.runId || targetRunId) || latest;
      }
      const after =
        conversationsRef.current.conversations.find((item) => item.id === settledId) || reduced;
      if (after && isOpenRunStatus(after.runStatus)) {
        persistConversation(clearWorkingRun(after, result?.status === "completed" ? "completed" : "canceled"));
      }
    } catch {
      if (current) persistConversation(clearWorkingRun(current, "canceled"));
    } finally {
      pendingStopRef.current = false;
      activeRunIdRef.current = null;
    }
  }, [applyRunEvents, closeFollower, persistConversation, planner]);

  useEffect(() => {
    if (!hydrated || !userId) return undefined;
    const loaded = store.load();
    const selected = store.selected(loaded);
    const requestedId = selected?.serverOwned ? selected.id : null;
    const adoptLatest =
      !requestedId &&
      !selected?.localDraft &&
      !(selected?.messages || []).length &&
      !(loaded.conversations || []).some((item) => item.serverOwned);
    let cancelled = false;
    void (async () => {
      let restored = null;
      if (requestedId || adoptLatest) {
        restored = await resumeOwnedConversation({ conversationId: requestedId });
        if (cancelled) return;
        if (restored?.conversation) {
          if (!(requestedId && restored.conversation.id !== requestedId)) {
            setConversations((prev) => {
              const current = store.selected(prev);
              if (requestedId && current?.id !== requestedId) {
                const exists = prev.conversations.some((item) => item.id === restored.conversation.id);
                if (!exists) return prev;
                const next = store.update(prev, restored.conversation.id, {
                  ...restored.conversation,
                  steps: prev.conversations.find((item) => item.id === restored.conversation.id)?.steps || [],
                });
                conversationsRef.current = next;
                return next;
              }
              if (!requestedId && (current?.localDraft || (current?.messages || []).length)) return prev;
              const exists = prev.conversations.some((item) => item.id === restored.conversation.id);
              const merged = {
                ...restored.conversation,
                steps: [],
                runStatus: "idle",
              };
              const next = exists
                ? store.update(prev, restored.conversation.id, merged)
                : store.update(
                    {
                      conversations: [merged, ...prev.conversations.filter((item) => item.id !== current?.id || (item.messages || []).length)],
                      selectedId: merged.id,
                    },
                    merged.id,
                    merged,
                  );
              const selectedNext = store.select(next, merged.id);
              conversationsRef.current = selectedNext;
              return selectedNext;
            });
          }
        }
      }
      if (cancelled || sendInFlightRef.current) {
        pageOwnedRunsReadyRef.current = true;
        return;
      }
      try {
        const owned = [...ownedRunIdsRef.current];
        await planner.cancelOrphanedRuns(owned);
        const latestRun = restored?.latestRun || restored?.data?.latestRun || null;
        const conversationId = restored?.conversation?.id || requestedId;
        if (latestRun?.runId && conversationId && !ownedRunIdsRef.current.has(latestRun.runId)) {
          const listed = await fetchOwnedRunEvents({ runId: latestRun.runId });
          if (listed.ok) applyRunEvents(conversationId, listed.events || [], latestRun.runId);
        } else if (conversationId && (restored?.runEvents || []).length) {
          applyRunEvents(conversationId, restored.runEvents, latestRun?.runId);
        }
        const current = store.selected(conversationsRef.current);
        if (current && isOpenRunStatus(current.runStatus) && !ownedRunIdsRef.current.has(current.runId)) {
          persistConversation(clearWorkingRun(current, latestRun?.status === "completed" ? "completed" : "canceled"));
        }
      } catch {
        const current = store.selected(conversationsRef.current);
        if (current && isOpenRunStatus(current.runStatus) && !sendInFlightRef.current) {
          persistConversation(clearWorkingRun(current, "canceled"));
        }
      } finally {
        pageOwnedRunsReadyRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyRunEvents, hydrated, persistConversation, planner, store, userId]);

  useEffect(() => {
    if (!hydrated) return undefined;
    const releaseOwnedRun = () => {
      const current = selectedRef.current;
      const runId = activeRunIdRef.current || (isOpenRunStatus(current?.runStatus) ? current?.runId : null);
      const conversationId =
        (current?.serverOwned ? current.id : null) || activeConversationIdRef.current || null;
      if (!runId && !conversationId) return;
      if (current && !isOpenRunStatus(current.runStatus) && !sendInFlightRef.current) return;
      planner.cancelRunKeepalive({ runId, conversationId });
    };
    window.addEventListener("pagehide", releaseOwnedRun);
    window.addEventListener("beforeunload", releaseOwnedRun);
    return () => {
      window.removeEventListener("pagehide", releaseOwnedRun);
      window.removeEventListener("beforeunload", releaseOwnedRun);
      closeFollower();
    };
  }, [closeFollower, hydrated, planner]);

  const applyTurnResult = useCallback(
    (conversation, text, result) => {
      const latest =
        conversationsRef.current.conversations.find((item) => item.id === conversation.id) || conversation;
      const withUser = {
        ...appendTurnUserMessage(latest, text),
        title:
          latest.messages?.length || latest.title !== "New conversation"
            ? latest.title
            : text.slice(0, 48),
      };
      const reduced = reduceJarvisEvents(withUser, result?.events || []);
      persistConversation(reduced);
      const spoken = (result?.events || []).find((event) => event.type === "run.completed")
        ?.payload?.text;
      return spoken;
    },
    [persistConversation],
  );

  const sendText = useCallback(
    async (text, source = "text", extra = {}) => {
      if (!selectedRef.current) return;
      if (sendInFlightRef.current) return { skipped: true, reason: "in_flight" };
      const conversation = selectedRef.current;
      pendingStopRef.current = false;
      sendInFlightRef.current = true;
      activeRunIdRef.current = null;
      persistConversation({
        ...appendTurnUserMessage(conversation, text),
        title:
          conversation.messages?.length || conversation.title !== "New conversation"
            ? conversation.title
            : text.slice(0, 48),
        runStatus: "queued",
      });
      setPanel((prev) => ({ ...prev, open: true, expanded: true }));
      markJarvisAction();
      flushBrowserClientContext();
      try {
        const result = await planner.submitTurn({
          text,
          conversationId: conversation.serverOwned ? conversation.id : null,
          source,
          clientId: jarvisClientId(),
          clientContext: readBrowserClientContext(),
          ...extra,
        });
        if (result?.skipped) return result;
        const ownedId = result?.conversationId || conversation.id;
        const prev = conversationsRef.current;
        const currentConversation =
          prev.conversations.find((item) => item.id === conversation.id) ||
          prev.conversations.find((item) => item.id === ownedId) ||
          conversation;
        let next = prev;
        if (currentConversation.id !== ownedId) {
          next = store.update(prev, currentConversation.id, {
            ...currentConversation,
            id: ownedId,
            serverOwned: true,
            conversationId: ownedId,
            localDraft: false,
          });
        } else {
          next = store.update(prev, ownedId, {
            ...currentConversation,
            serverOwned: Boolean(result?.conversationId) || currentConversation.serverOwned,
            conversationId: result?.conversationId || currentConversation.conversationId,
            localDraft: false,
          });
        }
        const selectedNext = store.select(next, ownedId);
        conversationsRef.current = selectedNext;
        setConversations(selectedNext);
        const ownedConversation = {
          ...(conversationsRef.current.conversations.find((item) => item.id === ownedId) || conversation),
          id: ownedId,
          serverOwned: Boolean(result?.conversationId) || conversation.serverOwned,
          conversationId: result?.conversationId || conversation.conversationId,
        };
        if (result?.runId) {
          activeRunIdRef.current = result.runId;
          activeConversationIdRef.current = ownedId;
          ownedRunIdsRef.current.add(result.runId);
          persistConversation({
            ...(conversationsRef.current.conversations.find((item) => item.id === ownedId) || ownedConversation),
            id: ownedId,
            runId: result.runId,
            runStatus: "running",
          });
        }
        if (pendingStopRef.current && result?.runId) {
          const canceled = await planner.cancelRun(result.runId, { conversationId: ownedId });
          applyTurnResult(ownedConversation, text, { ...result, events: canceled?.events || result.events });
          const latest =
            conversationsRef.current.conversations.find((item) => item.id === ownedId) || ownedConversation;
          if (isOpenRunStatus(latest.runStatus)) {
            persistConversation(clearWorkingRun({ ...latest, runId: result.runId }, "canceled"));
          }
          pendingStopRef.current = false;
          return { ...result, canceled: true };
        }
        const terminal = (result?.events || []).some((event) =>
          ["run.completed", "run.failed", "run.canceled", "confirmation.requested"].includes(event?.type),
        );
        if (result?.runId && !terminal) {
          followRun(result.runId, ownedId, result.streamUrl);
        }
        const spoken = applyTurnResult(ownedConversation, text, result);
        return { ...result, spokenText: spoken };
      } catch (error) {
        const signedOut = error.status === 401;
        const latest =
          conversationsRef.current.conversations.find((item) => item.id === conversation.id) || conversation;
        persistConversation({
          ...latest,
          runStatus: "error",
          messages: [
            ...(latest.messages || []),
            {
              id: createJarvisId("msg"),
              role: "assistant",
              content: signedOut
                ? "Sign in to send commands."
                : error.message || "Could not reach Jarvis.",
              createdAt: nowIso(),
              error: true,
            },
          ],
        });
        if (signedOut) setVoiceHint("Sign in to send commands.");
        return { skipped: true, reason: signedOut ? "signed_out" : "error" };
      } finally {
        sendInFlightRef.current = false;
      }
    },
    [applyTurnResult, followRun, persistConversation, planner],
  );

  useEffect(() => {
    voiceRef.current = createVoiceClient({
      planner,
      mintSession: async ({ conversationId }) => {
        const response = await fetch("/api/jarvis/voice/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ conversationId }),
        });
        return response.json();
      },
      connectRealtime: connectRealtimeBrowser,
      transcribeAudio: async (blob) => {
        const response = await fetch("/api/jarvis/voice/transcribe", {
          method: "POST",
          headers: { "Content-Type": blob.type || "audio/webm" },
          credentials: "same-origin",
          body: blob,
        });
        return response.json();
      },
      speakText: speakPlannerText,
      stopSpeech: () => {
        window.speechSynthesis?.cancel();
      },
      onState: (next) => {
        setMicState(next);
        if (next === "speaking") void wakeRef.current?.noteSpeaking(true);
        if (next === "idle" || next === "ended" || next === "disconnected") {
          void wakeRef.current?.noteSpeaking(false);
          wakeWaitRef.current?.resolve?.();
          wakeWaitRef.current = null;
        }
      },
      onLevel: setLevel,
      onPartial: setPartial,
      onTurnComplete: (result, record) => {
        const conversation = selectedRef.current;
        if (!conversation || result?.skipped) return;
        applyTurnResult(conversation, record.text, result);
      },
    });
  }, [applyTurnResult, planner]);

  useEffect(() => {
    return () => {
      voiceRef.current?.dispose?.();
    };
  }, []);

  const waitForVoiceSessionEnd = () =>
    new Promise((resolve) => {
      wakeWaitRef.current = { resolve };
    });

  const onMicRef = useRef(null);
  const onMic = async () => {
    const voice = voiceRef.current;
    if (!voice) return;
    if (micState === "listening" || micState === "muted") {
      setVoiceHint(partial ? `Finalizing: ${partial}` : "Finalizing transcript");
      await voice.stopAndFinalize({ conversationId: selectedRef.current?.id });
      setPartial("");
      await wakeRef.current?.resumeAfterManualVoice?.();
      return;
    }
    if (micState === "speaking") {
      await voice.interrupt();
      return;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      setVoiceHint("Microphone needs a secure (HTTPS or localhost) page. Text still works.");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia) {
      setVoiceHint("This browser does not expose microphone capture. Text still works.");
      return;
    }
    if (wakeRef.current?.getStream?.()) await wakeRef.current?.pauseForManualVoice?.();
    markJarvisAction();
    flushBrowserClientContext();
    const started = await voice.start({
      conversationId: selectedRef.current?.id,
      pushToTalk: true,
      existingStream: null,
      retainStream: false,
    });
    if (!started.ok) {
      const reason = started.error || started.state;
      setVoiceHint(
        reason === "permission_denied"
          ? "Microphone permission was denied. Allow the microphone for this site, or type your request."
          : reason === "unsupported" || reason === "no_device"
            ? "No microphone is available in this browser. Type your request."
            : "Microphone unavailable. Type your request.",
      );
      await wakeRef.current?.resumeAfterManualVoice?.();
    } else if (started.transcription === "unavailable") {
      setVoiceHint("Listening locally. Transcription needs a server voice key. You can type.");
    } else {
      setVoiceHint("Listening. Tap the mic again to send.");
    }
  };
  onMicRef.current = onMic;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;
    const tabId =
      window.sessionStorage.getItem("lychee.jarvis.wake.tab") ||
      `tab-${Math.random().toString(36).slice(2)}`;
    window.sessionStorage.setItem("lychee.jarvis.wake.tab", tabId);

    const mediaDevices = navigator.mediaDevices
      ? {
          getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
          permissionsQuery: async () => {
            try {
              const status = await navigator.permissions?.query?.({ name: "microphone" });
              return status?.state || "prompt";
            } catch {
              return "prompt";
            }
          },
        }
      : null;

    const controller = createWakeWordController({
      mediaDevices,
      storage: window.localStorage,
      tabId,
      signedIn: () => Boolean(userRef.current),
      getVisibility: () => document.visibilityState,
      loadRuntime: async () => {
        const wake = await import("@/lib/jarvis/ui/wakeWordBrowser");
        return wake.createBrowserWakeRuntime();
      },
      createListener: async ({ stream }) => {
        const wake = await import("@/lib/jarvis/ui/wakeWordBrowser");
        return wake.createBrowserWakeListener({ stream });
      },
      onState: (next) => setWake(next),
      onActivate: async ({ stream }) => {
        setPanel((prev) => ({ ...prev, open: true }));
        const voice = voiceRef.current;
        if (!voice) return;
        markJarvisAction();
        flushBrowserClientContext();
        const ended = waitForVoiceSessionEnd();
        const started = await voice.start({
          conversationId: selectedRef.current?.id,
          pushToTalk: false,
          existingStream: stream,
          retainStream: true,
          singleUtterance: true,
          autoFinalizeSilenceMs: 1100,
          preferCapture: true,
        });
        if (!started.ok) {
          setVoiceHint("Microphone unavailable. Type your request.");
          wakeWaitRef.current?.resolve?.();
          wakeWaitRef.current = null;
          return;
        }
        setVoiceHint("Hey Jarvis detected. Listening for your command.");
        if (voice.getState() === "listening" || voice.getState() === "muted") {
          const timeout = window.setTimeout(() => {
            void voice.stopAndFinalize({ conversationId: selectedRef.current?.id });
          }, 10000);
          await ended;
          window.clearTimeout(timeout);
        } else {
          wakeWaitRef.current?.resolve?.();
          wakeWaitRef.current = null;
        }
      },
      onError: () => {
        setVoiceHint("Hey Jarvis is unavailable. Mic and text still work.");
      },
    });
    wakeRef.current = controller;
    setWake(controller.snapshot());

    const onVisibility = () => {
      void controller.handleVisibility(document.visibilityState);
    };
    document.addEventListener("visibilitychange", onVisibility);

    if (readWakeWordSetting(window.localStorage) && userRef.current) {
      void controller.resumeIfEnabled();
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void controller.suspend("unmount");
      wakeRef.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (!wakeRef.current) return;
    if (user) {
      signedInOnceRef.current = true;
      void wakeRef.current.handleSignedIn(true);
      return;
    }
    if (signedInOnceRef.current) void wakeRef.current.handleLogout();
  }, [user]);

  const onWakeToggle = async (next) => {
    const controller = wakeRef.current;
    if (!controller) return;
    if (next) {
      if (!user) {
        setVoiceHint("Sign in to enable Hey Jarvis.");
        return;
      }
      await controller.enable();
    } else {
      await controller.disable("opt_out");
    }
  };

  const showFloatingEntry =
    enabled &&
    dockAllowed &&
    !dockOpen &&
    pathname &&
    (!MARKETING_PATHS.has(pathname) || viewportWidth < 768);

  const togglePanel = useCallback(() => {
    if (!userRef.current || isAuthPath(window.location.pathname)) {
      setPanel((prev) => ({ ...prev, open: false, full: false, expanded: false }));
      return;
    }
    setPanel((prev) => ({ ...prev, open: !prev.open }));
  }, []);
  const openPanel = useCallback(() => {
    if (!userRef.current || isAuthPath(window.location.pathname)) return;
    setPanel((prev) => ({ ...prev, open: true, collapsed: false }));
  }, []);
  useEffect(() => {
    const onOpen = () => openPanel();
    window.addEventListener("lychee-jarvis-open", onOpen);
    return () => window.removeEventListener("lychee-jarvis-open", onOpen);
  }, [openPanel]);
  const value = useMemo(
    () => ({
      enabled,
      open: dockOpen,
      wakeState: wake.state,
      wakeLabel: wake.label,
      toggle: togglePanel,
      openPanel,
    }),
    [enabled, dockOpen, wake.state, wake.label, togglePanel, openPanel],
  );
  const interactive =
    micState === "listening" ||
    micState === "muted" ||
    micState === "speaking" ||
    micState === "connecting" ||
    selected?.runStatus === "queued" ||
    selected?.runStatus === "running" ||
    wake.state === "active-voice";
  useEffect(() => {
    if (interactive) markJarvisAction(16000);
  }, [interactive]);

  return (
    <JarvisContext.Provider value={value}>
      <JarvisClientBridge
        enabled={enabled}
        signedIn={Boolean(user)}
        interactive={interactive}
        panelOpen={dockOpen}
      />
      <div
        className="min-h-svh"
        style={insetPx && pathname === "/dashboard" ? undefined : insetPx ? { paddingBottom: insetPx } : undefined}
        data-jarvis-shell={layout.mode}
      >
        {children}
      </div>
      {enabled && dockOpen ? (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex justify-center px-4 pb-3 ${
            layout.mode === "drawer" ? "top-0 items-end bg-black/20 pointer-events-auto" : ""
          }`}
        >
          {layout.mode === "drawer" ? (
            <button
              type="button"
              aria-label="Dismiss Jarvis"
              className="absolute inset-0 bg-black/30"
              onClick={() => setPanel((prev) => ({ ...prev, open: false, expanded: false, full: false }))}
            />
          ) : null}
          <div
            ref={dockRef}
            className="pointer-events-auto relative flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-md"
            style={{
              width: layout.panelWidth,
              maxWidth: "100%",
              height: layout.mode === "full" ? "min(70vh, 640px)" : panel.expanded || layout.mode === "drawer" ? "min(48vh, 420px)" : "auto",
              maxHeight: "70vh",
            }}
          >
            <div
              data-jarvis-toolbar-slot=""
              className="flex shrink-0 items-center border-b border-border bg-background px-2 py-1 empty:hidden"
            />
            <JarvisPanel
              layout={{ ...layout, expanded: panel.expanded || panel.full || layout.mode === "drawer" }}
              conversations={conversations.conversations}
              selected={selected}
              draft={draft}
              onDraft={setDraft}
              onSend={(text) => {
                setDraft("");
                void sendText(text, "text").then((result) => {
                  if (result?.reason === "signed_out") setDraft(text);
                });
              }}
              onStop={() => {
                void stopActiveTurn();
              }}
              onSuggestion={(text) => {
                setDraft("");
                void sendText(text, "text").then((result) => {
                  if (result?.reason === "signed_out") setDraft(text);
                });
              }}
              onSelectConversation={(id) =>
                setConversations((prev) => store.select(prev, id))
              }
              onCreateConversation={() =>
                setConversations((prev) => {
                  const created = store.create(prev);
                  const selected = store.selected(created);
                  const next = store.update(created, selected.id, { localDraft: true });
                  conversationsRef.current = next;
                  return next;
                })
              }
              onRenameConversation={(id, title) =>
                setConversations((prev) => store.rename(prev, id, title))
              }
              onDeleteConversation={(id) =>
                setConversations((prev) => store.remove(prev, id))
              }
              onDecide={async (decision) => {
                const confirmationId = selected?.pendingApproval?.confirmationId;
                if (!selected?.runId || !confirmationId) return;
                const result = await planner.resolveApproval({
                  runId: selected.runId,
                  confirmationId,
                  decision: decision === "approved" ? "approved" : "denied",
                  clientId: jarvisClientId(),
                });
                if (result?.skipped) return;
                persistConversation(reduceJarvisEvents(selected, result?.events || []));
              }}
              onClose={() => setPanel((prev) => ({ ...prev, open: false, full: false, expanded: false }))}
              onToggleFull={() =>
                setPanel((prev) => ({ ...prev, full: !prev.full, expanded: true }))
              }
              onToggleExpand={() =>
                setPanel((prev) => ({ ...prev, expanded: !prev.expanded, full: false }))
              }
              onFocusRef={(ref) => {
                if (!ref?.blockId || typeof window === "undefined") return;
                window.dispatchEvent(new CustomEvent("lychee-jarvis-reveal-block", { detail: ref }));
              }}
              micState={micState}
              level={level}
              onMic={() => void onMic()}
              onMute={() => {
                const next = !muted;
                setMuted(next);
                voiceRef.current?.mute(next);
              }}
              muted={muted}
              voiceHint={voiceHint}
              signedIn={Boolean(user)}
              wakeState={wake.state}
              wakeEnabled={wake.enabled}
              wakeReason={!user ? "signed_out" : wake.reason}
              onWakeToggle={(next) => void onWakeToggle(next)}
              voiceShortcutLabel={voiceShortcut.label}
              voiceShortcutEnabled={voiceShortcut.enabled}
              onVoiceShortcutEnabled={(next) => {
                const saved = writeVoiceShortcut(window.localStorage, { ...voiceShortcut, enabled: next });
                setVoiceShortcut(saved);
              }}
              contextChips={contextEpoch >= 0 ? publicContextChips(readBrowserClientContext()) : []}
            />
          </div>
        </div>
      ) : null}
      {showFloatingEntry ? (
        <div className="fixed bottom-4 left-1/2 z-[55] flex -translate-x-1/2 flex-col items-center gap-1">
          {wake.enabled ? (
            <p
              data-jarvis-wake-state={wake.state}
              className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground shadow-sm"
            >
              {wake.label}
            </p>
          ) : null}
          <JarvisEntryButton className="border border-border bg-background shadow-sm" />
        </div>
      ) : null}
    </JarvisContext.Provider>
  );
}
