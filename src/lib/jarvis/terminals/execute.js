import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { capabilityResultSchema } from "../contract/result.js";
import { applySurfaceControl, overlayUnavailable } from "./apply.js";
import { defaultStateForSurface } from "./defaults.js";
import {
  getActiveTerminalClient,
  getTerminalHost,
  nextTerminalOperationId,
  queueTerminalCommand,
} from "./viewStateStore.js";
import { TERMINAL_SURFACE_ROUTES, isTerminalSurface } from "./surfaces.js";
import { controlById, controlsForSurface } from "./controlManifest.js";

function result(partial) {
  return capabilityResultSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    operationId: partial.operationId || nextTerminalOperationId(),
    refs: partial.refs || [],
    sources: partial.sources || [],
    ...partial,
  });
}

function terminalRef(surface, projectId) {
  const allowed = new Set([
    "war-room",
    "markets",
    "holders",
    "kalshi-vs-polymarket",
    "social-signals",
    "historical",
    "present",
    "integrations",
  ]);
  if (!allowed.has(surface)) return [];
  return [{ kind: "terminal", surface, ...(projectId ? { projectId } : {}) }];
}

function resolveSurface(input = {}) {
  const surface = String(input.surface || input.target?.surface || "").trim();
  return isTerminalSurface(surface) ? surface : "";
}

function staleClient(args, host) {
  const requested = String(args.clientId || "").trim();
  if (!requested) return null;
  const active = getActiveTerminalClient();
  if (host && host.clientId && host.clientId !== requested && host.clientId !== "default") {
    return result({
      status: "error",
      capabilityId: args.capabilityId || "terminal.apply_controls",
      explanation: "The requested client is stale or not the active terminal session.",
      errorCode: "stale_client",
    });
  }
  if (active.clientId && active.clientId !== requested) {
    return result({
      status: "error",
      capabilityId: args.capabilityId || "terminal.apply_controls",
      explanation: "The requested client is stale or not the active terminal session.",
      errorCode: "stale_client",
    });
  }
  return null;
}

function pendingResult(capabilityId, surface, explanation) {
  return result({
    status: "partial",
    capabilityId,
    explanation,
    errorCode: "ui_pending",
    refs: terminalRef(surface),
    followUp: "Reconnect the product view to apply the queued view command.",
    data: { pending: true, surface, href: TERMINAL_SURFACE_ROUTES[surface] || "" },
  });
}

const WAR_ROOM_TAB_FOR_SURFACE = Object.freeze({
  markets: "markets",
  holders: "holders",
  "kalshi-vs-polymarket": "kalshi-polymarket",
  "social-signals": "social-signals",
  historical: "past",
  present: "present",
});

function navigateBrowserToSurface(surface) {
  if (typeof window === "undefined") return;
  try {
    if (surface === "historical" || surface === "present") {
      window.sessionStorage.setItem("lychee:shellCuratedConnectBoot", surface);
    }
    if (surface === "kalshi-vs-polymarket") {
      window.sessionStorage.setItem("lychee:shellStartKalshiVsPolymarket", "1");
    }
  } catch {
    /* storage blocked */
  }
  const href = TERMINAL_SURFACE_ROUTES[surface];
  if (!href) return;
  const current = `${window.location.pathname}${window.location.search}`;
  if (surface === "war-room" || surface === "social-signals") {
    if (window.location.pathname === "/war-room" || window.location.pathname.startsWith("/war-room/")) return;
  } else if (window.location.pathname.startsWith("/dashboard")) {
    const params = new URLSearchParams(window.location.search);
    if (surface === "dashboard" || surface === "connect-data" || surface === "integrations") return;
    if (params.get("surface") === surface) return;
  } else if (current === href) {
    return;
  }
  window.location.assign(href);
}

function revealWarRoomTab(surface) {
  const tab = WAR_ROOM_TAB_FOR_SURFACE[surface];
  if (!tab) return;
  const war = getTerminalHost("war-room");
  if (!war) return;
  const applied = applySurfaceControl("war-room", war.read() || defaultStateForSurface("war-room"), "select_tab", { tab });
  if (applied.ok) war.write(applied.state);
}

export function openTerminal(args = {}) {
  const capabilityId = "terminal.open";
  const surface = resolveSurface(args);
  if (!surface) {
    return result({
      status: "needs_clarification",
      capabilityId,
      explanation: "Open a built product surface by id.",
    });
  }
  const stale = staleClient({ ...args, capabilityId }, getTerminalHost(surface, args.clientId));
  if (stale) return stale;
  const host = getTerminalHost(surface, args.clientId);
  if (!host) {
    queueTerminalCommand({ surface, clientId: args.clientId || "", kind: "open", args });
    revealWarRoomTab(surface);
    navigateBrowserToSurface(surface);
    return pendingResult(capabilityId, surface, `Queued opening ${surface} until that view is connected.`);
  }
  const applied = applySurfaceControl(surface, host.read() || defaultStateForSurface(surface), "open", args);
  if (!applied.ok) {
    return result({
      status: applied.status,
      capabilityId,
      explanation: applied.explanation,
      errorCode: applied.errorCode,
      data: host.read(),
    });
  }
  host.write(applied.state);
  revealWarRoomTab(surface);
  return result({
    status: "success",
    capabilityId,
    explanation: applied.explanation,
    refs: terminalRef(surface, args.projectId),
    data: host.read(),
  });
}

export function readTerminalState(args = {}) {
  const capabilityId = "terminal.read_state";
  const surface = resolveSurface(args);
  if (!surface) {
    return result({
      status: "needs_clarification",
      capabilityId,
      explanation: "Read a built product surface by id.",
    });
  }
  const host = getTerminalHost(surface, args.clientId);
  if (!host) {
    return pendingResult(capabilityId, surface, `${surface} is not connected, so view state cannot be read yet.`);
  }
  return result({
    status: "success",
    capabilityId,
    explanation: `Read ${surface} view state.`,
    refs: terminalRef(surface, args.projectId),
    data: host.read(),
  });
}

export function applyTerminalControls(args = {}) {
  const capabilityId = args.capabilityId || "terminal.apply_controls";
  const surface = resolveSurface(args);
  const control = String(args.control || args.controlId || "").trim();
  if (!surface) {
    return result({
      status: "needs_clarification",
      capabilityId,
      explanation: "Apply controls on a built product surface.",
    });
  }
  if (!control) {
    return result({
      status: "needs_clarification",
      capabilityId,
      explanation: "Provide a control id from the terminal manifest.",
    });
  }
  const manifest = controlById(`${surface}.${control}`) || controlById(control);
  if (manifest?.productStatus === "unavailable" && control !== "toggle_overlay" && control !== "set_alert_threshold") {
    return result({
      status: "unavailable",
      capabilityId,
      explanation: manifest.unavailableReason || `${control} is unavailable.`,
      data: { control },
    });
  }
  if (surface === "war-room" && (control === "toggle_overlay" || capabilityId === "map.toggle_supported_layer")) {
    const blocked = overlayUnavailable(args.layerId || args.layer || args.args?.layerId || args.args?.layer);
    if (blocked) {
      return result({
        status: "unavailable",
        capabilityId,
        explanation: blocked.explanation,
        errorCode: blocked.errorCode,
        data: { layerId: blocked.layerId, overlays: {} },
      });
    }
  }
  if (surface === "war-room" && control === "set_alert_threshold") {
    return result({
      status: "unavailable",
      capabilityId,
      explanation:
        "War Room cannot set a trade-notional alert. src/components/warRoom/WarRoomMarketChart.tsx only displays the BIG mark. src/components/warRoom/tradesFeedModel.ts computes notional as fill price times size and marks BIG at the fixed $2,500 display threshold. The tape has no threshold input.",
      errorCode: "alert_control_absent",
    });
  }
  const host = getTerminalHost(surface, args.clientId);
  const stale = staleClient({ ...args, capabilityId }, host);
  if (stale) return stale;
  if (!host) {
    queueTerminalCommand({ surface, clientId: args.clientId || "", kind: "apply", control, args });
    revealWarRoomTab(surface);
    navigateBrowserToSurface(surface);
    return pendingResult(capabilityId, surface, `Queued ${surface}.${control} until that view is connected.`);
  }
  const current = host.read() || defaultStateForSurface(surface);
  const applied = applySurfaceControl(surface, current, control, args.args || args);
  if (!applied.ok) {
    return result({
      status: applied.status,
      capabilityId,
      explanation: applied.explanation,
      errorCode: applied.errorCode,
      refs: terminalRef(surface, args.projectId),
      data: { state: host.read(), control, layerId: applied.layerId, displayThresholdUsd: applied.displayThresholdUsd },
    });
  }
  host.write(applied.state);
  return result({
    status: "success",
    capabilityId,
    explanation: applied.explanation,
    refs: terminalRef(surface, args.projectId),
    data: { state: host.read(), control, handoff: applied.handoff },
  });
}

export function setMapView(args = {}) {
  return applyTerminalControls({
    ...args,
    surface: args.surface || "war-room",
    control: "set_view",
    capabilityId: "map.set_view",
  });
}

export function setMapProjection(args = {}) {
  return applyTerminalControls({
    ...args,
    surface: args.surface || "war-room",
    control: "set_projection",
    capabilityId: "map.set_projection",
  });
}

export function setMapFilters(args = {}) {
  const surface = args.surface || "war-room";
  if (args.categoryId != null || args.category != null) {
    return applyTerminalControls({
      ...args,
      surface,
      control: "set_category",
      categoryId: args.categoryId || args.category,
      capabilityId: "map.set_filters",
    });
  }
  if (args.feed || args.exploreFeedId) {
    return applyTerminalControls({
      ...args,
      surface,
      control: surface === "war-room" ? "set_explore_feed" : "set_feed",
      feed: args.feed || args.exploreFeedId,
      capabilityId: "map.set_filters",
    });
  }
  if (args.venue || args.kalshi != null || args.polymarket != null || args.both) {
    return applyTerminalControls({
      ...args,
      surface: "war-room",
      control: "set_venues",
      capabilityId: "map.set_filters",
    });
  }
  return result({
    status: "needs_clarification",
    capabilityId: "map.set_filters",
    explanation: "Map filters need a category, feed, or venue.",
  });
}

export function toggleSupportedLayer(args = {}) {
  return applyTerminalControls({
    ...args,
    surface: args.surface || "war-room",
    control: "toggle_overlay",
    capabilityId: "map.toggle_supported_layer",
    layerId: args.layerId || args.layer,
  });
}

export const TERMINAL_EXECUTORS = Object.freeze({
  "terminal.open": openTerminal,
  "terminal.read_state": readTerminalState,
  "terminal.apply_controls": applyTerminalControls,
  "map.set_view": setMapView,
  "map.set_projection": setMapProjection,
  "map.set_filters": setMapFilters,
  "map.toggle_supported_layer": toggleSupportedLayer,
});

export function executeTerminalCapability(capabilityId, args = {}) {
  const executor = TERMINAL_EXECUTORS[capabilityId];
  if (!executor) {
    return result({
      status: "error",
      capabilityId: capabilityId || "terminal.apply_controls",
      explanation: `No terminal executor for ${capabilityId}.`,
    });
  }
  return executor(args);
}

export function listSurfaceControls(surface) {
  return controlsForSurface(surface);
}
