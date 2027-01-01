export const JARVIS_PANEL_STORAGE_KEY = "lychee:jarvis:panel";
export const JARVIS_PANEL_MIN_WIDTH = 320;
export const JARVIS_PANEL_DEFAULT_WIDTH = 400;
export const JARVIS_PANEL_MAX_WIDTH = 560;
export const JARVIS_MOBILE_MAX_WIDTH = 767;
export const JARVIS_DOCK_MAX_WIDTH = 1120;
export const JARVIS_DOCK_LEGACY_WIDTHS = new Set([400, 720]);
export const JARVIS_DOCK_COLLAPSED_HEIGHT = 220;
export const JARVIS_DOCK_EXPANDED_HEIGHT = 520;

export function clampPanelWidth(width, viewportWidth = 1280) {
  const viewport = Number.isFinite(viewportWidth) ? viewportWidth : 1280;
  const max = Math.max(
    JARVIS_PANEL_MIN_WIDTH,
    Math.min(JARVIS_DOCK_MAX_WIDTH, Math.floor(viewport - 24)),
  );
  const raw = Number(width);
  const next = Number.isFinite(raw) ? raw : JARVIS_DOCK_MAX_WIDTH;
  return Math.min(max, Math.max(JARVIS_PANEL_MIN_WIDTH, Math.round(next)));
}

export function isMobileViewport(viewportWidth) {
  return Number(viewportWidth) <= JARVIS_MOBILE_MAX_WIDTH;
}

/**
 * Desktop: compact bottom dock centered in the workspace. No right-rail reflow.
 * Mobile: swipe-up drawer. Full view uses most of the viewport while leaving canvas visible when possible.
 */
export function computePanelLayout({
  viewportWidth = 1280,
  open = false,
  full = false,
  width = JARVIS_DOCK_MAX_WIDTH,
  expanded = false,
} = {}) {
  const mobile = isMobileViewport(viewportWidth);
  const dockWidth = clampPanelWidth(width, viewportWidth);

  if (!open) {
    return {
      mode: "closed",
      mobile,
      overlay: false,
      dockWidth: 0,
      panelWidth: 0,
      reflowPx: 0,
      insetPx: 0,
      coversKeyControls: false,
    };
  }

  if (full) {
    return {
      mode: "full",
      mobile,
      overlay: true,
      dockWidth: Math.min(viewportWidth, JARVIS_DOCK_MAX_WIDTH + 80),
      panelWidth: Math.min(viewportWidth, JARVIS_DOCK_MAX_WIDTH + 80),
      reflowPx: 0,
      insetPx: Math.min(560, Math.floor(viewportWidth > 0 ? 480 : 480)),
      coversKeyControls: false,
    };
  }

  if (mobile) {
    return {
      mode: "drawer",
      mobile: true,
      overlay: true,
      dockWidth: viewportWidth,
      panelWidth: viewportWidth,
      reflowPx: 0,
      insetPx: expanded ? 360 : 168,
      coversKeyControls: false,
    };
  }

  return {
    mode: "dock",
    mobile: false,
    overlay: true,
    dockWidth,
    panelWidth: dockWidth,
    reflowPx: 0,
    insetPx: expanded ? JARVIS_DOCK_EXPANDED_HEIGHT : JARVIS_DOCK_COLLAPSED_HEIGHT,
    coversKeyControls: false,
  };
}

export function readPanelState(storage) {
  const fallback = {
    open: false,
    full: false,
    expanded: false,
    width: JARVIS_DOCK_MAX_WIDTH,
    conversationId: null,
  };
  if (!storage || typeof storage.getItem !== "function") return fallback;
  try {
    const raw = storage.getItem(JARVIS_PANEL_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      open: Boolean(parsed.open),
      full: Boolean(parsed.full),
      expanded: Boolean(parsed.expanded || parsed.full),
      width: clampPanelWidth(
        !parsed.width || JARVIS_DOCK_LEGACY_WIDTHS.has(Number(parsed.width))
          ? JARVIS_DOCK_MAX_WIDTH
          : parsed.width,
      ),
      conversationId:
        typeof parsed.conversationId === "string" ? parsed.conversationId : null,
    };
  } catch {
    return fallback;
  }
}

export function writePanelState(storage, state) {
  if (!storage || typeof storage.setItem !== "function") return;
  const payload = {
    open: Boolean(state?.open),
    full: Boolean(state?.full),
    expanded: Boolean(state?.expanded || state?.full),
    width: clampPanelWidth(state?.width || JARVIS_DOCK_MAX_WIDTH),
    conversationId:
      typeof state?.conversationId === "string" ? state.conversationId : null,
  };
  try {
    storage.setItem(JARVIS_PANEL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
}
