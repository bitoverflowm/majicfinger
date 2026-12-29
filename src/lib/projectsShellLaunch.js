import { createWorkspaceProject } from "@/lib/workspaceDashboardClient";
import { rememberWorkspaceProject } from "@/lib/workspaceProjectScope";
import { dashboardUrlForProject } from "@/components/projects/workspaceProjectContext";
import { terminalProjectDraft } from "@/components/terminals/openTerminalTab";
import { KALSHI_POLYMARKET_COMPARE_DEFAULT_NAME } from "@/lib/kalshiPolymarketCompareDashboard";

/** Query key for Projects → dashboard product surfaces (Historical / Present / Markets / Holders). */
export const SHELL_SURFACE_PARAM = "surface";

export const SHELL_SURFACES = {
  historical: "historical",
  present: "present",
  markets: "markets",
  holders: "holders",
  integrations: "integrations",
  kalshiVsPolymarket: "kalshi-vs-polymarket",
};

/** Shared product ids/labels for Projects tabs + blank-dashboard shortcuts. */
export const SHELL_PRODUCTS = [
  { id: "war-room", label: "War Room" },
  { id: "historical", label: "Historical" },
  { id: "present", label: "The Present" },
  { id: "markets", label: "Markets" },
  { id: "holders", label: "Holders" },
  { id: "kalshi-vs-polymarket", label: "Kalshi vs Polymarket" },
  { id: "integrations", label: "Integrations" },
];

const BROWSE_MODE_KEY = "lychee:holderTerminal:browseMode";
const COMPARE_BOOT_KEY = "lychee:shellStartKalshiVsPolymarket";
/** Remount-safe boot for Historical / Present curated Connect (survives Strict Mode + ProjectMount). */
const CURATED_CONNECT_BOOT_KEY = "lychee:shellCuratedConnectBoot";

export function preferHolderBrowseMode(mode) {
  if (mode !== "markets" && mode !== "holders") return;
  try {
    window.localStorage.setItem(BROWSE_MODE_KEY, mode);
  } catch {
    /* storage blocked */
  }
}

/** Mark the next dashboard boot to open the Kalshi vs Polymarket compare fast track. */
export function markShellKalshiCompareBoot() {
  try {
    window.sessionStorage.setItem(COMPARE_BOOT_KEY, "1");
  } catch {
    /* storage blocked */
  }
}

/** Consume a one-shot Kalshi vs Polymarket compare boot flag. */
export function consumeShellKalshiCompareBoot() {
  try {
    if (window.sessionStorage.getItem(COMPARE_BOOT_KEY) !== "1") return false;
    window.sessionStorage.removeItem(COMPARE_BOOT_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Arm Historical / Present Connect open across remounts.
 * Keep until Connect closes — do not consume on first effect tick (Strict Mode).
 * @param {"historical" | "present"} surface
 */
export function markShellCuratedConnectBoot(surface) {
  if (surface !== "historical" && surface !== "present") return;
  try {
    window.sessionStorage.setItem(CURATED_CONNECT_BOOT_KEY, surface);
  } catch {
    /* storage blocked */
  }
}

/** @returns {"historical" | "present" | null} */
export function peekShellCuratedConnectBoot() {
  try {
    const value = String(window.sessionStorage.getItem(CURATED_CONNECT_BOOT_KEY) || "").trim();
    return value === "historical" || value === "present" ? value : null;
  } catch {
    return null;
  }
}

/** Clear curated Connect boot after the dialog has been dismissed. */
export function consumeShellCuratedConnectBoot() {
  const value = peekShellCuratedConnectBoot();
  try {
    window.sessionStorage.removeItem(CURATED_CONNECT_BOOT_KEY);
  } catch {
    /* storage blocked */
  }
  return value;
}

function withSurface(url, surface) {
  const next = new URL(url, typeof window !== "undefined" ? window.location.origin : "http://localhost");
  if (surface) next.searchParams.set(SHELL_SURFACE_PARAM, surface);
  return `${next.pathname}${next.search}`;
}

/**
 * Open or create a dashboard for a Projects shell product tab.
 * @returns {Promise<{ ok: true, href: string } | { ok: false, status?: number, message: string }>}
 */
export async function launchShellProduct({ id, userId }) {
  if (id === "war-room") {
    return { ok: true, href: "/war-room" };
  }

  if (id === "kalshi-vs-polymarket") {
    markShellKalshiCompareBoot();
    const created = await createWorkspaceProject({
      name: KALSHI_POLYMARKET_COMPARE_DEFAULT_NAME,
      kind: "dashboard",
    });
    if (!created.ok) return { ok: false, status: created.status, message: created.message };
    rememberWorkspaceProject(userId, { id: created.data.id, scope: created.data.localScope });
    return {
      ok: true,
      href: withSurface(dashboardUrlForProject(created.data.id), SHELL_SURFACES.kalshiVsPolymarket),
    };
  }

  if (id === "integrations") {
    const created = await createWorkspaceProject({ name: "Integrations", kind: "dashboard" });
    if (!created.ok) return { ok: false, status: created.status, message: created.message };
    rememberWorkspaceProject(userId, { id: created.data.id, scope: created.data.localScope });
    return {
      ok: true,
      href: withSurface(dashboardUrlForProject(created.data.id), SHELL_SURFACES.integrations),
    };
  }

  if (id === "historical" || id === "present") {
    const name = id === "historical" ? "Historical" : "The Present";
    const created = await createWorkspaceProject({ name, kind: "dashboard" });
    if (!created.ok) return { ok: false, status: created.status, message: created.message };
    rememberWorkspaceProject(userId, { id: created.data.id, scope: created.data.localScope });
    // Durable across Strict Mode / ProjectMount remounts (URL surface alone is one-shot fragile).
    markShellCuratedConnectBoot(id);
    return {
      ok: true,
      href: withSurface(dashboardUrlForProject(created.data.id), SHELL_SURFACES[id]),
    };
  }

  if (id === "markets" || id === "holders") {
    preferHolderBrowseMode(id);
    const draft = terminalProjectDraft("holder");
    if (!draft) return { ok: false, message: "Holder Terminal is unavailable." };
    draft.name = id === "markets" ? "Markets" : "Holders";
    const created = await createWorkspaceProject(draft);
    if (!created.ok) return { ok: false, status: created.status, message: created.message };
    rememberWorkspaceProject(userId, { id: created.data.id, scope: created.data.localScope });
    return {
      ok: true,
      href: withSurface(dashboardUrlForProject(created.data.id), SHELL_SURFACES[id]),
    };
  }

  return { ok: false, message: "Unknown product." };
}

/** A newly opened project must not inherit a previous project's unfinished Connect dialog. */
export function clearPreviousShellBoot(id) {
  try {
    if (id !== "historical" && id !== "present") window.sessionStorage.removeItem(CURATED_CONNECT_BOOT_KEY);
    if (id !== "kalshi-vs-polymarket") window.sessionStorage.removeItem(COMPARE_BOOT_KEY);
  } catch {
    /* storage blocked */
  }
}

/** Read `?surface=` once for dashboard boot. */
export function readShellSurfaceParam(searchParams) {
  const value = String(searchParams?.get?.(SHELL_SURFACE_PARAM) || "").trim();
  return Object.values(SHELL_SURFACES).includes(value) ? value : null;
}
