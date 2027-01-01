"use client";

import { useEffect, useRef } from "react";
import { applyBrowserIntent } from "@/lib/jarvis/ui/applyBrowserIntent";
import {
  flushBrowserClientContext,
  jarvisActionActive,
  jarvisClientId,
  markJarvisAction,
  publishBrowserClientContext,
  readBrowserClientContext,
  subscribeBrowserClientContext,
  subscribeJarvisAction,
} from "@/lib/jarvis/ui/clientContext";
import { getTerminalHost, resolveVisibleTerminalSurface } from "@/lib/jarvis/terminals/viewStateStore";

const CONTEXT_DEBOUNCE_MS = 200;
const HEARTBEAT_VISIBLE_MS = 5000;
const HEARTBEAT_HIDDEN_MS = 30000;
const INTENT_POLL_MS = 150;
const INTENT_DRAIN_MS = 8000;

async function postJson(url, body, signal) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
    signal,
  });
  return { response, data: await response.json().catch(() => ({})) };
}

function readTerminalContext(clientId) {
  const surface = resolveVisibleTerminalSurface();
  const terminal = surface ? getTerminalHost(surface, clientId) || getTerminalHost(surface) : null;
  const state = terminal?.read?.() || null;
  return {
    surface,
    terminal: state
      ? {
          surface,
          marketId: state.selectedMarketId || state.seedId || state.conditionId || "",
          categoryId: state.categoryId || "",
          projection: state.projection || "",
          selectedId: state.selectedId || state.selectedSignalId || "",
          feed: state.feed || "",
          tab: state.tab || "",
          zoom: state.zoom,
          center: state.center,
        }
      : null,
  };
}

export function JarvisClientBridge({
  enabled = false,
  signedIn = false,
  interactive = false,
  panelOpen = false,
}) {
  const interactiveRef = useRef(interactive);
  const panelOpenRef = useRef(panelOpen);
  const wakePollRef = useRef(null);
  interactiveRef.current = interactive;
  panelOpenRef.current = panelOpen;

  useEffect(() => {
    if (interactive) wakePollRef.current?.();
  }, [interactive]);

  useEffect(() => {
    if (!enabled || !signedIn || typeof window === "undefined") return undefined;
    const clientId = jarvisClientId();
    const abort = new AbortController();
    let stopped = false;
    let authStopped = false;
    let contextInFlight = false;
    let intentInFlight = false;
    let contextQueued = false;
    let errorBackoffMs = 0;
    let drainUntil = 0;
    let wasInteractive = false;
    let debounceTimer = 0;
    let heartbeatTimer = 0;
    let intentTimer = 0;

    const stopAll = () => {
      stopped = true;
      authStopped = true;
      window.clearTimeout(debounceTimer);
      window.clearTimeout(heartbeatTimer);
      window.clearTimeout(intentTimer);
      abort.abort();
    };

    const noteAuth = (status) => {
      if (status === 401) {
        stopAll();
        return false;
      }
      return true;
    };

    let refreshing = false;
    const refreshLocalContext = () => {
      if (refreshing) return;
      refreshing = true;
      try {
        flushBrowserClientContext();
        const terminal = readTerminalContext(clientId);
        publishBrowserClientContext({
          clientId,
          route: window.location.pathname,
          surface: terminal.surface || "",
          terminal: terminal.terminal,
        });
      } finally {
        refreshing = false;
      }
    };

    const applyIntentBatch = async (items) => {
      if (!Array.isArray(items) || !items.length) return;
      markJarvisAction(20000);
      for (const intent of items) {
        let result = { applied: false, error: "workspace_apply_failed", readback: null };
        try {
          result = await applyBrowserIntent(intent, { clientId });
        } catch (error) {
          result = { applied: false, error: error?.message || "workspace_apply_failed", readback: null };
        }
        const retryable = new Set([
          "workspace_editor_unavailable",
          "chart_editor_unavailable",
          "project_mismatch",
          "view_unavailable",
        ]);
        const deadline = Date.now() + 20000;
        while (!result.applied && retryable.has(result.error) && Date.now() < deadline && !stopped) {
          await new Promise((resolve) => window.setTimeout(resolve, 150));
          try {
            result = await applyBrowserIntent(intent, { clientId });
          } catch (error) {
            result = { applied: false, error: error?.message || "workspace_apply_failed", readback: null };
          }
        }
        const ack = await postJson(
          "/api/jarvis/ui/intents",
          {
            clientId,
            operationId: intent.operationId,
            applied: result.applied,
            readback: result.readback,
            error: result.error || "",
          },
          abort.signal,
        );
        if (!noteAuth(ack.response.status)) return;
      }
    };

    const postContext = async () => {
      if (stopped || authStopped) return;
      if (contextInFlight) {
        contextQueued = true;
        return;
      }
      contextInFlight = true;
      try {
        refreshLocalContext();
        const { response, data } = await postJson(
          "/api/jarvis/ui/client-context",
          { clientId, context: readBrowserClientContext() },
          abort.signal,
        );
        if (!noteAuth(response.status)) return;
        if (!response.ok) {
          errorBackoffMs = Math.min(errorBackoffMs ? errorBackoffMs * 2 : 1000, 15000);
        } else {
          errorBackoffMs = 0;
          if (data?.intents?.length) await applyIntentBatch(data.intents);
        }
      } catch (error) {
        if (error?.name === "AbortError") return;
        errorBackoffMs = Math.min(errorBackoffMs ? errorBackoffMs * 2 : 1000, 15000);
      } finally {
        contextInFlight = false;
        if (contextQueued && !stopped && !authStopped) {
          contextQueued = false;
          void postContext();
        }
      }
    };

    const scheduleContext = () => {
      if (stopped || authStopped) return;
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void postContext();
      }, CONTEXT_DEBOUNCE_MS);
    };

    const scheduleHeartbeat = () => {
      if (stopped || authStopped) return;
      window.clearTimeout(heartbeatTimer);
      const hidden = document.visibilityState !== "visible";
      const delay = (hidden ? HEARTBEAT_HIDDEN_MS : HEARTBEAT_VISIBLE_MS) + errorBackoffMs;
      heartbeatTimer = window.setTimeout(() => {
        void postContext().finally(scheduleHeartbeat);
      }, delay);
    };

    const interactiveNow = () => {
      const active = Boolean(interactiveRef.current);
      if (active) {
        wasInteractive = true;
        drainUntil = Date.now() + INTENT_DRAIN_MS;
      } else if (wasInteractive) {
        wasInteractive = false;
        drainUntil = Date.now() + INTENT_DRAIN_MS;
      }
      return active || jarvisActionActive() || Date.now() < drainUntil;
    };

    const pollIntents = async () => {
      if (stopped || authStopped) return;
      const hidden = document.visibilityState !== "visible";
      const active = interactiveNow();
      if (!active) {
        intentTimer = 0;
        return;
      }
      if (hidden && !interactiveRef.current && !jarvisActionActive()) {
        intentTimer = window.setTimeout(() => {
          void pollIntents();
        }, 1000);
        return;
      }
      if (intentInFlight) return;
      intentInFlight = true;
      let delay = INTENT_POLL_MS + errorBackoffMs;
      try {
        const response = await fetch(`/api/jarvis/ui/intents?clientId=${encodeURIComponent(clientId)}`, {
          credentials: "same-origin",
          cache: "no-store",
          signal: abort.signal,
        });
        if (!noteAuth(response.status)) return;
        if (response.status === 304) {
          delay = INTENT_POLL_MS;
        } else if (!response.ok) {
          errorBackoffMs = Math.min(errorBackoffMs ? errorBackoffMs * 2 : 1000, 15000);
          delay = errorBackoffMs;
        } else {
          errorBackoffMs = 0;
          const data = await response.json();
          await applyIntentBatch(data.intents || []);
        }
      } catch (error) {
        if (error?.name === "AbortError") return;
        errorBackoffMs = Math.min(errorBackoffMs ? errorBackoffMs * 2 : 1000, 15000);
        delay = errorBackoffMs;
      } finally {
        intentInFlight = false;
        if (!stopped && !authStopped) {
          intentTimer = window.setTimeout(() => {
            void pollIntents();
          }, delay);
        }
      }
    };

    publishBrowserClientContext({
      clientId,
      route: window.location.pathname,
    });
    void postContext();
    scheduleHeartbeat();
    wakePollRef.current = () => {
      if (stopped || authStopped || intentInFlight) return;
      window.clearTimeout(intentTimer);
      void pollIntents();
    };
    if (interactiveNow()) wakePollRef.current();

    const unsubscribe = subscribeBrowserClientContext(() => {
      scheduleContext();
    });
    const unsubscribeAction = subscribeJarvisAction(() => {
      wakePollRef.current?.();
    });
    const onVisibility = () => {
      scheduleHeartbeat();
      if (interactiveRef.current) void postContext();
    };
    const onFlush = () => {
      if (refreshing) return;
      refreshLocalContext();
      void postContext();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("lychee-jarvis-flush-context", onFlush);

    return () => {
      unsubscribe();
      unsubscribeAction();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("lychee-jarvis-flush-context", onFlush);
      wakePollRef.current = null;
      stopAll();
    };
  }, [enabled, signedIn]);

  return null;
}
