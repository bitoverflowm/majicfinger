"use client";

import { useEffect, useRef } from "react";
import { applyBrowserIntent } from "@/lib/jarvis/ui/applyBrowserIntent";
import {
  jarvisClientId,
  publishBrowserClientContext,
  readBrowserClientContext,
} from "@/lib/jarvis/ui/clientContext";
import { getTerminalHost, resolveVisibleTerminalSurface } from "@/lib/jarvis/terminals/viewStateStore";

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  return response.json().catch(() => ({}));
}

export function JarvisClientBridge({ enabled = false, signedIn = false }) {
  const clientIdRef = useRef("");

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return undefined;
    const clientId = jarvisClientId();
    clientIdRef.current = clientId;
    publishBrowserClientContext({
      clientId,
      route: window.location.pathname,
    });

    const publish = async () => {
      const surface = resolveVisibleTerminalSurface();
      const terminal = surface ? getTerminalHost(surface, clientId) || getTerminalHost(surface) : null;
      const state = terminal?.read?.() || null;
      publishBrowserClientContext({
        clientId,
        route: window.location.pathname,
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
      });
      await postJson("/api/jarvis/ui/client-context", {
        clientId,
        context: readBrowserClientContext(),
      });
    };

    // Auth plus the project list can take seconds. Overlapping polls fill the
    // browser connection pool and leave the dashboard on its loading screen.
    let publishInFlight = false;
    let pollInFlight = false;
    const publishOnce = async () => {
      if (publishInFlight) return;
      publishInFlight = true;
      try {
        await publish();
      } finally {
        publishInFlight = false;
      }
    };
    void publishOnce();
    const timer = window.setInterval(() => {
      void publishOnce();
    }, 400);

    const poll = window.setInterval(async () => {
      if (pollInFlight) return;
      pollInFlight = true;
      try {
        const response = await fetch(`/api/jarvis/ui/intents?clientId=${encodeURIComponent(clientId)}`, {
          credentials: "same-origin",
        });
        if (!response.ok) return;
        const data = await response.json();
        for (const intent of data.intents || []) {
          const result = await applyBrowserIntent(intent, { clientId });
          await postJson("/api/jarvis/ui/intents", {
            clientId,
            operationId: intent.operationId,
            applied: result.applied,
            readback: result.readback,
            error: result.error || "",
          });
        }
      } catch {
        /* next poll */
      } finally {
        pollInFlight = false;
      }
    }, 300);

    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [enabled, signedIn]);

  return null;
}
