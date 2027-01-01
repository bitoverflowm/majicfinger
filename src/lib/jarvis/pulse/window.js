import { PULSE_CAPS } from "./config.js";

export function captureUtcNow(now = new Date()) {
  return new Date(now).toISOString();
}

/**
 * First visit: previous 24 hours ending at captured UTC.
 * Returning visit: previous interactive visit/briefing → now.
 * Long absence: bounded lookback with an explicit disclosed start.
 */
export function resolveBriefingWindow({
  now = new Date(),
  lastInteractiveAt = null,
  lastBriefingAt = null,
  firstVisitLookbackHours = PULSE_CAPS.firstVisitLookbackHours,
  maxReturningLookbackHours = PULSE_CAPS.maxReturningLookbackHours,
} = {}) {
  const end = new Date(now);
  const endIso = end.toISOString();
  const prior = lastInteractiveAt || lastBriefingAt;
  if (!prior) {
    const start = new Date(end.getTime() - firstVisitLookbackHours * 3600 * 1000);
    return {
      kind: "first_visit",
      requestedStart: start.toISOString(),
      requestedEnd: endIso,
      disclosedStart: start.toISOString(),
      bounded: false,
      lookbackHours: firstVisitLookbackHours,
      label: `Previous ${firstVisitLookbackHours} hours ending ${endIso}`,
    };
  }
  const priorDate = new Date(prior);
  const elapsedHours = (end.getTime() - priorDate.getTime()) / 3600000;
  if (elapsedHours > maxReturningLookbackHours) {
    const start = new Date(end.getTime() - maxReturningLookbackHours * 3600 * 1000);
    return {
      kind: "returning_bounded",
      requestedStart: start.toISOString(),
      requestedEnd: endIso,
      disclosedStart: start.toISOString(),
      omittedBefore: priorDate.toISOString(),
      bounded: true,
      lookbackHours: maxReturningLookbackHours,
      label: `Last ${maxReturningLookbackHours} hours ending ${endIso}. Earlier time since ${priorDate.toISOString()} is outside this bounded lookback.`,
    };
  }
  return {
    kind: "returning",
    requestedStart: priorDate.toISOString(),
    requestedEnd: endIso,
    disclosedStart: priorDate.toISOString(),
    bounded: false,
    lookbackHours: Math.max(0, elapsedHours),
    label: `${priorDate.toISOString()} – ${endIso}`,
  };
}

export function coverageDoesNotAdvanceOnFailure(previous, next) {
  if (!next || next.ok === false) return previous || null;
  return next;
}

export function formatBriefingWindow(window, timeZone = "UTC") {
  if (!window) return "";
  const zone = timeZone || "UTC";
  const format = (iso) => {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };
  if (window.kind === "first_visit") {
    return `Previous ${window.lookbackHours || 24} hours, ${format(window.requestedStart)} – ${format(window.requestedEnd)} (${zone})`;
  }
  if (window.kind === "returning_bounded") {
    return `Last ${window.lookbackHours} hours, ${format(window.disclosedStart)} – ${format(window.requestedEnd)} (${zone}). Earlier time is outside this bounded lookback.`;
  }
  return `Since last visit, ${format(window.requestedStart)} – ${format(window.requestedEnd)} (${zone})`;
}
