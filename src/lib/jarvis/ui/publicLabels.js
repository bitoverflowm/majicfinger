const CAPABILITY_LABELS = Object.freeze({
  "workspace.read": "Read the dashboard",
  "data.materialize": "Loaded recent trades",
  "sheets.create": "Created a sheet",
  "sheets.update": "Updated a sheet",
  "sheets.derive": "Calculated a sheet",
  "sheets.formula": "Calculated a sheet",
  "charts.create": "Placed a chart",
  "charts.update": "Updated a chart",
  "text.create": "Added a note",
  "text.update": "Updated a note",
});

export function capabilityLabel(capabilityId) {
  const id = String(capabilityId || "");
  if (CAPABILITY_LABELS[id]) return CAPABILITY_LABELS[id];
  if (id.startsWith("charts.")) return "Chart change";
  if (id.startsWith("sheets.")) return "Sheet change";
  if (id.startsWith("text.") || id.startsWith("blocks.")) return "Note change";
  if (id.startsWith("data.")) return "Loaded market data";
  if (id.startsWith("workspace.")) return "Read the dashboard";
  return "Dashboard step";
}

export function stepStatusLabel(status) {
  const value = String(status || "");
  if (value === "success") return "Done";
  if (value === "partial") return "Partial";
  if (value === "running" || value === "queued") return "Working";
  if (value === "canceled" || value === "cancelled") return "Stopped";
  if (value === "failed" || value === "rejected") return "Failed";
  return value || "Working";
}

export function publicStepLabel(label) {
  const text = String(label || "").trim();
  if (/^[a-z]+(?:\.[a-z0-9_]+)+$/i.test(text)) return capabilityLabel(text);
  return text || "Dashboard step";
}

export function publicSourceLabel(source) {
  const label = String(source?.label || "").trim();
  const id = String(source?.sourceId || label);
  if (label && !/^lychee:/i.test(label) && !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(label)) return label;
  if (/polymarket.*trade|trades/i.test(id) && /polymarket/i.test(id)) return "Polymarket trades";
  if (/kalshi/i.test(id)) return "Kalshi";
  if (/polymarket/i.test(id)) return "Polymarket";
  if (/news/i.test(id)) return "News";
  return "Market source";
}

export function publicRefLabel(ref) {
  const kind = String(ref?.blockType || ref?.kind || "");
  if (kind === "sheet" || kind === "dataset") return "Sheet";
  if (kind === "chart") return "Chart";
  if (kind === "text" || kind === "block") return "Note";
  return "Dashboard item";
}
