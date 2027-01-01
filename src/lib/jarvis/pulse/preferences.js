import { PULSE_CONFIG_VERSION } from "./config.js";

export const DEFAULT_PULSE_PREFERENCES = Object.freeze({
  version: 1,
  schemaVersion: PULSE_CONFIG_VERSION,
  enabled: true,
  defaultLanding: "pulse",
  exchanges: [],
  categories: [],
  events: [],
  markets: [],
  subjects: [],
  assets: [],
  locations: [],
  watchlists: [],
  excludedTopics: [],
  insightTypes: [],
  thresholds: {},
  briefingDepth: "standard",
  presentation: {},
});

function strings(value) {
  return (Array.isArray(value) ? value : [])
    .map((item) => {
      if (item && typeof item === "object") {
        return {
          id: String(item.id || item.canonicalId || "").trim(),
          label: String(item.label || item.name || item.id || "").trim(),
        };
      }
      const text = String(item || "").trim();
      return text ? { id: text, label: text } : null;
    })
    .filter(Boolean)
    .slice(0, 40);
}

function topicList(value) {
  return (Array.isArray(value) ? value : [])
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, 40);
}

export function sanitizePulsePreferences(input = {}, previous = DEFAULT_PULSE_PREFERENCES) {
  const src = input && typeof input === "object" ? input : {};
  const base = previous && typeof previous === "object" ? previous : DEFAULT_PULSE_PREFERENCES;
  const enabled = src.enabled == null ? base.enabled !== false : Boolean(src.enabled);
  const defaultLanding = src.defaultLanding === "projects" || src.optOut === true || enabled === false
    ? "projects"
    : "pulse";
  return {
    version: Number(base.version || 1) + (src.bumpVersion ? 1 : 0) || 1,
    schemaVersion: PULSE_CONFIG_VERSION,
    enabled: defaultLanding === "pulse",
    defaultLanding,
    exchanges: strings(src.exchanges ?? base.exchanges).map((row) => ({
      id: row.id.toLowerCase(),
      label: row.label,
    })),
    categories: strings(src.categories ?? base.categories),
    events: strings(src.events ?? base.events),
    markets: strings(src.markets ?? base.markets),
    subjects: strings(src.subjects ?? base.subjects),
    assets: strings(src.assets ?? base.assets),
    locations: strings(src.locations ?? base.locations),
    watchlists: strings(src.watchlists ?? base.watchlists),
    excludedTopics: topicList(src.excludedTopics ?? base.excludedTopics),
    insightTypes: topicList(src.insightTypes ?? base.insightTypes),
    thresholds: src.thresholds && typeof src.thresholds === "object" ? { ...src.thresholds } : { ...(base.thresholds || {}) },
    briefingDepth: ["brief", "standard", "deep"].includes(src.briefingDepth) ? src.briefingDepth : base.briefingDepth || "standard",
    presentation: src.presentation && typeof src.presentation === "object" ? { ...src.presentation } : { ...(base.presentation || {}) },
  };
}

export function preferencesArePersonalized(prefs) {
  if (!prefs) return false;
  return Boolean(
    (prefs.exchanges || []).length ||
      (prefs.categories || []).length ||
      (prefs.events || []).length ||
      (prefs.markets || []).length ||
      (prefs.subjects || []).length ||
      (prefs.assets || []).length ||
      (prefs.locations || []).length ||
      (prefs.watchlists || []).length ||
      (prefs.excludedTopics || []).length ||
      (prefs.insightTypes || []).length,
  );
}

function haystack(candidate) {
  return [
    candidate.category,
    candidate.venue,
    candidate.title,
    candidate.eventTitle,
    candidate.marketTitle,
    candidate.subject,
    candidate.location,
    ...(candidate.tags || []),
  ]
    .map((item) => String(item || "").toLowerCase())
    .join(" ");
}

function matchesAny(text, rows) {
  return (rows || []).some((row) => {
    const needle = String(row.label || row.id || row || "").toLowerCase();
    return needle && text.includes(needle);
  });
}

function locationNeedles(row) {
  const label = String(row.label || row.id || row || "").toLowerCase();
  if (/\b(nyc|new york)\b/.test(label) || label.includes("nyc")) {
    return ["nyc", "new york", "new york city"];
  }
  return [label.replace(/\bweather\b/g, "").trim() || label].filter(Boolean);
}

function categoryNeedles(row) {
  const label = String(row.label || row.id || row || "").toLowerCase();
  if (label === "weather" || label.includes("weather")) return ["weather", "climate", "temperature", "temp"];
  return [label];
}

function matchesNeedles(text, rows, needlesFor) {
  return (rows || []).some((row) => needlesFor(row).some((needle) => needle && text.includes(needle)));
}

/** Narrow preferences are eligibility filters, not ranking boosts. */
export function candidatePassesPreferences(candidate, prefs) {
  if (!prefs || !preferencesArePersonalized(prefs)) return true;
  const text = haystack(candidate);
  if ((prefs.exchanges || []).length) {
    const venue = String(candidate.venue || "").toLowerCase();
    const allowed = prefs.exchanges.map((row) => String(row.id || row.label).toLowerCase());
    const ok = allowed.some((id) => venue.includes(id) || (id === "polymarket" && venue.includes("poly")) || (id === "kalshi" && venue.includes("kalshi")));
    if (!ok) return false;
  }
  if ((prefs.excludedTopics || []).some((topic) => text.includes(String(topic).toLowerCase()))) return false;
  if ((prefs.categories || []).length && !matchesNeedles(text, prefs.categories, categoryNeedles)) return false;
  if ((prefs.locations || []).length && !matchesNeedles(text, prefs.locations, locationNeedles)) return false;
  const named = [
    ...(prefs.events || []),
    ...(prefs.markets || []),
    ...(prefs.assets || []),
  ];
  const subjects = prefs.subjects || [];
  if (named.length && !matchesAny(text, named) && !(prefs.markets || []).some((row) => row.id && row.id === candidate.marketId)) {
    return false;
  }
  if (
    subjects.length &&
    !(prefs.categories || []).length &&
    !(prefs.locations || []).length &&
    !matchesAny(text, subjects)
  ) {
    return false;
  }
  if ((prefs.insightTypes || []).length && candidate.kind && !prefs.insightTypes.includes(candidate.kind)) return false;
  return true;
}

export function describePreferences(prefs) {
  if (!prefs?.enabled || prefs.defaultLanding === "projects") {
    return "Pulse is off. Sign-in opens Projects. You can re-enable Pulse from settings or by asking Jarvis.";
  }
  if (!preferencesArePersonalized(prefs)) {
    return "Pulse is on with the broad briefing. No personal filters are saved yet.";
  }
  const bits = [];
  if (prefs.exchanges?.length) bits.push(`exchanges ${prefs.exchanges.map((row) => row.label).join(", ")}`);
  if (prefs.locations?.length) bits.push(`locations ${prefs.locations.map((row) => row.label).join(", ")}`);
  if (prefs.categories?.length) bits.push(`categories ${prefs.categories.map((row) => row.label).join(", ")}`);
  if (prefs.excludedTopics?.length) bits.push(`excluding ${prefs.excludedTopics.join(", ")}`);
  if (prefs.insightTypes?.length) bits.push(`insight types ${prefs.insightTypes.join(", ")}`);
  return `Pulse is on and limited to ${bits.join("; ")}.`;
}

export function parsePreferenceUtterance(text) {
  const raw = String(text || "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return null;
  if (/take me straight to (my )?projects|turn pulse off|disable pulse|opt out/.test(lower)) {
    return { enabled: false, defaultLanding: "projects", bumpVersion: true };
  }
  if (/re-?enable pulse|turn pulse on|default landing pulse/.test(lower)) {
    return { enabled: true, defaultLanding: "pulse", bumpVersion: true };
  }
  const patch = { bumpVersion: true };
  if (/don't show sports|do not show sports|no sports|exclude sports/.test(lower)) {
    patch.excludedTopics = ["sports", "nfl", "nba", "mlb"];
  }
  if (/unusual whale|whale activity|large execution/.test(lower)) {
    patch.insightTypes = ["large_execution"];
  }
  const nyc = /nyc weather|new york(?: city)? weather/.test(lower);
  const polyOnly = /polymarket only|only polymarket|on polymarket/.test(lower);
  if (nyc) {
    patch.locations = [{ id: "nyc", label: "NYC weather" }];
    patch.categories = [{ id: "weather", label: "weather" }];
    patch.subjects = [{ id: "nyc-weather", label: "NYC weather" }];
  }
  if (polyOnly) {
    patch.exchanges = [{ id: "polymarket", label: "Polymarket" }];
  }
  if (nyc || polyOnly || patch.excludedTopics || patch.insightTypes) return patch;
  return null;
}
