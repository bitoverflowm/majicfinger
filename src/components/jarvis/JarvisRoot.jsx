"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useUser } from "@/lib/hooks";
import { createConversationStore } from "@/lib/jarvis/ui/conversationStore";
import { createJarvisId, nowIso } from "@/lib/jarvis/ui/ids";
import { reduceJarvisEvents } from "@/lib/jarvis/ui/eventReduce";
import { createPlannerClient } from "@/lib/jarvis/ui/plannerClient";
import {
  computePanelLayout,
  readPanelState,
  writePanelState,
} from "@/lib/jarvis/ui/panelLayout";
import { connectRealtimeBrowser } from "@/lib/jarvis/ui/realtimeBrowser";
import { createVoiceClient } from "@/lib/jarvis/ui/voiceClient";
import { JarvisContext } from "./JarvisContext";
import { JarvisEntryButton } from "./JarvisEntryButton";
import { JarvisPanel } from "./JarvisPanel";

const MARKETING_PATHS = new Set(["/", "/jarvis", "/charts", "/help", "/privacy", "/terms", "/university"]);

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

export function JarvisRoot({ enabled = false, children }) {
  const user = useUser();
  const pathname = usePathname();
  const store = useMemo(
    () =>
      createConversationStore(
        typeof window === "undefined" ? null : window.localStorage,
      ),
    [],
  );
  const planner = useMemo(() => createPlannerClient(), []);
  const [viewportWidth, setViewportWidth] = useState(1280);
  const [panel, setPanel] = useState({
    open: false,
    collapsed: false,
    full: false,
    width: 400,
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
  const voiceRef = useRef(null);
  const selectedRef = useRef(null);

  useEffect(() => {
    const storedPanel = readPanelState(window.localStorage);
    const storedConversations = store.load();
    setPanel(storedPanel);
    setConversations(storedConversations);
    setViewportWidth(window.innerWidth);
    setHydrated(true);
  }, [store]);

  useEffect(() => {
    if (!hydrated) return;
    writePanelState(window.localStorage, {
      ...panel,
      conversationId: conversations.selectedId,
    });
  }, [panel, conversations.selectedId, hydrated]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && panel.open) {
        setPanel((prev) => ({ ...prev, open: false, full: false }));
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "j") {
        event.preventDefault();
        setPanel((prev) => ({ ...prev, open: !prev.open }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel.open]);

  const layout = computePanelLayout({
    viewportWidth,
    open: panel.open,
    collapsed: panel.collapsed,
    full: panel.full,
    width: panel.width,
  });
  const marketingSurface = Boolean(pathname && MARKETING_PATHS.has(pathname));
  const reflowPx = marketingSurface ? 0 : layout.reflowPx;

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--jarvis-dock-width", `${reflowPx}px`);
    root.dataset.jarvisDock = reflowPx ? "open" : "closed";
    return () => {
      root.style.removeProperty("--jarvis-dock-width");
      delete root.dataset.jarvisDock;
    };
  }, [reflowPx]);

  const selected = store.selected(conversations);
  selectedRef.current = selected;

  const persistConversation = useCallback(
    (nextConversation) => {
      setConversations((prev) => store.update(prev, nextConversation.id, nextConversation));
    },
    [store],
  );

  const applyTurnResult = useCallback(
    (conversation, text, result) => {
      const withUser = {
        ...conversation,
        messages: [
          ...(conversation.messages || []),
          {
            id: createJarvisId("msg"),
            role: "user",
            content: text,
            createdAt: nowIso(),
          },
        ],
        title:
          conversation.messages?.length || conversation.title !== "New conversation"
            ? conversation.title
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
      const conversation = selectedRef.current;
      persistConversation({ ...conversation, runStatus: "queued" });
      try {
        const result = await planner.submitTurn({
          text,
          conversationId: conversation.id,
          source,
          ...extra,
        });
        if (result?.skipped) return result;
        const spoken = applyTurnResult(conversation, text, result);
        return { ...result, spokenText: spoken };
      } catch (error) {
        const signedOut = error.status === 401;
        persistConversation({
          ...conversation,
          runStatus: "error",
          messages: [
            ...(conversation.messages || []),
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
      }
    },
    [applyTurnResult, persistConversation, planner],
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
      onState: setMicState,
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

  const onMic = async () => {
    const voice = voiceRef.current;
    if (!voice) return;
    if (micState === "listening" || micState === "muted") {
      setVoiceHint(partial ? `Finalizing: ${partial}` : "Finalizing transcript");
      await voice.stopAndFinalize({ conversationId: selectedRef.current?.id });
      setPartial("");
      return;
    }
    if (micState === "speaking") {
      await voice.interrupt();
      return;
    }
    const started = await voice.start({
      conversationId: selectedRef.current?.id,
      pushToTalk: true,
    });
    if (!started.ok) {
      setVoiceHint("Microphone unavailable. Type your request.");
    } else if (started.transcription === "unavailable") {
      setVoiceHint("Listening locally. Transcription needs a server voice key. You can type.");
    } else {
      setVoiceHint("Listening. Tap the mic again to send.");
    }
  };

  const showFloatingEntry =
    enabled &&
    !panel.open &&
    pathname &&
    (!MARKETING_PATHS.has(pathname) || viewportWidth < 768);

  const value = {
    enabled,
    open: panel.open,
    toggle: () => setPanel((prev) => ({ ...prev, open: !prev.open, collapsed: false })),
  };

  return (
    <JarvisContext.Provider value={value}>
      <div
        className="min-h-svh"
        style={
          reflowPx
            ? { width: `calc(100% - ${reflowPx}px)` }
            : undefined
        }
        data-jarvis-shell={layout.mode}
      >
        {children}
      </div>
      {enabled && panel.open ? (
        <div
          className={`fixed bottom-0 right-0 z-[90] ${
            layout.overlay ? "left-0 top-0" : "top-14"
          }`}
          style={layout.overlay ? undefined : { width: layout.panelWidth }}
        >
          {layout.mode === "drawer" ? (
            <button
              type="button"
              aria-label="Dismiss Jarvis"
              className="absolute inset-0 bg-black/30"
              onClick={() => setPanel((prev) => ({ ...prev, open: false }))}
            />
          ) : null}
          <div className="relative ml-auto h-full" style={{ width: layout.panelWidth }}>
            <JarvisPanel
              layout={layout}
              conversations={conversations.conversations}
              selected={selected}
              draft={draft}
              onDraft={setDraft}
              onSend={(text) => {
                void sendText(text, "text").then((result) => {
                  if (!result || result.reason !== "signed_out") setDraft("");
                });
              }}
              onStop={() => {
                if (selected?.runId) void planner.cancelRun(selected.runId);
              }}
              onSuggestion={(text) => {
                void sendText(text, "text").then((result) => {
                  if (!result || result.reason !== "signed_out") setDraft("");
                });
              }}
              onSelectConversation={(id) =>
                setConversations((prev) => store.select(prev, id))
              }
              onCreateConversation={() =>
                setConversations((prev) => store.create(prev))
              }
              onRenameConversation={(id, title) =>
                setConversations((prev) => store.rename(prev, id, title))
              }
              onDeleteConversation={(id) =>
                setConversations((prev) => store.remove(prev, id))
              }
              onDecide={async (decision) => {
                if (!selected?.runId) return;
                const result = await planner.resolveApproval({
                  runId: selected.runId,
                  decision,
                  confirmationId: selected.pendingApproval?.confirmationId,
                });
                persistConversation(reduceJarvisEvents(selected, result?.events || []));
              }}
              onClose={() => setPanel((prev) => ({ ...prev, open: false, full: false }))}
              onToggleFull={() =>
                setPanel((prev) => ({ ...prev, full: !prev.full, collapsed: false }))
              }
              onToggleCollapsed={() =>
                setPanel((prev) => ({ ...prev, collapsed: !prev.collapsed, full: false }))
              }
              onResizeStart={(event) => {
                event.preventDefault();
                const startX = event.clientX;
                const startWidth = panel.width;
                const onMove = (moveEvent) => {
                  const next = startWidth + (startX - moveEvent.clientX);
                  setPanel((prev) => ({ ...prev, width: next }));
                };
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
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
            />
          </div>
        </div>
      ) : null}
      {showFloatingEntry ? (
        <div className="fixed bottom-4 right-4 z-[55]">
          <JarvisEntryButton className="border border-border bg-background shadow-sm" />
        </div>
      ) : null}
    </JarvisContext.Provider>
  );
}
