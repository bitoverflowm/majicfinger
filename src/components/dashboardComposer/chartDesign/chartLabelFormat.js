export const LABEL_FONT_SIZES = [12, 14, 16, 18, 20];
export const LABEL_FONT_WEIGHTS = [
  { value: "400", label: "Regular" },
  { value: "500", label: "Medium" },
  { value: "600", label: "Semibold" },
  { value: "700", label: "Bold" },
];
export const LABEL_FONT_STYLES = [
  { value: "normal", label: "Normal" },
  { value: "italic", label: "Italic" },
];

export const LABEL_FORMAT_KEYS = ["labelFontSize", "labelFontWeight", "labelFontStyle"];

export function readLabelFormat(options = {}) {
  const size = Number(options.labelFontSize);
  const weight = String(options.labelFontWeight || "400");
  const style = options.labelFontStyle === "italic" ? "italic" : "normal";
  return {
    fontSize: LABEL_FONT_SIZES.includes(size) ? size : 12,
    fontWeight: LABEL_FONT_WEIGHTS.some((item) => item.value === weight) ? weight : "400",
    fontStyle: style,
  };
}
