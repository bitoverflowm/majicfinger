/** Built product surfaces this workstream operates in place. */
export const TERMINAL_SURFACES = Object.freeze([
  "war-room",
  "markets",
  "holders",
  "kalshi-vs-polymarket",
  "social-signals",
  "historical",
  "present",
  "integrations",
  "dashboard",
  "projects",
  "connect-data",
]);

export const TERMINAL_SURFACE_ROUTES = Object.freeze({
  "war-room": "/war-room",
  markets: "/dashboard?surface=markets",
  holders: "/dashboard?surface=holders",
  "kalshi-vs-polymarket": "/dashboard?surface=kalshi-vs-polymarket",
  "social-signals": "/war-room",
  historical: "/dashboard?surface=historical",
  present: "/dashboard?surface=present",
  integrations: "/dashboard?surface=integrations",
  dashboard: "/dashboard",
  projects: "/dashboard/projects",
  "connect-data": "/dashboard",
});

export const WAR_ROOM_TABS = Object.freeze([
  "war-room",
  "past",
  "present",
  "markets",
  "holders",
  "kalshi-polymarket",
  "social-signals",
]);

export function isTerminalSurface(value) {
  return TERMINAL_SURFACES.includes(String(value || ""));
}
