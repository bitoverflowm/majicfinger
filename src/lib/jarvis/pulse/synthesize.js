import { PULSE_CAPS } from "./config.js";
import { formatCoverageLine } from "./presentation.js";
import { formatBriefingWindow } from "./window.js";

function evidencePacket({ findings, coverage, window, prefs }) {
  return {
    window: {
      kind: window?.kind,
      label: formatBriefingWindow(window),
      requestedStart: window?.requestedStart,
      requestedEnd: window?.requestedEnd,
    },
    preferences: {
      exchanges: prefs?.exchanges || [],
      categories: prefs?.categories || [],
      locations: prefs?.locations || [],
    },
    coverage,
    findings: (findings || []).map((finding) => ({
      id: finding.id,
      kind: finding.kind,
      venue: finding.venue,
      title: finding.title,
      metric: finding.metric,
      measuredValue: finding.measuredValue,
      units: finding.units,
      timestamp: finding.timestamp,
      reason: finding.reason,
      uncertainty: finding.uncertainty,
      snapshotLabel: finding.snapshotLabel || "",
      sourceIds: finding.sourceIds || [],
    })),
  };
}

export function deterministicPulseSynthesis({ findings, coverage, window }) {
  const lines = [];
  const failed = Object.entries(coverage || {}).filter(([, info]) => info && info.ok === false);
  if (failed.length) {
    lines.push(`Some sources were unavailable: ${failed.map(([name, info]) => formatCoverageLine(name, info)).join("; ")}.`);
  }
  for (const finding of findings || []) {
    const reason = String(finding.reason || "").trim();
    const uncertainty = String(finding.uncertainty || "").trim();
    lines.push(`${finding.title}: ${reason}${uncertainty ? ` ${uncertainty}` : ""}`.trim());
  }
  if (!(findings || []).length) lines.push("No relevant changes in this window.");
  return {
    text: lines.join("\n"),
    followUps: (findings || []).slice(0, 2).map((finding) => `Investigate ${finding.title}`),
    synthesized: false,
  };
}

function synthesisLooksGrounded(text, findings) {
  const body = String(text || "");
  if (!body.trim()) return false;
  const values = (findings || [])
    .map((finding) => finding.measuredValue)
    .filter((value) => value != null)
    .map((value) => String(value));
  if (!values.length) return true;
  return values.some((value) => body.includes(value) || body.includes(String(Number(value))));
}

export async function synthesizePulseFindings({ findings, coverage, window, prefs, deps = {} } = {}) {
  const fallback = deterministicPulseSynthesis({ findings, coverage, window });
  if (deps.synthesizeFindings) {
    const custom = await deps.synthesizeFindings({ findings, coverage, window, prefs });
    return custom?.text ? { ...fallback, ...custom, synthesized: true } : fallback;
  }
  if (deps.skipSynthesis || PULSE_CAPS.modelSynthesis < 1) return fallback;
  if (String(process.env.JARVIS_LLM_DISABLED || "") === "1") return fallback;

  try {
    const { loadJarvisPlannerProvider } = await import("../core/storeConfig.js");
    const provider = deps.provider || loadJarvisPlannerProvider();
    if (!provider?.complete || provider.available === false) return fallback;
    const packet = evidencePacket({ findings, coverage, window, prefs });
    const completion = await provider.complete({
      tools: [],
      messages: [
        {
          role: "system",
          content:
            "You write a concise Pulse briefing from bounded evidence only. Use 3 to 5 short findings. Every factual claim must cite a provided title, metric, value, venue, or source. Do not invent numbers, wallet identity, insider status, causality from news timing, or executable arbitrage. If a source failed, say so. Distinguish 24h snapshots from the requested window. Do not call tools.",
        },
        { role: "user", content: JSON.stringify(packet) },
      ],
    });
    const text = String(completion?.text || "").trim();
    if (!synthesisLooksGrounded(text, findings)) return fallback;
    return {
      text,
      followUps: fallback.followUps,
      synthesized: true,
    };
  } catch {
    return fallback;
  }
}
