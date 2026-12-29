/** Small persistence filter; the chart renderer validates settings against its catalog. */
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
    else if (typeof v === "string") options[key] = v.slice(0, 200);
    else if (Array.isArray(v)) options[key] = [...new Set(v.filter(index))].slice(0, 80);
  }
  return {
    type: value.type.slice(0, 40),
    style: typeof value.style === "string" ? value.style.slice(0, 40) : "default",
    mapping,
    options,
  };
}
