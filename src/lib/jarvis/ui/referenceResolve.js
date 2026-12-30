import { LABEL_FONT_SIZES } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { readTextFormat } from "@/components/dashboardComposer/chartDesign/chartLabelFormat";
import { resolveChartFontWeight, resolveChartTextRole } from "../workspace/chartCatalog.js";
import { sanitizeClientContext } from "./clientContext.js";

const SERIES_WORDS = Object.freeze({
  first: 0,
  "1st": 0,
  second: 1,
  "2nd": 1,
  third: 2,
  "3rd": 2,
  fourth: 3,
  "4th": 3,
  fifth: 4,
  "5th": 4,
  sixth: 5,
  "6th": 5,
});

const NAMED_COLORS = Object.freeze({
  red: "#ef4444",
  blue: "#3b82f6",
  green: "#22c55e",
  orange: "#f97316",
  purple: "#a855f7",
  black: "#111111",
  white: "#ffffff",
});

export function seriesIndexFromReference(value) {
  if (value == null || value === "") return null;
  if (Number.isInteger(Number(value)) && Number(value) >= 0) return Number(value);
  const raw = String(value).trim().toLowerCase();
  if (SERIES_WORDS[raw] != null) return SERIES_WORDS[raw];
  const match = raw.match(/^(?:the\s+)?(first|second|third|fourth|fifth|sixth|1st|2nd|3rd|4th|5th|6th)(?:\s+series)?$/);
  if (match) return SERIES_WORDS[match[1]];
  return null;
}

export function seriesColorField(index) {
  if (index === 0) return "color";
  if (index >= 1 && index <= 5) return `color${index + 1}`;
  return "";
}

export function exactChartColor(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  return NAMED_COLORS[raw] || "";
}

export function stepTitleSize(current, direction) {
  const sizes = LABEL_FONT_SIZES;
  const now = Number(current);
  const index = sizes.includes(now) ? sizes.indexOf(now) : sizes.findIndex((size) => size >= 16);
  const from = index >= 0 ? index : sizes.indexOf(16);
  if (direction === "smaller") return sizes[Math.max(0, from - 1)];
  if (direction === "larger") return sizes[Math.min(sizes.length - 1, from + 1)];
  return sizes[from];
}

export function resolveChartTarget({ args = {}, context, charts = [] } = {}) {
  const ctx = sanitizeClientContext(context || {});
  const explicit = String(args.chartId || args.blockId || "").trim();
  if (explicit) return { ok: true, chartId: explicit, source: "args" };

  const reference = String(args.reference || args.target || "").trim().toLowerCase();
  const wantsThis = !reference || /^(this|that|selected|current)(\s+chart)?$/.test(reference);

  if (ctx.chartId && wantsThis) return { ok: true, chartId: ctx.chartId, source: "selection" };

  const available = charts.filter((chart) => chart?.id);
  if (available.length === 1 && wantsThis) {
    return { ok: true, chartId: available[0].id, source: "only_chart" };
  }
  if (available.length > 1 || (wantsThis && !ctx.chartId)) {
    return {
      ok: false,
      status: "needs_clarification",
      explanation: "Which chart should I change? Select it, or name the chart.",
    };
  }
  return {
    ok: false,
    status: "needs_clarification",
    explanation: "Select a chart before asking me to change it.",
  };
}

export function resolveProjectTarget({ command, context, mutation = false } = {}) {
  const ctx = sanitizeClientContext(context || {});
  const explicit = String(command?.target?.projectId || command?.args?.projectId || "").trim();
  if (explicit) return { ok: true, projectId: explicit, source: "args" };
  if (ctx.projectId) return { ok: true, projectId: ctx.projectId, source: "client" };
  if (!mutation && command?.capabilityId === "workspace.list") {
    return { ok: true, projectId: "", source: "list" };
  }
  if (command?.capabilityId === "workspace.create") {
    return { ok: true, projectId: String(command?.args?.projectId || ""), source: "create" };
  }
  return {
    ok: false,
    status: "needs_clarification",
    explanation: mutation
      ? "Open the project you want to change. I will not guess from the first available project."
      : "A project id is required.",
  };
}

export function expandChartSpeechArgs({ args = {}, design } = {}) {
  const next = { ...(args || {}) };
  if (next.role) next.role = resolveChartTextRole(next.role);
  if (next.format && typeof next.format === "object" && next.format.fontWeight != null) {
    next.format = { ...next.format, fontWeight: resolveChartFontWeight(next.format.fontWeight) };
  }
  const seriesIndex =
    next.seriesIndex != null
      ? seriesIndexFromReference(next.seriesIndex)
      : seriesIndexFromReference(next.series || next.referenceSeries);
  if (seriesIndex != null && (next.color || next.value) && !next.field) {
    const field = seriesColorField(seriesIndex);
    const color = exactChartColor(next.color || next.value);
    if (field && color) {
      next.field = field;
      next.value = color;
    }
  }
  if ((next.relativeSize === "smaller" || next.relativeSize === "larger" || next.make === "smaller" || next.make === "larger") && !next.format) {
    const role = next.role || "title";
    const current = readTextFormat(design?.options || {}, role);
    next.role = role;
    next.format = {
      ...(current || {}),
      fontSize: stepTitleSize(current?.fontSize, next.relativeSize || next.make),
    };
  }
  return next;
}
