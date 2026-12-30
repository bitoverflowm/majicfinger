import { cleanChartAnnotations } from "@/lib/chartAnnotations";
import { cleanChartOverlays } from "@/lib/chartOverlays";

/** Small persistence filter; the chart renderer validates settings against its catalog. */
function cleanCitations(value) {
  return value.slice(0, 40).map((item, index) => {
    if (!item || typeof item !== "object") return null;
    const role = String(item.role || "").trim().slice(0, 40);
    const quote = String(item.quote || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const name = String(item.name || "").trim().slice(0, 80);
    if (!role || !quote || !name) return null;
    const n = Number.isInteger(item.n) && item.n > 0 ? item.n : index + 1;
    const occurrence = Number.isInteger(item.occurrence) && item.occurrence >= 0 ? item.occurrence : 0;
    const href = String(item.href || "").trim().slice(0, 300);
    return {
      n,
      role,
      quote,
      occurrence,
      name,
      ...(/^https?:\/\//i.test(href) ? { href } : {}),
    };
  }).filter(Boolean);
}

export function cleanSavedChartDesign(value) {
  if (!value || typeof value !== "object" || typeof value.type !== "string" || !value.type) return null;
  const safeKey = (key) => /^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(key) && !["constructor", "prototype"].includes(key);
  const index = (v) => Number.isInteger(v) && v >= 0 && v < 2000;
  const mapping = {};
  for (const [key, v] of Object.entries(value.mapping && typeof value.mapping === "object" ? value.mapping : {}).slice(0, 40)) {
    if (!safeKey(key)) continue;
    if (index(v) || v === "") mapping[key] = v;
    else if (Array.isArray(v)) mapping[key] = [...new Set(v.filter(index))].slice(0, 80);
  }
  const options = {};
  for (const [key, v] of Object.entries(value.options && typeof value.options === "object" ? value.options : {}).slice(0, 200)) {
    if (!safeKey(key)) continue;
    if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) options[key] = v;
    else if (typeof v === "string") options[key] = v.slice(0, key === "title" || key === "subtitle" || key === "sourceCaption" ? 1000 : 200);
    else if (key === "citations" && Array.isArray(v)) options.citations = cleanCitations(v);
    else if (key === "annotations" && Array.isArray(v)) options.annotations = cleanChartAnnotations(v);
    else if (key === "overlays" && Array.isArray(v)) options.overlays = cleanChartOverlays(v);
    else if (Array.isArray(v)) options[key] = [...new Set(v.filter(index))].slice(0, 80);
  }
  return {
    type: value.type.slice(0, 40),
    style: typeof value.style === "string" ? value.style.slice(0, 40) : "default",
    mapping,
    options,
  };
}
