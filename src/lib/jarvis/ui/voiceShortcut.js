export const JARVIS_VOICE_SHORTCUT_KEY = "lychee.jarvis.voiceShortcut";
export const DEFAULT_VOICE_SHORTCUT = Object.freeze({
  key: "j",
  shift: true,
  alt: false,
  meta: false,
  ctrl: false,
  enabled: true,
  label: "Shift+J",
});

const EDITABLE_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable='true']",
  "[contenteditable='']",
  "[role='textbox']",
  "[data-jarvis-composer='true']",
  ".dvn-scroll-inner",
  "[data-testid='data-grid-canvas']",
  ".gdg-input",
  "[data-chart-text-editor]",
  "[data-chart-editable-text]",
].join(",");

export function formatShortcut(shortcut = DEFAULT_VOICE_SHORTCUT) {
  const parts = [];
  if (shortcut.ctrl) parts.push("Ctrl");
  if (shortcut.meta) parts.push("Cmd");
  if (shortcut.alt) parts.push("Alt");
  if (shortcut.shift) parts.push("Shift");
  parts.push(String(shortcut.key || "j").toUpperCase());
  return parts.join("+");
}

export function readVoiceShortcut(storage) {
  try {
    const raw = storage?.getItem?.(JARVIS_VOICE_SHORTCUT_KEY);
    if (!raw) return { ...DEFAULT_VOICE_SHORTCUT };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_VOICE_SHORTCUT,
      ...parsed,
      key: String(parsed.key || "j").toLowerCase().slice(0, 12),
      enabled: parsed.enabled !== false,
      label: formatShortcut({ ...DEFAULT_VOICE_SHORTCUT, ...parsed }),
    };
  } catch {
    return { ...DEFAULT_VOICE_SHORTCUT };
  }
}

export function writeVoiceShortcut(storage, shortcut) {
  const next = {
    ...DEFAULT_VOICE_SHORTCUT,
    ...shortcut,
    key: String(shortcut?.key || "j").toLowerCase().slice(0, 12),
    enabled: shortcut?.enabled !== false,
  };
  next.label = formatShortcut(next);
  storage?.setItem?.(JARVIS_VOICE_SHORTCUT_KEY, JSON.stringify(next));
  return next;
}

function nodeConsumesKeys(node) {
  if (!node || typeof node.closest !== "function") return false;
  if (node.closest(EDITABLE_SELECTOR)) return true;
  if (node.closest("[role='dialog'], [aria-modal='true'], [data-chart-text-editor]")) return true;
  const tag = String(node.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  if (node.isContentEditable) return true;
  return false;
}

export function shouldIgnoreVoiceShortcut(event, { enabled = true, featureEnabled = true, activeTab = true } = {}) {
  if (!featureEnabled || !enabled || !activeTab) return true;
  if (!event || event.defaultPrevented) return true;
  if (event.repeat) return true;
  if (event.isComposing || event.keyCode === 229) return true;
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  const target = event.target;
  if (nodeConsumesKeys(target)) return true;
  if (typeof document !== "undefined" && nodeConsumesKeys(document.activeElement)) return true;
  return false;
}

export function matchesVoiceShortcut(event, shortcut = DEFAULT_VOICE_SHORTCUT) {
  if (!shortcut?.enabled) return false;
  if (String(event.key || "").toLowerCase() !== String(shortcut.key || "j").toLowerCase()) return false;
  if (Boolean(event.shiftKey) !== Boolean(shortcut.shift)) return false;
  if (Boolean(event.altKey) !== Boolean(shortcut.alt)) return false;
  if (Boolean(event.metaKey) !== Boolean(shortcut.meta)) return false;
  if (Boolean(event.ctrlKey) !== Boolean(shortcut.ctrl)) return false;
  return true;
}

export function shortcutMicAction(micState) {
  if (micState === "connecting" || micState === "permission_requesting" || micState === "transcribing") {
    return "suppress";
  }
  if (micState === "listening" || micState === "muted") return "finalize";
  if (micState === "speaking" || micState === "thinking") return "interrupt";
  return "start";
}
