export const JARVIS_PANEL_STORAGE_KEY = "lychee:jarvis:panel";
export const JARVIS_PANEL_MIN_WIDTH = 320;
export const JARVIS_PANEL_DEFAULT_WIDTH = 400;
export const JARVIS_PANEL_MAX_WIDTH = 560;
export const JARVIS_MOBILE_MAX_WIDTH = 767;

export function clampPanelWidth(width, viewportWidth = 1280) {
  const viewport = Number.isFinite(viewportWidth) ? viewportWidth : 1280;
  const max = Math.max(
    JARVIS_PANEL_MIN_WIDTH,
    Math.min(JARVIS_PANEL_MAX_WIDTH, Math.floor(viewport * 0.46)),
  );
  const raw = Number(width);
  const next = Number.isFinite(raw) ? raw : JARVIS_PANEL_DEFAULT_WIDTH;
  return Math.min(max, Math.max(JARVIS_PANEL_MIN_WIDTH, Math.round(next)));
}

export function isMobileViewport(viewportWidth) {
  return Number(viewportWidth) <= JARVIS_MOBILE_MAX_WIDTH;
}

/**
 * Desktop: right-side docking panel that reflows the product surface.
 * Mobile: full-width drawer. Full view uses the whole viewport.
 */
export function computePanelLayout({
  viewportWidth = 1280,
  open = false,
  collapsed = false,
  full = false,
  width = JARVIS_PANEL_DEFAULT_WIDTH,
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
      coversKeyControls: false,
    };
  }

  if (full) {
    return {
      mode: "full",
      mobile,
      overlay: true,
      dockWidth: viewportWidth,
      panelWidth: viewportWidth,
      reflowPx: 0,
      coversKeyControls: true,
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
      coversKeyControls: false,
    };
  }

  if (collapsed) {
    return {
      mode: "collapsed",
      mobile: false,
      overlay: false,
      dockWidth: 44,
      panelWidth: 44,
      reflowPx: 44,
      coversKeyControls: false,
    };
  }

  return {
    mode: "dock",
    mobile: false,
    overlay: false,
    dockWidth,
    panelWidth: dockWidth,
    reflowPx: dockWidth,
    coversKeyControls: false,
  };
}

export function readPanelState(storage) {
  const fallback = {
    open: false,
    collapsed: false,
    full: false,
    width: JARVIS_PANEL_DEFAULT_WIDTH,
    conversationId: null,
  };
  if (!storage || typeof storage.getItem !== "function") return fallback;
  try {
    const raw = storage.getItem(JARVIS_PANEL_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      open: Boolean(parsed.open),
      collapsed: Boolean(parsed.collapsed),
      full: Boolean(parsed.full),
      width: clampPanelWidth(parsed.width),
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
    collapsed: Boolean(state?.collapsed),
    full: Boolean(state?.full),
    width: clampPanelWidth(state?.width),
    conversationId:
      typeof state?.conversationId === "string" ? state.conversationId : null,
  };
  try {
    storage.setItem(JARVIS_PANEL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
}
