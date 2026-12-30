// Signals chart color: POPUP_CHART_LINE in src/components/socialSignals/SignalMarketLiveChart.tsx.
import { cleanChartAnnotations } from "@/lib/chartAnnotations";
import { cleanChartOverlays } from "@/lib/chartOverlays";

export const CHART_BASE_COLOR = "#f6339a";
export const CHART_COMPARE_COLORS = ["#3aa0ff", "#e0a100", "#2fbf71", "#8b7cf6", "#ff7a45"];

export const CHART_CATEGORIES = [
  { id: "blocks", label: "Blocks", description: "Ready-made charts with specific display functionality" },
  { id: "primitives", label: "Primitives", description: "Fundamental chart building blocks" },
  { id: "presentation", label: "Presentation Charts", description: "Charts for presenting results" },
  { id: "annotations", label: "Annotations", description: "Mark selected rows, cells, or columns on the current chart" },
];

const bool = (key, label, group, value = false) => ({ key, label, group, kind: "boolean", default: value });
const num = (key, label, group, value, min, max, step = 1) => ({ key, label, group, kind: "number", default: value, min, max, step });
const optionalNum = (key, label, group) => ({ key, label, group, kind: "number", default: "", optional: true });
const text = (key, label, group, value = "", placeholder = "") => ({ key, label, group, kind: "text", default: value, placeholder });
const color = (key, label, group, value = "") => ({ key, label, group, kind: "color", default: value });
const select = (key, label, group, value, choices) => ({
  key, label, group, kind: "select", default: value,
  choices: choices.map((c) => (Array.isArray(c) ? { value: c[0], label: c[1] } : { value: c, label: c })),
});
const field = (key, label, accepts = "any", extra = {}) => ({ key, label, accepts, ...extra });

const X = field("x", "X axis", "any", { prefer: "time" });
const Y = field("y", "Y axis", "number", { multi: true, prefer: "value" });
const value = (label = "Value", extra = {}) => field("y", label, "number", { prefer: "value", ...extra });
const category = (label = "Category") => field("x", label, "any", { prefer: "category" });

const OHLC = [
  field("x", "X axis (time)", "any", { prefer: "time" }),
  field("open", "Open", "number", { prefer: "open", optional: true }),
  field("high", "High", "number", { prefer: "high", optional: true }),
  field("low", "Low", "number", { prefer: "low", optional: true }),
  field("y", "Close / price", "number", { prefer: "close" }),
  field("volume", "Volume", "number", { prefer: "volume", optional: true }),
];
const BOOK = [
  field("x", "Price", "number", { prefer: "price" }),
  field("y", "Size", "number", { prefer: "size" }),
  field("side", "Side (bid / ask)", "any", { prefer: "side", optional: true }),
];

const S = (id, label, options = {}, extra = {}) => ({ id, label, options, ...extra });
const multi = { multi: true };

const CURVES = [
  ["monotone", "Monotone"], ["linear", "Linear"], ["natural", "Natural"],
  ["step", "Step"], ["stepBefore", "Step before"], ["stepAfter", "Step after"],
  ["basis", "Basis"], ["cardinal", "Cardinal"],
];

const common = [
  text("title", "Chart title", "General", "", "Chart type"),
  text("subtitle", "Subtitle", "General"),
  bool("showHeader", "Show chart header", "General", true),
  num("padding", "Padding", "General", 8, 0, 48),
  num("height", "Chart height (0 = fit)", "General", 0, 0, 1200, 10),
  color("background", "Background color", "General"),
  color("color", "Base color", "Colors", CHART_BASE_COLOR),
  select("palette", "Additional colors", "Colors", "signals", [
    ["signals", "Signals comparison colors"], ["monochrome", "Shades of base color"], ["directional", "Green and red market colors"],
  ]),
  color("color2", "Second color", "Colors"),
  color("color3", "Third color", "Colors"),
  color("color4", "Fourth color", "Colors"),
  color("color5", "Fifth color", "Colors"),
  color("color6", "Sixth color", "Colors"),
  bool("animation", "Animate chart", "Animation", true),
  num("animationDuration", "Animation duration (ms)", "Animation", 400, 0, 3000, 50),
  select("format", "Number format", "Formatting", "auto", [
    ["auto", "Automatic"], ["number", "Number"], ["compact", "Compact"], ["currency", "Currency"], ["percent", "Percent"],
  ]),
  select("currency", "Currency", "Formatting", "USD", ["USD", "EUR", "GBP", "JPY", "NPR", "INR"]),
  select("decimals", "Decimal places", "Formatting", "auto", [["auto", "Automatic"], ["0", "0"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]]),
  text("prefix", "Value prefix", "Formatting"),
  text("suffix", "Value suffix", "Formatting"),
];

const dataOptions = [
  select("sort", "Sort", "Data options", "none", [
    ["none", "Original order"], ["xAsc", "X axis ascending"], ["xDesc", "X axis descending"],
    ["yAsc", "Value ascending"], ["yDesc", "Value descending"],
  ]),
  select("aggregation", "Combine repeated X values", "Data options", "none", [
    ["none", "Keep each row"], ["sum", "Sum"], ["average", "Average"], ["min", "Minimum"],
    ["max", "Maximum"], ["count", "Count"], ["first", "First"], ["last", "Last"],
  ]),
  select("missing", "Missing values", "Data options", "skip", [["skip", "Skip row"], ["zero", "Use zero"], ["gap", "Leave a gap"]]),
  num("limit", "Maximum rows (0 = all)", "Data options", 0, 0, 1000),
];

const tooltipOptions = [
  bool("tooltip", "Show tooltip", "Tooltip", true),
  bool("tooltipLabel", "Show tooltip title", "Tooltip", true),
  text("tooltipTitle", "Custom tooltip title", "Tooltip", "", "Use the data label"),
  select("tooltipIndicator", "Tooltip indicator", "Tooltip", "dot", [["dot", "Dot"], ["line", "Line"], ["dashed", "Dashed"], ["none", "None"]]),
  select("tooltipPosition", "Tooltip position", "Tooltip", "cursor", [["cursor", "Follow cursor"], ["topLeft", "Top left"], ["topRight", "Top right"], ["bottomLeft", "Bottom left"], ["bottomRight", "Bottom right"]]),
  select("tooltipFormat", "Tooltip number format", "Tooltip", "inherit", [
    ["inherit", "Same as chart"], ["number", "Number"], ["compact", "Compact"], ["currency", "Currency"], ["percent", "Percent"],
  ]),
  bool("tooltipPercent", "Show percentage of total", "Tooltip", false),
  bool("tooltipTotal", "Show total", "Tooltip", false),
  select("tooltipCursor", "Tooltip cursor", "Tooltip", "auto", [["auto", "Automatic"], ["line", "Line"], ["fill", "Highlight"], ["none", "None"]]),
  color("tooltipBackground", "Tooltip background", "Tooltip"),
  color("tooltipColor", "Tooltip text color", "Tooltip"),
  num("tooltipFontSize", "Tooltip font size", "Tooltip", 12, 9, 20),
  { key: "tooltipColumns", label: "Additional tooltip columns", group: "Tooltip", kind: "columns", default: [] },
];

const cartesian = [
  select("curve", "Curve", "Series", "monotone", CURVES),
  num("strokeWidth", "Line width", "Series", 2, 0, 10, 0.5),
  select("strokeStyle", "Line style", "Series", "solid", [["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]]),
  select("fill", "Fill", "Series", "solid", [["solid", "Solid"], ["gradient", "Gradient"]]),
  num("fillOpacity", "Fill opacity", "Series", 0.4, 0, 1, 0.05),
  select("stacking", "Stacking", "Series", "none", [["none", "None"], ["stacked", "Stacked"], ["expand", "100% stacked"]]),
  bool("dots", "Show points", "Series", false),
  num("dotSize", "Point size", "Series", 3, 1, 12),
  bool("activeDot", "Highlight hovered point", "Series", true),
  bool("connectNulls", "Connect missing values", "Series", false),
  bool("labels", "Show data labels", "Labels and legend", false),
  select("labelPosition", "Label position", "Labels and legend", "top", [["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"], ["center", "Center"], ["inside", "Inside"]]),
  bool("legend", "Show legend", "Labels and legend", false),
  select("legendPosition", "Legend position", "Labels and legend", "bottom", [["bottom", "Bottom"], ["top", "Top"]]),
  select("legendAlign", "Legend alignment", "Labels and legend", "center", [["center", "Center"], ["left", "Left"], ["right", "Right"]]),
  bool("showX", "Show X axis", "X axis", true),
  text("xLabel", "X axis title", "X axis"),
  num("xAngle", "X label angle", "X axis", 0, -90, 90, 15),
  bool("xLine", "Show X axis line", "X axis", false),
  bool("xTicks", "Show X axis ticks", "X axis", false),
  bool("xReversed", "Reverse X axis", "X axis", false),
  select("xScale", "X axis type", "X axis", "category", [["category", "Category"], ["number", "Numeric"]]),
  bool("showY", "Show Y axis", "Y axis", false),
  text("yLabel", "Y axis title", "Y axis"),
  select("yPosition", "Y axis position", "Y axis", "left", [["left", "Left"], ["right", "Right"]]),
  select("yScale", "Y axis scale", "Y axis", "linear", [["linear", "Linear"], ["log", "Logarithmic"]]),
  optionalNum("yMin", "Y axis minimum", "Y axis"),
  optionalNum("yMax", "Y axis maximum", "Y axis"),
  bool("yAuto", "Fit Y axis to data", "Y axis", false),
  num("yTicks", "Y axis tick count", "Y axis", 5, 2, 20),
  num("yWidth", "Y axis width", "Y axis", 52, 20, 160),
  bool("yReversed", "Reverse Y axis", "Y axis", false),
  bool("allowDecimals", "Allow decimal ticks", "Y axis", true),
  bool("grid", "Show grid", "Grid and reference", true),
  bool("gridHorizontal", "Horizontal grid lines", "Grid and reference", true),
  bool("gridVertical", "Vertical grid lines", "Grid and reference", false),
  select("gridStyle", "Grid line style", "Grid and reference", "dashed", [["dashed", "Dashed"], ["solid", "Solid"]]),
  color("gridColor", "Grid color", "Grid and reference"),
  select("reference", "Reference line", "Grid and reference", "none", [["none", "None"], ["average", "Average"], ["zero", "Zero"], ["custom", "Custom value"]]),
  optionalNum("referenceValue", "Reference line value", "Grid and reference"),
  text("referenceLabel", "Reference line label", "Grid and reference"),
  bool("brush", "Show range selector", "Grid and reference", false),
  num("fontSize", "Axis font size", "Grid and reference", 11, 8, 20),
  num("marginTop", "Top margin", "Margins", 12, 0, 100),
  num("marginRight", "Right margin", "Margins", 12, 0, 100),
  num("marginBottom", "Bottom margin", "Margins", 4, 0, 100),
  num("marginLeft", "Left margin", "Margins", 0, 0, 100),
];

const legendOptions = [
  bool("legend", "Show legend", "Labels and legend", false),
  select("legendPosition", "Legend position", "Labels and legend", "bottom", [["bottom", "Bottom"], ["top", "Top"]]),
];
const polarAngles = [
  num("startAngle", "Start angle", "Shape", 0, -360, 360, 5),
  num("endAngle", "End angle", "Shape", 360, -360, 720, 5),
];
const glow = bool("glow", "Glow", "Appearance", false);

const symbolOptions = [
  text("symbol", "Symbol", "Market details", "", "Automatic"),
  text("name", "Name", "Market details", "", "Automatic"),
];
const rangeOptions = [
  select("range", "Time range", "Time range", "auto", [
    ["auto", "Style default"], ["1W", "Last 7 points (1W)"], ["1M", "Last 30 points (1M)"],
    ["3M", "Last 90 points (3M)"], ["6M", "Last 180 points (6M)"], ["1Y", "Last 365 points (1Y)"], ["ALL", "All data"],
  ]),
  bool("showRangeSelector", "Show range selector", "Time range", true),
];
const blockAppearance = [
  bool("spectrumGrid", "Show grid", "Appearance", true),
  bool("spectrumX", "Show X axis", "Appearance", true),
  bool("spectrumY", "Show Y axis", "Appearance", true),
  glow,
];

function chart(id, categoryId, label, fields, styles, options = []) {
  return { id, category: categoryId, label, fields, styles, options };
}

export const CHART_TYPES = [
  chart("market", "blocks", "Market Chart", OHLC, [
    S("default", "Default"),
    S("area", "Area", { marketVariant: "area", showVolume: false }),
    S("live", "Live", { live: true }),
    S("stock", "Stock"),
    S("crypto", "Crypto", { compactPrice: true, hollowUp: true }),
    S("compact", "Compact", { showVolume: false, showRangeSelector: false, compact: true }),
  ], [
    ...symbolOptions,
    select("marketVariant", "Market display", "Market details", "candles", [["candles", "Candlesticks"], ["area", "Area"]]),
    bool("showVolume", "Show volume", "Market details", true),
    bool("hollowUp", "Hollow rising candles", "Market details", false),
    bool("compactPrice", "Compact prices", "Market details", false),
    bool("compact", "Compact layout", "Market details", false),
    bool("live", "Live updates", "Market details", false),
    ...rangeOptions, ...blockAppearance,
  ]),
  chart("candlestick", "blocks", "Candlestick", OHLC, [
    S("volume", "Volume", { showVolume: true }),
    S("hollow", "Hollow", { hollowUp: true, showVolume: false }),
  ], [
    bool("showVolume", "Show volume", "Market details", false),
    bool("hollowUp", "Hollow rising candles", "Market details", false),
    ...blockAppearance,
  ]),
  chart("price", "blocks", "Price Chart", [
    X, value("Price", { prefer: "price" }),
    field("compare", "Comparison", "number", { optional: true, prefer: "compare" }),
  ], [
    S("default", "Default"),
    S("stock", "Stock"),
    S("tvl", "TVL", { priceFormat: "compact" }),
    S("compare", "Compare", { priceFormat: "index", showCompare: true }, { multi: true }),
  ], [
    ...symbolOptions,
    select("priceFormat", "Price format", "Market details", "usd", [["usd", "Currency"], ["compact", "Compact currency"], ["index", "Index"]]),
    bool("showCompare", "Show comparison", "Market details", false),
    bool("rebase", "Rebase comparison to 100", "Market details", true),
    text("compareLabel", "Comparison label", "Market details", "", "Automatic"),
    ...blockAppearance,
  ]),
  chart("indicator", "blocks", "Indicator", OHLC, [
    S("default", "Default"), S("stock", "Stock"),
  ], [
    ...symbolOptions,
    num("rsiPeriod", "RSI period", "Indicators", 14, 2, 100),
    num("macdFast", "MACD fast period", "Indicators", 12, 1, 100),
    num("macdSlow", "MACD slow period", "Indicators", 26, 2, 200),
    num("macdSignal", "MACD signal period", "Indicators", 9, 1, 100),
    ...rangeOptions, ...blockAppearance,
  ]),
  chart("depth", "blocks", "Depth", BOOK, [
    S("default", "Default"), S("crypto", "Crypto"),
  ], [
    ...symbolOptions,
    optionalNum("mid", "Mid price", "Order book"),
    num("levels", "Price levels per side", "Order book", 16, 1, 100),
    ...blockAppearance,
  ]),
  chart("orderbook", "blocks", "Orderbook", BOOK, [
    S("default", "Default"), S("live", "Live", { live: true }), S("crypto", "Crypto"),
  ], [
    text("symbol", "Symbol", "Market details", "", "Automatic"),
    optionalNum("mid", "Mid price", "Order book"),
    num("levels", "Price levels per side", "Order book", 9, 1, 100),
    bool("live", "Live updates", "Order book", false),
  ]),
  chart("portfolio", "blocks", "Portfolio", [
    X, value("Portfolio value", { prefer: "portfolio" }),
    field("basis", "Cost basis", "number", { prefer: "basis", optional: true }),
  ], [
    S("default", "Default"),
    S("flat", "Flat", { showDrawdown: false, compact: true }),
  ], [
    text("label", "Portfolio label", "Market details", "", "Automatic"),
    bool("showDrawdown", "Show drawdown", "Market details", true),
    bool("compact", "Compact layout", "Market details", false),
    ...rangeOptions, ...blockAppearance,
  ]),
  chart("liveline", "blocks", "Liveline", [
    field("x", "X axis (time)", "any", { prefer: "time" }),
    field("y", "Lines", "number", { multi: true, prefer: "value" }),
  ], [
    S("default", "Default"),
  ], [
    bool("livelineBadge", "Show live value", "Live chart", true),
    bool("livelineFill", "Fill under the line", "Live chart", true),
  ]),

  chart("area", "primitives", "Area chart", [X, Y, field("group", "Split series by", "any", { optional: true, prefer: "group" })], [
    S("default", "Default"),
    S("linear", "Linear", { curve: "linear" }),
    S("step", "Step", { curve: "step" }),
    S("legend", "Legend", { legend: true }, multi),
    S("stacked", "Stacked", { stacking: "stacked", legend: true }, multi),
    S("stacked-expand", "100% stacked", { stacking: "expand", legend: true }, multi),
    S("icons", "Icons", { xIcons: true, legend: true }, multi),
    S("gradient", "Gradient", { fill: "gradient", fillOpacity: 0.8, stacking: "stacked" }, multi),
    S("axes", "Axes", { showY: true, stacking: "stacked", fillOpacity: 0.6 }, multi),
    S("interactive", "Interactive", { brush: true, legend: true, stacking: "stacked", fill: "gradient" }, multi),
  ], [...cartesian, bool("xIcons", "Show icons on X axis", "X axis", false)]),

  chart("bar", "primitives", "Bar Chart", [X, Y, field("group", "Split series by", "any", { optional: true, prefer: "group" })], [
    S("default", "Default"),
    S("horizontal", "Horizontal", { orientation: "horizontal", showY: true, showX: true }),
    S("label", "Labels", { labels: true }),
    S("label-custom", "Custom labels", { labels: true, labelPosition: "insideLeft", labelContent: "name" }),
    S("multiple", "Multiple", { legend: true }, multi),
    S("stacked", "Stacked", { stacking: "stacked", legend: true }, multi),
    S("active", "Active", { highlight: 0 }),
    S("mixed", "Mixed colors", { mixed: true }),
    S("negative", "Negative values", { negativeColors: true, labels: true, reference: "zero" }),
    S("interactive", "Interactive", { brush: true, legend: true, stacking: "stacked" }, multi),
  ], [
    select("orientation", "Orientation", "Bars", "vertical", [["vertical", "Vertical columns"], ["horizontal", "Horizontal bars"]]),
    num("barRadius", "Corner radius", "Bars", 4, 0, 30),
    num("barSize", "Maximum bar width", "Bars", 60, 2, 200),
    num("barGap", "Gap between bars", "Bars", 4, -20, 40),
    select("categoryGap", "Gap between categories", "Bars", "10%", ["0%", "5%", "10%", "20%", "30%", "40%", "50%"]),
    num("minPointSize", "Minimum bar size", "Bars", 0, 0, 30),
    bool("barBackground", "Show bar background", "Bars", false),
    bool("mixed", "Different color for each bar", "Bars", false),
    bool("negativeColors", "Separate color for negative values", "Bars", false),
    num("highlight", "Highlighted item (0 = first, -1 = none)", "Bars", -1, -1, 1000),
    select("labelContent", "Label content", "Labels and legend", "value", [["value", "Value"], ["name", "Name"], ["both", "Name and value"]]),
    ...cartesian.filter((o) => !["curve", "dots", "dotSize", "activeDot", "connectNulls"].includes(o.key))
      .map((o) => o.key === "fillOpacity" ? { ...o, default: 1 } : o.key === "strokeWidth" ? { ...o, default: 0 } : o),
  ]),

  chart("line", "primitives", "Line chart", [X, Y, field("group", "Split series by", "any", { optional: true, prefer: "group" })], [
    S("default", "Default"),
    S("linear", "Linear", { curve: "linear" }),
    S("step", "Step", { curve: "step" }),
    S("dots", "Dots", { dots: true }),
    S("dots-colors", "Colored dots", { dots: true, mixed: true }),
    S("dots-custom", "Custom dots", { dots: true, dotSize: 5, dotStyle: "ring" }),
    S("label", "Labels", { labels: true }),
    S("label-custom", "Custom labels", { labels: true, labelContent: "name", dots: true }),
    S("multiple", "Multiple", { legend: true }, multi),
    S("interactive", "Interactive", { brush: true, legend: true }, multi),
  ], [
    ...cartesian.filter((o) => !["fill", "fillOpacity", "stacking"].includes(o.key)),
    select("dotStyle", "Point style", "Series", "solid", [["solid", "Solid"], ["ring", "Ring"]]),
    bool("mixed", "Different color for each point", "Series", false),
    select("labelContent", "Label content", "Labels and legend", "value", [["value", "Value"], ["name", "Name"], ["both", "Name and value"]]),
  ]),

  chart("pie", "primitives", "Pie Chart", [
    category("Slice labels"),
    value("Slice value", { multi: true }),
  ], [
    S("default", "Default"),
    S("legend", "Legend", { legend: true }),
    S("label", "Labels", { pieLabels: "name" }),
    S("label-custom", "Custom labels", { pieLabels: "both" }),
    S("label-list", "Inside labels", { pieLabels: "inside" }),
    S("donut", "Donut", { innerRadius: 55 }),
    S("donut-active", "Active donut", { innerRadius: 55, highlight: 0, separator: 5 }),
    S("donut-text", "Donut with total", { innerRadius: 55, centerText: true }),
    S("separator-none", "No separators", { separator: 0 }),
    S("stacked", "Stacked", { nested: true }, multi),
    S("interactive", "Interactive", { innerRadius: 55, centerText: true, interactive: true, highlight: 0 }),
    S("spectrum-default", "Spectrum Default", { paddingAngle: 2, cornerRadius: 6, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
    S("spectrum-donut", "Spectrum Donut", { innerRadius: 55, paddingAngle: 2, cornerRadius: 6, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
    S("spectrum-padded", "Spectrum Padded", { innerRadius: 52, paddingAngle: 6, cornerRadius: 10, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
    S("spectrum-labels", "Spectrum Labels", { innerRadius: 48, paddingAngle: 2, cornerRadius: 6, pieLabels: "percent", legend: true, legendPosition: "top" }, { group: "Spectrum" }),
    S("spectrum-glowing", "Spectrum Glowing", { innerRadius: 55, paddingAngle: 2, cornerRadius: 6, glow: true, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
  ], [
    num("innerRadius", "Inner radius (%)", "Shape", 0, 0, 90),
    num("outerRadius", "Outer radius (%)", "Shape", 78, 10, 100),
    num("paddingAngle", "Padding angle", "Shape", 0, 0, 30),
    num("cornerRadius", "Corner radius", "Shape", 0, 0, 30),
    num("separator", "Separator width", "Shape", 2, 0, 12),
    ...polarAngles,
    bool("nested", "Nested rings for each series", "Shape", false),
    num("highlight", "Highlighted slice (0 = first, -1 = none)", "Shape", -1, -1, 1000),
    bool("interactive", "Select slice on click", "Shape", false),
    bool("centerText", "Show center total", "Labels and legend", false),
    text("centerLabel", "Center label", "Labels and legend", "", "Total"),
    select("pieLabels", "Slice labels", "Labels and legend", "none", [
      ["none", "None"], ["name", "Name"], ["value", "Value"], ["both", "Name and value"],
      ["percent", "Name and percentage"], ["inside", "Inside name"],
    ]),
    bool("labelLine", "Show label lines", "Labels and legend", true),
    ...legendOptions, glow,
  ]),

  chart("radar", "primitives", "Radar chart", [category("Radar axes"), Y], [
    S("default", "Default"),
    S("dots", "Dots", { dots: true }),
    S("lines-only", "Lines only", { fillOpacity: 0 }),
    S("label-custom", "Custom labels", { labels: true }),
    S("grid-custom", "Custom grid", { gridStyle: "dashed" }),
    S("grid-none", "No grid", { grid: false }),
    S("grid-circle", "Circle grid", { radarGrid: "circle" }),
    S("grid-circle-no-lines", "Circle grid without spokes", { radarGrid: "circle", radialLines: false }),
    S("grid-circle-fill", "Filled circle grid", { radarGrid: "circle", gridFill: true }),
    S("grid-fill", "Filled grid", { gridFill: true }),
    S("multiple", "Multiple", {}, multi),
    S("legend", "Legend", { legend: true }, multi),
    S("spectrum-default", "Spectrum Default", { fillOpacity: 0.22, legend: true, legendPosition: "top" }, { group: "Spectrum", multi: true }),
    S("spectrum-lines", "Spectrum Lines", { fillOpacity: 0, legend: true, legendPosition: "top" }, { group: "Spectrum", multi: true }),
    S("spectrum-circle", "Spectrum Circle", { radarGrid: "circle", fillOpacity: 0.22, legend: true, legendPosition: "top" }, { group: "Spectrum", multi: true }),
    S("spectrum-glowing", "Spectrum Glowing", { glow: true, fillOpacity: 0.22, legend: true, legendPosition: "top" }, { group: "Spectrum", multi: true }),
  ], [
    select("radarGrid", "Grid shape", "Shape", "polygon", [["polygon", "Polygon"], ["circle", "Circle"]]),
    bool("grid", "Show grid", "Shape", true),
    bool("radialLines", "Show spokes", "Shape", true),
    bool("gridFill", "Fill grid", "Shape", false),
    select("gridStyle", "Grid line style", "Shape", "solid", [["solid", "Solid"], ["dashed", "Dashed"]]),
    num("outerRadius", "Outer radius (%)", "Shape", 72, 20, 100),
    num("startAngle", "Start angle", "Shape", 90, -360, 360, 5),
    num("endAngle", "End angle", "Shape", -270, -360, 720, 5),
    bool("showX", "Show axis labels", "Axes", true),
    bool("showY", "Show value axis", "Axes", false),
    optionalNum("yMin", "Value axis minimum", "Axes"),
    optionalNum("yMax", "Value axis maximum", "Axes"),
    num("fillOpacity", "Fill opacity", "Series", 0.6, 0, 1, 0.05),
    num("strokeWidth", "Line width", "Series", 2, 0, 10, 0.5),
    bool("dots", "Show points", "Series", false),
    num("dotSize", "Point size", "Series", 3, 1, 12),
    bool("labels", "Show values in axis labels", "Labels and legend", false),
    ...legendOptions, glow,
  ]),

  chart("radial", "primitives", "Radial Charts", [category("Category"), value("Value", { multi: true })], [
    S("default", "Default"),
    S("label", "Labels", { labels: true }),
    S("grid", "Grid", { grid: true, barBackground: false }),
    S("text", "Text", { single: true, centerText: true, startAngle: 0, endAngle: 250, innerRadius: 70, cornerRadius: 10 }),
    S("shape", "Shape", { single: true, centerText: true, startAngle: 0, endAngle: 100, innerRadius: 65, grid: true }),
    S("stacked", "Stacked", { stackedRadial: true, centerText: true, startAngle: 0, endAngle: 180, innerRadius: 65, cornerRadius: 5 }, multi),
    S("spectrum-default", "Spectrum Default", { innerRadius: 18, cornerRadius: 6, grid: true, startAngle: 90, endAngle: -270, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
    S("spectrum-semi", "Spectrum Semi", { innerRadius: 18, cornerRadius: 6, grid: true, startAngle: 180, endAngle: 0, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
    S("spectrum-glowing", "Spectrum Glowing", { innerRadius: 18, cornerRadius: 6, grid: true, startAngle: 90, endAngle: -270, glow: true, legend: true, legendPosition: "top" }, { group: "Spectrum" }),
  ], [
    num("innerRadius", "Inner radius (%)", "Shape", 20, 0, 90),
    num("outerRadius", "Outer radius (%)", "Shape", 88, 10, 100),
    ...polarAngles,
    num("cornerRadius", "Corner radius", "Shape", 0, 0, 30),
    bool("barBackground", "Show background track", "Shape", true),
    bool("grid", "Show grid", "Shape", false),
    bool("single", "Show only the first item", "Shape", false),
    bool("stackedRadial", "Stack series in one ring", "Shape", false),
    optionalNum("radialMax", "Maximum value", "Shape"),
    bool("labels", "Show category labels", "Labels and legend", false),
    bool("centerText", "Show center total", "Labels and legend", false),
    text("centerLabel", "Center label", "Labels and legend", "", "Total"),
    ...legendOptions, glow,
  ]),

  chart("histogram", "primitives", "Histogram", [value("Distribution values")], [
    S("default", "Default"),
    S("orders", "Orders", { percentiles: "50,95" }),
  ], [
    text("label", "Distribution label", "Distribution", "", "Automatic"),
    num("bins", "Number of bins", "Distribution", 26, 2, 100),
    select("percentiles", "Percentiles", "Distribution", "50,95,99", [
      ["", "None"], ["50", "Median"], ["50,95", "50th and 95th"], ["25,50,75", "Quartiles"], ["50,95,99", "50th, 95th and 99th"],
    ]),
    num("tailCutoff", "Tail cutoff percentile (100 = all)", "Distribution", 99, 50, 100),
    ...blockAppearance,
  ]),

  chart("heatmap", "primitives", "Heatmap", [
    category("Tile label"),
    value("Tile size", { prefer: "size" }),
    field("heat", "Color value", "number", { optional: true, prefer: "change" }),
    field("group", "Group tiles by", "any", { optional: true, prefer: "group" }),
  ], [
    S("size", "Size"),
    S("change", "Change", { heatMode: "change" }),
    S("score", "Score", { heatMode: "score" }),
  ], [
    select("heatMode", "Color tiles by", "Heatmap", "size", [["size", "Tile size"], ["change", "Positive and negative change"], ["score", "Score"], ["group", "Group"]]),
    num("maxTiles", "Maximum tiles", "Heatmap", 60, 1, 200),
    bool("foldSmall", "Combine small tiles", "Heatmap", true),
    num("tileGap", "Gap between tiles", "Heatmap", 2, 0, 12),
    num("tileRadius", "Tile corner radius", "Heatmap", 3, 0, 20),
    num("intensity", "Color intensity", "Heatmap", 1, 0.1, 1, 0.05),
    bool("labels", "Show tile labels", "Labels and legend", true),
    select("tileValue", "Tile value", "Labels and legend", "percent", [["percent", "Percentage"], ["value", "Value"], ["none", "None"]]),
    bool("legend", "Show legend", "Labels and legend", true),
  ]),

  chart("animated", "presentation", "Animated stats chart", [X, value("Value")], [
    S("default", "Default"),
    S("line", "Line", { fillOpacity: 0 }),
  ], [
    text("label", "Statistic label", "Statistics", "", "Automatic"),
    select("statDisplay", "Headline", "Statistics", "change", [["change", "Percentage change"], ["last", "Latest value"], ["sum", "Sum"], ["average", "Average"]]),
    select("curve", "Curve", "Series", "monotone", [["monotone", "Monotone"], ["linear", "Linear"], ["step", "Step"]]),
    num("strokeWidth", "Line width", "Series", 3, 0, 12, 0.5),
    num("fillOpacity", "Fill opacity", "Series", 0.35, 0, 1, 0.05),
    bool("grid", "Show grid", "Appearance", true),
    num("statSize", "Headline font size", "Statistics", 40, 16, 96),
    num("animationDelay", "Animation delay (ms)", "Animation", 300, 0, 3000, 50),
    bool("loop", "Repeat animation", "Animation", false),
  ]),

  chart("stats", "presentation", "Stats cards", [
    field("x", "X axis (time)", "any", { prefer: "time", optional: true }),
    value("Metrics", { multi: true }),
    field("target", "Target", "number", { optional: true, prefer: "target" }),
  ], [
    S("default", "Default"),
    S("budget", "Budget", { statAggregation: "sum", showProgress: true, goodWhen: "down" }),
  ], [
    select("cardColumns", "Card columns", "Statistics", "2", [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]]),
    select("statAggregation", "Card value", "Statistics", "last", [["last", "Latest value"], ["sum", "Sum"], ["average", "Average"], ["min", "Minimum"], ["max", "Maximum"]]),
    bool("showProgress", "Show progress toward target", "Statistics", false),
    optionalNum("targetValue", "Target value", "Statistics"),
    select("goodWhen", "Positive change", "Statistics", "up", [["up", "When value increases"], ["down", "When value decreases"]]),
    text("deltaLabel", "Change description", "Statistics", "vs start"),
    text("caption", "Caption", "Statistics"),
  ]),

  chart("cohort", "presentation", "Cohort retention", [
    category("Cohort"),
    field("y", "Retention periods", "number", { multi: true, prefer: "retention" }),
    field("size", "Cohort size", "number", { optional: true, prefer: "cohortSize" }),
    field("period", "Period column (long data)", "any", { optional: true, prefer: "period" }),
  ], [
    S("default", "Default"),
    S("weekly", "Weekly", { periodName: "Week" }),
  ], [
    text("label", "Retention label", "Retention", "", "Automatic"),
    select("periodName", "Period", "Retention", "Month", ["Day", "Week", "Month", "Quarter", "Year"]),
    select("retentionScale", "Retention values", "Retention", "auto", [["auto", "Automatic"], ["percent", "0 to 100"], ["fraction", "0 to 1"], ["relative", "Relative to first period"]]),
  ]),

  chart("calendar", "presentation", "Calendar heatmap", [
    field("x", "Date", "date", { prefer: "time" }),
    value("Daily value"),
  ], [
    S("default", "Default"),
    S("deploys", "Deploys", { cell: 16 }),
  ], [
    text("label", "Activity label", "Calendar", "", "Automatic"),
    num("cell", "Cell size", "Calendar", 13, 6, 40),
    select("dailyAggregation", "Combine values on the same day", "Calendar", "sum", [["sum", "Sum"], ["average", "Average"], ["max", "Maximum"], ["count", "Count"]]),
  ]),
];

const BY_ID = new Map(CHART_TYPES.map((c) => [c.id, c]));
export const getChartType = (id) => BY_ID.get(id) || null;

const optionCache = new Map();
export function chartOptions(type) {
  if (!optionCache.has(type)) {
    const def = getChartType(type);
    if (!def) return [];
    const data = [...dataOptions];
    if (["market", "candlestick", "indicator", "depth", "orderbook", "cohort", "calendar", "histogram"].includes(type)) {
      // These charts have their own grouping rules.
      data.splice(data.findIndex((o) => o.key === "aggregation"), 1);
    }
    optionCache.set(type, [...def.options, ...data, ...common, ...tooltipOptions]);
  }
  return optionCache.get(type);
}

export function getChartStyle(type, style) {
  const def = getChartType(type);
  return def ? def.styles.find((s) => s.id === style) || def.styles[0] : null;
}

export function resolveOptions(design) {
  const def = getChartType(design?.type);
  if (!def) return {};
  const style = getChartStyle(def.id, design.style);
  const out = {};
  for (const o of chartOptions(def.id)) out[o.key] = o.default;
  Object.assign(out, style.options);
  if (def.id === "histogram" && design.style === "orders") out.format = "currency";
  if (def.id === "pie" || def.id === "radial") out.aggregation = "sum";
  if (def.id === "radar") out.aggregation = "average";
  const known = new Set(chartOptions(def.id).map((o) => o.key));
  for (const [k, v] of Object.entries(design.options || {})) if (known.has(k)) out[k] = v;
  return out;
}

export function parseNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null || typeof v === "boolean") return null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.replace(/^(?:US\$|[$€£₹]|USD\s*)/i, "").replace(/,/g, "");
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([kmb%])?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const mult = { k: 1e3, m: 1e6, b: 1e9, "%": 1 }[(m[2] || "").toLowerCase()] || 1;
  return Number.isFinite(n * mult) ? n * mult : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const DAY = 86400000;

export function parseDate(v, title = "") {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  if (/^\d{10}(\.\d+)?$/.test(s) || /^\d{13}$/.test(s)) {
    if (!/date|time|day|created|updated|timestamp|^ts$|^t$/i.test(title)) return null;
    const n = Number(s);
    return n < 1e12 ? n * 1000 : n;
  }
  if (/^\d+$/.test(s)) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (m) {
    const t = Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1));
    return Number.isFinite(t) ? t : null;
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return Date.UTC(+m[3], +m[1] - 1, +m[2]);
  if (/^\d{4}-\d{2}-\d{2}[T ]\d/.test(s)) {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  m = s.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:[\s-]+(\d{1,4}))?(?:,?\s+(\d{4}))?$/i);
  if (m) {
    const month = MONTHS.indexOf(m[1].toLowerCase());
    let year = 2026, day = 1;
    if (m[2] && m[2].length === 4) year = +m[2];
    else if (m[2]) day = +m[2];
    if (m[3]) year = +m[3];
    return Date.UTC(year, month, day);
  }
  m = s.match(/^(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?$/i);
  if (m) return Date.UTC(m[3] ? +m[3] : 2026, MONTHS.indexOf(m[2].toLowerCase()), +m[1]);
  return null;
}

export function describeColumns(sheet, selection = null) {
  if (!sheet) return [];
  const rows = selectedRows(sheet, selection);
  const chosen = selection?.columns?.length ? new Set(selection.columns) : null;
  return sheet.columns.map((column, index) => {
    const values = rows.map((r) => r[index]).filter((v) => v != null && v !== "");
    const sample = values.slice(0, 200);
    const numeric = sample.length ? sample.every((v) => parseNumber(v) != null) : column.type === "number";
    const dated = sample.length
      ? sample.every((v) => parseDate(v, column.title) != null)
      : ["date", "datetime", "time"].includes(column.type);
    return { index, id: column.id, title: column.title, type: dated ? "date" : numeric ? "number" : "text" };
  }).filter((c) => !chosen || chosen.has(c.index));
}

export function selectedRows(sheet, selection) {
  if (!sheet) return [];
  const rows = sheet.rows || [];
  if (selection?.rows?.length) {
    const set = new Set(selection.rows);
    return rows.filter((_, i) => set.has(i));
  }
  return rows;
}

/** Row mapping ids sit above column indexes so a saved mapping can name either one. */
export const ROW_MAP_BASE = 1000;

export function isRowMapIndex(index) {
  return Number.isInteger(index) && index >= ROW_MAP_BASE && index < ROW_MAP_BASE + 1000;
}

export function chartRowLabel(sheet, rowIndex) {
  const row = sheet?.rows?.[rowIndex] || [];
  const label = row.find((value) => value != null && String(value).trim() !== "");
  const text = label == null ? "" : String(label).trim();
  return text ? `Row ${rowIndex + 1} · ${text}` : `Row ${rowIndex + 1}`;
}

function describeMappedRows(sheet, selection) {
  if (!sheet || !selection?.rows?.length) return [];
  const scope = selection.columns?.length ? selection.columns : sheet.columns.map((_, index) => index);
  return selection.rows
    .filter((rowIndex) => Number.isInteger(rowIndex) && rowIndex >= 0 && rowIndex < (sheet.rows || []).length)
    .map((rowIndex) => {
      const values = scope.map((col) => sheet.rows[rowIndex]?.[col]).filter((value) => value != null && value !== "");
      const labelCell = (sheet.rows[rowIndex] || []).find((value) => value != null && String(value).trim() !== "");
      const numeric = values.some((value) => parseNumber(value) != null);
      const dated = labelCell != null && parseDate(labelCell, "") != null;
      return {
        index: ROW_MAP_BASE + rowIndex,
        id: `row-${rowIndex}`,
        title: chartRowLabel(sheet, rowIndex),
        type: numeric ? "number" : dated ? "date" : "text",
        kind: "row",
        row: rowIndex,
        numeric,
        dated,
      };
    });
}

/**
 * Fields the chart can map.
 * New selections only expose columns and rows the user picked on the left.
 * Older charts saved a mapping without a column or row selection, so those keep every column.
 */
export function chartMappingColumns(sheet, selection, design = null) {
  if (!sheet) return [];
  const rows = describeMappedRows(sheet, selection);
  if (selection?.columns?.length) return [...describeColumns(sheet, selection), ...rows];
  if (rows.length) return rows;
  const mapped = design?.mapping && Object.keys(design.mapping).length;
  if (mapped) return describeColumns(sheet, selection ? { ...selection, columns: [] } : null);
  return [];
}

export function compatibleColumns(f, columns) {
  if (f.accepts === "number") return columns.filter((c) => c.type === "number" || c.numeric);
  if (f.accepts === "date") return columns.filter((c) => c.type === "date" || c.dated);
  return columns;
}

const PREFS = {
  time: /(^|[^a-z])(date|time|timestamp|day|month|year|week|created|period|datetime)([^a-z]|$)/i,
  category: /(name|category|label|holder|wallet|symbol|ticker|browser|cohort|segment|country|market|title|metric)/i,
  value: /(revenue|value|price|close|amount|total|sales|users|count|volume|size|shares|visitors|score)/i,
  close: /(^|[^a-z])(close|closing|price|last|value)([^a-z]|$)/i,
  price: /(price|close|mid|value)/i,
  open: /(^|[^a-z])open(ing)?([^a-z]|$)/i,
  high: /(^|[^a-z])high([^a-z]|$)/i,
  low: /(^|[^a-z])low([^a-z]|$)/i,
  volume: /(volume|vol|quantity|qty)/i,
  size: /(size|amount|shares|quantity|qty|volume|weight|holdings|value|count)/i,
  side: /(^|[^a-z])(side|type|direction|order.?type)([^a-z]|$)/i,
  compare: /(compare|benchmark|comparison|eth|bitcoin)/i,
  portfolio: /(portfolio|equity|balance|value|nav)/i,
  basis: /(basis|cost|invested|principal)/i,
  change: /(pnl|profit|change|return|delta|gain)/i,
  group: /(group|segment|category|sector|region|team|type)/i,
  target: /(target|budget|goal|limit)/i,
  retention: /(retention|period|month|week|day|^m\d|^w\d|^d\d)/i,
  cohortSize: /(size|users|customers|count|signups)/i,
  period: /^(period|age|elapsed|month.?number|week.?number)$/i,
};

function words(title) {
  return String(title || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
}

/** Assign the most suitable columns to each input of a chart. */
export function autoMapping(design, columns) {
  const def = getChartType(design?.type);
  if (!def) return {};
  // Selected rows are series. Keep every numeric row available instead of spending one on the axis.
  if (columns.length && columns.every((column) => column.kind === "row")) {
    const numeric = columns.filter((column) => column.numeric || column.type === "number");
    const axis = columns.find((column) => column.dated) || columns[0];
    const out = {};
    for (const field of def.fields) {
      if (field.key === "x") out.x = axis?.index ?? "";
      else if (field.accepts === "number" && field.multi) out[field.key] = numeric.map((column) => column.index);
      else if (field.accepts === "number" && !field.optional) out[field.key] = numeric[0]?.index ?? "";
      else out[field.key] = "";
    }
    return out;
  }
  const style = getChartStyle(def.id, design.style);
  const out = {};
  const used = new Set();
  const match = (f, list) => {
    const re = PREFS[f.prefer];
    return re ? list.find((c) => re.test(words(c.title))) : null;
  };
  // Map dimensions first so a numeric year or timestamp is not also chosen as the value.
  const order = [...def.fields].sort((a, b) => {
    const rank = (f) => (f.key === "x" ? 0 : f.accepts === "number" && !f.optional ? 2 : 1);
    return rank(a) - rank(b);
  });
  for (const f of order) {
    const list = compatibleColumns(f, columns);
    let picked = null;
    if (f.key === "x") {
      if (f.accepts === "number") {
        picked = match(f, list) || list[0] || null;
      } else if (f.prefer === "category") {
        picked = match(f, list.filter((c) => c.type !== "number"))
          || list.find((c) => c.type === "text")
          || list.find((c) => c.type === "date")
          || list[0] || null;
      } else {
        picked = list.find((c) => c.type === "date")
          || match(f, list)
          || (f.optional ? null : list.find((c) => c.type === "text"))
          || (f.optional ? null : list[0]) || null;
        if (f.accepts === "date" && !picked) picked = list[0] || null;
      }
    } else if (f.optional) {
      // Splitting into series changes the meaning of the chart, so leave it to the user.
      picked = f.key === "group" ? null : match(f, list.filter((c) => !used.has(c.index))) || null;
      if (f.key === "compare" && !picked && style?.multi) picked = null;
    } else {
      const free = list.filter((c) => !used.has(c.index));
      picked = match(f, free.filter((c) => !/(^|\s)(id|index)$/i.test(words(c.title))))
        || free.find((c) => !/(^|\s)(id|index)$/i.test(words(c.title)))
        || free[0] || list[0] || null;
    }
    if (f.multi) {
      let picks = picked ? [picked.index] : [];
      if (def.id === "cohort") {
        const retention = list.filter((c) => !used.has(c.index) && PREFS.retention.test(words(c.title)));
        picks = (retention.length ? retention : list.filter((c) => !used.has(c.index))).map((c) => c.index);
      } else if (def.id === "stats" || (style?.multi && def.id !== "price")) {
        const free = list.filter((c) => !used.has(c.index));
        picks = [...new Set([...picks, ...free.map((c) => c.index)])].slice(0, def.id === "stats" ? 4 : 3);
      }
      out[f.key] = picks;
      picks.forEach((i) => used.add(i));
    } else {
      out[f.key] = picked ? picked.index : "";
      if (picked) used.add(picked.index);
    }
  }
  if (def.id === "price" && (style?.multi || design?.options?.showCompare) && out.compare === "") {
    const other = compatibleColumns({ accepts: "number" }, columns).find((c) => c.index !== out.y && c.index !== out.x);
    if (other) out.compare = other.index;
  }
  if (def.id === "heatmap" && out.heat === "" && ["change", "score"].includes(style?.id)) {
    const other = columns.find((c) => c.type === "number" && c.index !== out.y && c.index !== out.x);
    if (other) out.heat = other.index;
  }
  if (def.id === "cohort") {
    if (out.size !== "" && Array.isArray(out.y)) out.y = out.y.filter((i) => i !== out.size);
    // Long-format cohort data: one retention value per row and a separate period column.
    if (out.period !== "" && Array.isArray(out.y)) {
      const remaining = out.y.filter((i) => i !== out.period);
      const retention = columns.find((c) => remaining.includes(c.index) && /retention|rate|percent/i.test(c.title));
      if (retention) out.y = [retention.index];
      else if (remaining.length === 1) out.y = remaining;
      else out.period = "";
    }
  }
  return out;
}

export function resolveMapping(design, columns) {
  const def = getChartType(design?.type);
  if (!def) return {};
  const auto = autoMapping(design, columns);
  const out = { ...auto };
  for (const f of def.fields) {
    if (!design.mapping || !Object.prototype.hasOwnProperty.call(design.mapping, f.key)) continue;
    const allowed = new Set(compatibleColumns(f, columns).map((c) => c.index));
    const v = design.mapping[f.key];
    if (f.multi) {
      if (Array.isArray(v)) {
        const valid = v.filter((i) => allowed.has(i));
        if (valid.length || !v.length) out[f.key] = valid;
      }
    } else if (v === "" || allowed.has(v)) out[f.key] = v;
  }
  return out;
}

export function aggregate(values, method = "sum") {
  const v = values.filter((n) => n != null && Number.isFinite(n));
  if (method === "count") return values.length;
  if (!v.length) return null;
  switch (method) {
    case "average": return v.reduce((a, b) => a + b, 0) / v.length;
    case "min": return v.reduce((a, b) => Math.min(a, b), Infinity);
    case "max": return v.reduce((a, b) => Math.max(a, b), -Infinity);
    case "first": return v[0];
    case "last": return v[v.length - 1];
    default: return v.reduce((a, b) => a + b, 0);
  }
}

export function chartPalette(o) {
  const base = o.color || CHART_BASE_COLOR;
  let rest;
  if (o.palette === "monochrome") {
    rest = [78, 60, 45, 32, 22].map((p) => `color-mix(in srgb, ${base} ${p}%, var(--chart-design-surface, #161310))`);
  } else rest = [...CHART_COMPARE_COLORS];
  const palette = [base, ...rest];
  for (let i = 2; i <= 6; i += 1) if (o[`color${i}`]) palette[i - 1] = o[`color${i}`];
  return palette;
}

export function formatChartValue(v, o = {}, override = null) {
  if (v == null || v === "") return "—";
  const n = typeof v === "number" ? v : parseNumber(v);
  if (n == null || !Number.isFinite(n)) return String(v);
  let format = override && override !== "inherit" ? override : o.format || "auto";
  if (format === "auto") format = Math.abs(n) >= 100000 ? "compact" : "number";
  const opts = {};
  if (format === "currency") {
    opts.style = "currency";
    opts.currency = o.currency || "USD";
  }
  if (format === "compact") opts.notation = "compact";
  if (o.decimals != null && o.decimals !== "auto") {
    opts.minimumFractionDigits = Number(o.decimals);
    opts.maximumFractionDigits = Number(o.decimals);
  } else {
    opts.maximumFractionDigits = Math.abs(n) > 0 && Math.abs(n) < 1 ? 4 : 2;
  }
  let result;
  try {
    result = new Intl.NumberFormat("en-US", opts).format(n);
  } catch {
    result = String(n);
  }
  return `${o.prefix || ""}${result}${format === "percent" ? "%" : ""}${o.suffix || ""}`;
}

const isIndex = (v) => Number.isInteger(v) && v >= 0 && v < 80;

/** Keep only serializable, recognized chart design settings. */
export function cleanChartDesign(value) {
  if (!value || typeof value !== "object") return null;
  const def = getChartType(value.type);
  if (!def) return null;
  const style = getChartStyle(def.id, value.style);
  const mapping = {};
  for (const f of def.fields) {
    const v = value.mapping?.[f.key];
    if (v === undefined) continue;
    if (f.multi && Array.isArray(v)) mapping[f.key] = [...new Set(v.filter(isIndex))].slice(0, 80);
    else if (!f.multi && (v === "" || isIndex(v))) mapping[f.key] = v;
  }
  const options = {};
  for (const o of chartOptions(def.id)) {
    const v = value.options?.[o.key];
    if (v === undefined) continue;
    if (o.kind === "boolean" && typeof v === "boolean") options[o.key] = v;
    else if (o.kind === "number") {
      if (v === "" && o.optional) options[o.key] = "";
      else if (typeof v === "number" && Number.isFinite(v)) {
        options[o.key] = Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, v));
      }
    } else if (o.kind === "text" && typeof v === "string") options[o.key] = v.slice(0, 1000);
    else if (o.kind === "color" && (v === "" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)))) options[o.key] = v;
    else if (o.kind === "select" && o.choices.some((c) => c.value === v)) options[o.key] = v;
    else if (o.kind === "columns" && Array.isArray(v)) options[o.key] = [...new Set(v.filter(isIndex))].slice(0, 80);
  }
  const overlays = cleanChartOverlays(value.options?.overlays);
  if (overlays.length) options.overlays = overlays;
  const annotations = cleanChartAnnotations(
    overlays.find((overlay) => overlay.kind === "annotation")?.items || value.options?.annotations,
  );
  if (annotations.length) options.annotations = annotations;
  return { type: def.id, style: style.id, mapping, options };
}
