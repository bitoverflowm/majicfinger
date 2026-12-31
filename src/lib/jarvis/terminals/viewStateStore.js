import { applySurfaceControl } from "./apply.js";
import { defaultStateForSurface } from "./defaults.js";
import { isTerminalSurface } from "./surfaces.js";

const hosts = new Map();
const pending = [];
let activeClientId = "";
let activeRoute = "";
let commandSeq = 0;

function hostKey(surface, clientId) {
  return `${clientId || "default"}:${surface}`;
}

export function resetTerminalViewStore() {
  hosts.clear();
  pending.length = 0;
  activeClientId = "";
  activeRoute = "";
  commandSeq = 0;
}

export function setActiveTerminalClient({ clientId = "", route = "" } = {}) {
  activeClientId = String(clientId || "");
  activeRoute = String(route || "");
}

export function getActiveTerminalClient() {
  return { clientId: activeClientId, route: activeRoute };
}

function mergeReaders(parts) {
  return () => Object.assign({}, ...parts.map((part) => part.read() || {}));
}

function mergeWriters(parts) {
  return (next) => {
    for (const part of parts) part.write(next);
  };
}

function compositeHost(surface, clientId, parts) {
  return {
    surface,
    clientId,
    route: parts.map((part) => part.route).find(Boolean) || "",
    parts,
    read: mergeReaders(parts),
    write: mergeWriters(parts),
  };
}

export function registerTerminalHost(host) {
  if (!host || !isTerminalSurface(host.surface)) {
    throw new Error("Terminal host needs a known surface");
  }
  if (typeof host.read !== "function" || typeof host.write !== "function") {
    throw new Error("Terminal host needs read and write");
  }
  const clientId = String(host.clientId || activeClientId || "default");
  const key = hostKey(host.surface, clientId);
  const record = {
    surface: host.surface,
    clientId,
    route: String(host.route || ""),
    read: host.read,
    write: host.write,
  };
  const existing = hosts.get(key);
  const parts = existing?.parts ? [...existing.parts, record] : existing ? [existing, record] : [record];
  const composite = parts.length === 1 ? record : compositeHost(host.surface, clientId, parts);
  hosts.set(key, composite);
  if (!activeClientId) activeClientId = clientId;
  if (record.route) activeRoute = record.route;
  drainPendingFor(composite);
  return () => {
    const current = hosts.get(key);
    if (!current) return;
    const remaining = (current.parts || [current]).filter((part) => part !== record);
    if (!remaining.length) hosts.delete(key);
    else hosts.set(key, remaining.length === 1 ? remaining[0] : compositeHost(host.surface, clientId, remaining));
  };
}

export function getTerminalHost(surface, clientId = activeClientId) {
  const exact = hosts.get(hostKey(surface, clientId || "default"));
  if (exact) return exact;
  const fallback = hosts.get(hostKey(surface, "default"));
  if (fallback) return fallback;
  const matches = [...hosts.values()].filter((host) => host.surface === surface);
  if (!matches.length) return null;
  if (!clientId || clientId === "default") return matches[0];
  // Product views register as "browser". A Jarvis client id still reads that open view.
  return matches.find((host) => host.clientId === "browser") || (matches.length === 1 ? matches[0] : null);
}

const WAR_ROOM_TAB_SURFACE = Object.freeze({
  "war-room": "war-room",
  past: "historical",
  present: "present",
  markets: "markets",
  holders: "holders",
  "kalshi-polymarket": "kalshi-vs-polymarket",
  "social-signals": "social-signals",
});

function hostState(surface) {
  const host = getTerminalHost(surface);
  if (!host) return null;
  try {
    return host.read() || {};
  } catch {
    return {};
  }
}

/** Surface the signed-in view is actually showing, not the first registered host. */
export function resolveVisibleTerminalSurface() {
  const war = hostState("war-room");
  if (war) {
    const mapped = WAR_ROOM_TAB_SURFACE[war.tab] || "war-room";
    if (mapped === "kalshi-vs-polymarket") {
      const compare = hostState("kalshi-vs-polymarket");
      if (compare && (compare.open || compare.embedded)) return "kalshi-vs-polymarket";
      return "war-room";
    }
    if (mapped === "social-signals" && getTerminalHost("social-signals")) return "social-signals";
    if (mapped !== "war-room" && getTerminalHost(mapped)) return mapped;
    return "war-room";
  }

  const compare = hostState("kalshi-vs-polymarket");
  if (compare && (compare.open || compare.embedded)) return "kalshi-vs-polymarket";

  if (getTerminalHost("social-signals") && typeof window !== "undefined" && String(window.location?.pathname || "").startsWith("/war-room")) {
    return "social-signals";
  }

  const holders = hostState("holders");
  const markets = hostState("markets");
  const browseMode = holders?.browseMode || markets?.browseMode || "";
  if (browseMode === "holders" && getTerminalHost("holders")) return "holders";
  if (getTerminalHost("markets")) return "markets";
  if (getTerminalHost("holders")) return "holders";

  for (const surface of ["historical", "present", "integrations", "connect-data", "projects", "dashboard"]) {
    if (getTerminalHost(surface)) return surface;
  }
  return listRegisteredTerminalHosts()[0]?.surface || "";
}

export function listRegisteredTerminalHosts() {
  return [...hosts.values()].map((host) => ({
    surface: host.surface,
    clientId: host.clientId,
    route: host.route,
  }));
}

export function queueTerminalCommand(command) {
  pending.push(command);
  return pending.length;
}

export function peekPendingTerminalCommands() {
  return pending.slice();
}

function drainPendingFor(host) {
  for (let i = 0; i < pending.length; ) {
    const command = pending[i];
    const sameClient = !command.clientId || command.clientId === host.clientId;
    if (command.surface === host.surface && sameClient) {
      pending.splice(i, 1);
      const current = host.read() || defaultStateForSurface(host.surface);
      if (typeof command.run === "function") {
        command.run(host, current);
        continue;
      }
      const control = command.kind === "open" ? "open" : command.control;
      if (!control) continue;
      const applied = applySurfaceControl(host.surface, current, control, command.args || {});
      if (applied.ok) host.write(applied.state);
    } else {
      i += 1;
    }
  }
}

export function nextTerminalOperationId() {
  commandSeq += 1;
  return `term-op-${commandSeq}`;
}

export function createMemoryTerminalHost(surface, { clientId = "test-client", route = "", state } = {}) {
  let current = state ? { ...state } : defaultStateForSurface(surface);
  const host = {
    surface,
    clientId,
    route: route || current?.route || "",
    read: () => current,
    write: (next) => {
      current = next;
    },
  };
  const unregister = registerTerminalHost(host);
  return {
    host,
    read: () => current,
    unregister,
  };
}
