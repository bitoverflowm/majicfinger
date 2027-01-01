/** Human labels and canvas layout for Pulse text. Internal coverage keys stay in the stored coverage object. */

import { sanitizeTextTheme } from "@/lib/textBlockFormat";
import { cloneDocument } from "../workspace/document.js";
import { formatBriefingWindow } from "./window.js";

export const PULSE_TEXT_TITLES = Object.freeze({
  heading: "Jarvis Pulse",
  synthesis: "What stands out",
  coverage: "Source coverage",
  empty: "No relevant changes",
});

const SOURCE_NAMES = Object.freeze({
  polymarket_volume: "Polymarket volume",
  kalshi_volume: "Kalshi volume",
  news: "News",
  large_executions: "Large executions",
  interval_volume: "Interval volume",
  cross_venue: "Cross-venue",
  existing_research: "Followed markets",
  fixture: "Fixture",
});

const RAW_COVERAGE = /polymarket_volume|kalshi_volume|lychee\.newsPulse|large_executions|interval_volume|cross_venue|existing_research/;

export function humanSourceName(name) {
  const key = String(name || "").trim();
  if (SOURCE_NAMES[key]) return SOURCE_NAMES[key];
  if (!key) return "Source";
  return key
    .replace(/[._]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatCoverageLine(name, info) {
  if (!info) return "";
  const label = humanSourceName(name);
  const detail = String(info.label || "").trim();
  if (info.ok) {
    if (detail) return `${label}: ${detail}`;
    if (name === "news") return `${label}: headlines available`;
    return `${label}: available`;
  }
  const reason = detail || (info.error && !/^[a-z0-9_./]+$/i.test(String(info.error)) ? String(info.error) : "");
  return reason ? `${label}: unavailable — ${reason}` : `${label}: unavailable`;
}

export function formatCoverageLines(coverage) {
  return Object.entries(coverage || {})
    .map(([name, info]) => formatCoverageLine(name, info))
    .filter(Boolean);
}

export function humanizePulseTimestamps(text, timezone = "UTC") {
  return String(text || "").replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g, (iso) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone || "UTC",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(date);
    } catch {
      return iso;
    }
  });
}

export function rewriteRawCoverageText(text, coverage) {
  let next = String(text || "");
  if (coverage && typeof coverage === "object") {
    for (const [name, info] of Object.entries(coverage)) {
      const human = formatCoverageLine(name, info);
      if (!human) continue;
      next = next.replaceAll(`${name}:`, `${humanSourceName(name)}:`);
      if (info?.source) next = next.replaceAll(String(info.source), humanSourceName(name));
    }
  }
  for (const [name, label] of Object.entries(SOURCE_NAMES)) {
    next = next.replaceAll(name, label);
  }
  next = next.replaceAll("lychee.newsPulse", "News");
  return next;
}

export function pulseHeadingTheme() {
  return sanitizeTextTheme({ fontSize: "lg", bold: true }, "heading");
}

export function pulseBodyTheme() {
  return sanitizeTextTheme({ fontSize: "sm", bold: false }, "paragraph");
}

export function orderSnapshotRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.some((row) => row && row.rank != null && row.rank !== "")) return list;
  return [...list].sort((a, b) => Number(a?.rank) - Number(b?.rank));
}

export function fittedTextHeight(body, variant = "paragraph", width = 1040) {
  const text = String(body || "");
  const blockWidth = Math.max(240, Number(width) || 1040);
  const chars = Math.max(18, Math.floor(blockWidth / (variant === "heading" ? 12 : 7)));
  const linePx = variant === "heading" ? 32 : 24;
  const lines = text.split("\n").reduce((count, line) => count + Math.max(1, Math.ceil(Math.max(line.length, 1) / chars)), 0);
  const max = variant === "heading" ? 140 : 560;
  return Math.min(max, Math.max(88, 52 + lines * linePx));
}

export function blocksOverlap(a, b) {
  if (!a || !b) return false;
  return (
    (a.x || 0) < (b.x || 0) + (b.w || 0) &&
    (a.x || 0) + (a.w || 0) > (b.x || 0) &&
    (a.y || 0) < (b.y || 0) + (b.h || 0) &&
    (a.y || 0) + (a.h || 0) > (b.y || 0)
  );
}

export function canvasHasOverlap(list) {
  const blocks = Array.isArray(list) ? list : [];
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      if (blocksOverlap(blocks[i], blocks[j])) return true;
    }
  }
  return false;
}

const HIDDEN_COLUMN = /^(id|slug|url|marketid|conditionid|condition_id|gammaid|clobtokenids|event_id|series_ticker|publishedat|timestamp_unix|proxy_wallet|token_id|transaction_hash|ticker|volume|volume1wk|volume1mo|volume1yr|rankedfield|onehourpricechange|oneweekpricechange|startdate|enddate|question)$/i;
const COLUMN_TITLES = Object.freeze({
  timestamp: "Time",
  market_title: "Market",
  marketTitle: "Market",
  title: "Market",
  question: "Market",
  venue: "Venue",
  side: "Side",
  outcome: "Outcome",
  price: "Price",
  size: "Size",
  rank: "Rank",
  volume24hr: "24h volume",
  volume_24h_fp: "24h volume",
  rankedValue: "Ranked value",
  oneDayPriceChange: "1-day price change",
  headline: "Headline",
  source: "Source",
});
const PREFERRED_COLUMNS = [
  "rank",
  "title",
  "question",
  "headline",
  "yes_sub_title",
  "venue",
  "volume24hr",
  "volume_24h_fp",
  "rankedValue",
  "price",
  "oneDayPriceChange",
  "price_change",
  "source",
];

function presentSheet(block) {
  if (block?.type !== "sheet") return block;
  const copied = Array.isArray(block.records) ? block.records.map((row) => ({ ...row })) : [];
  const records = copied.some((row) => row && row.rank != null && row.rank !== "")
    ? orderSnapshotRows(copied)
    : copied;
  if (!records.some((row) => row && row.rank != null && row.rank !== "")) {
    if (records.some((row) => Number.isFinite(Number(row?.volume24hr)))) {
      records.sort((a, b) => Number(b.volume24hr) - Number(a.volume24hr));
    } else if (records.some((row) => Number.isFinite(Number(row?.volume_24h_fp)))) {
      records.sort((a, b) => Number(b.volume_24h_fp) - Number(a.volume_24h_fp));
    }
  }
  const existing = Array.isArray(block.columns) ? block.columns : [];
  const byId = new Map(existing.map((column) => [String(column.id || ""), column]));
  for (const row of records) {
    for (const key of Object.keys(row || {})) {
      if (!byId.has(key)) byId.set(key, { id: key, title: key, width: 128, type: typeof row[key] === "number" ? "number" : "text" });
    }
  }
  const hasTitle = [...byId.keys()].includes("title") || [...byId.keys()].includes("yes_sub_title") || [...byId.keys()].includes("headline");
  const columns = [...byId.values()]
    .filter((column) => column?.id)
    .map((column) => ({
      ...column,
      title: !column.title || column.title === column.id ? COLUMN_TITLES[column.id] || column.id : column.title,
      ...(HIDDEN_COLUMN.test(String(column.id)) && !(column.id === "question" && !hasTitle) ? { hidden: true } : { hidden: false }),
    }))
    .sort((a, b) => {
      const ai = PREFERRED_COLUMNS.indexOf(a.id);
      const bi = PREFERRED_COLUMNS.indexOf(b.id);
      const av = ai === -1 ? 100 + (a.hidden ? 50 : 0) : ai;
      const bv = bi === -1 ? 100 + (b.hidden ? 50 : 0) : bi;
      return av - bv;
    });
  return {
    ...block,
    records: records.length ? records : block.records,
    rowCount: records.length || block.rowCount,
    columns: columns.length ? columns : block.columns,
  };
}

function looksLikePulseTab(list) {
  return (list || []).some((block) => {
    if (block?.type !== "text") return false;
    const title = String(block.title || "");
    const body = String(block.body || "");
    return (
      title === PULSE_TEXT_TITLES.heading ||
      title === PULSE_TEXT_TITLES.synthesis ||
      title === PULSE_TEXT_TITLES.coverage ||
      RAW_COVERAGE.test(body)
    );
  });
}

function rewritePulseText(block, { coverage, window, timezone, findings }) {
  const next = { ...block };
  const title = String(block.title || "");
  if (title === PULSE_TEXT_TITLES.heading || block.textVariant === "heading") {
    const label = formatBriefingWindow(window, timezone || "UTC") || String(block.body || "").split(".")[0];
    next.body = humanizePulseTimestamps(label, timezone);
    next.textVariant = "heading";
    next.textTheme = pulseHeadingTheme();
  } else if (title === PULSE_TEXT_TITLES.synthesis) {
    const coverageText = formatCoverageLines(coverage).join("\n");
    const current = String(block.body || "").trim();
    const recovered = Array.isArray(findings) && findings.length && current === coverageText
      ? findings.map((finding) => `${finding.title}: ${finding.reason || finding.snapshotLabel || finding.title}`).join("\n")
      : current;
    next.body = humanizePulseTimestamps(rewriteRawCoverageText(recovered, coverage), timezone);
    next.textVariant = "paragraph";
    next.textTheme = pulseBodyTheme();
  } else if (title === PULSE_TEXT_TITLES.coverage) {
    const lines = formatCoverageLines(coverage);
    next.body = humanizePulseTimestamps(lines.length ? lines.join("\n") : rewriteRawCoverageText(block.body, coverage), timezone);
    next.title = title || PULSE_TEXT_TITLES.coverage;
    next.textVariant = "paragraph";
    next.textTheme = pulseBodyTheme();
  } else {
    next.body = humanizePulseTimestamps(rewriteRawCoverageText(block.body, coverage), timezone);
    next.textVariant = block.textVariant === "heading" ? "heading" : "paragraph";
    next.textTheme = block.textVariant === "heading" ? pulseHeadingTheme() : pulseBodyTheme();
  }
  next.h = fittedTextHeight(next.body, next.textVariant, next.w || 1040);
  return next;
}

export function layoutPulseBlocks(list, options = {}) {
  const blocks = (Array.isArray(list) ? list : []).map((block) => ({ ...block }));
  const gap = 16;
  const originX = 28;
  const fullW = 1040;
  const textW = 360;
  const dataW = 640;
  let y = 72;
  const placed = [];
  const metaOrder = [PULSE_TEXT_TITLES.heading, PULSE_TEXT_TITLES.synthesis, PULSE_TEXT_TITLES.coverage, PULSE_TEXT_TITLES.empty];
  const used = new Set();

  for (const title of metaOrder) {
    const index = blocks.findIndex((block, i) => !used.has(i) && block.type === "text" && block.title === title);
    if (index < 0) continue;
    used.add(index);
    const block = rewritePulseText(blocks[index], options);
    block.x = originX;
    block.y = y;
    block.w = fullW;
    block.h = fittedTextHeight(block.body, block.textVariant, block.w);
    placed.push(block);
    y += block.h + gap;
  }

  const rest = blocks.map((block, index) => ({ block, index })).filter((row) => !used.has(row.index));
  let cursor = 0;
  while (cursor < rest.length) {
    const current = rest[cursor];
    if (current.block.type === "text") {
      const text = rewritePulseText(current.block, options);
      text.x = originX;
      text.y = y;
      text.w = textW;
      text.h = fittedTextHeight(text.body, text.textVariant, text.w);
      placed.push(text);
      cursor += 1;
      const group = [];
      while (cursor < rest.length && rest[cursor].block.type !== "text") {
        group.push(rest[cursor].block);
        cursor += 1;
      }
      let dataY = y;
      for (const item of group) {
        const next = presentSheet({ ...item, x: originX + textW + gap, y: dataY, w: dataW });
        if (next.type === "sheet") next.h = Math.max(next.h || 0, 280);
        if (next.type === "chart") next.h = Math.max(next.h || 0, 280);
        placed.push(next);
        dataY += (next.h || 280) + gap;
      }
      y = Math.max(y + text.h, dataY - (group.length ? gap : 0)) + gap;
      continue;
    }
    const next = presentSheet({
      ...current.block,
      x: originX,
      y,
      w: Math.max(current.block.w || dataW, dataW),
    });
    if (next.type === "sheet" || next.type === "chart") next.h = Math.max(next.h || 0, 280);
    placed.push(next);
    y += (next.h || 280) + gap;
    cursor += 1;
  }
  return placed;
}

function samePresentation(before, after) {
  if (before.length !== after.length) return false;
  const byId = new Map(after.map((block) => [block.id, block]));
  return before.every((block) => {
    const next = byId.get(block.id);
    if (!next) return false;
    return (
      block.x === next.x &&
      block.y === next.y &&
      block.w === next.w &&
      block.h === next.h &&
      block.body === next.body &&
      block.title === next.title &&
      JSON.stringify(block.columns || null) === JSON.stringify(next.columns || null) &&
      JSON.stringify((block.records || []).map((row) => row?.rank ?? row?.title ?? row?.headline ?? "")) ===
        JSON.stringify((next.records || []).map((row) => row?.rank ?? row?.title ?? row?.headline ?? "")) &&
      block.textVariant === next.textVariant &&
      JSON.stringify(block.textTheme || null) === JSON.stringify(next.textTheme || null)
    );
  });
}

export function presentPulseDocument(document, options = {}) {
  const next = cloneDocument(document || {});
  let changed = false;
  for (const tabId of Object.keys(next.blocks || {})) {
    const list = next.blocks[tabId];
    if (!Array.isArray(list)) continue;
    if (!looksLikePulseTab(list)) {
      const presented = list.map((block) => (block?.type === "sheet" ? presentSheet(block) : block));
      if (!samePresentation(list, presented)) {
        next.blocks[tabId] = presented;
        changed = true;
      }
      continue;
    }
    const laid = layoutPulseBlocks(list, options);
    if (!samePresentation(list, laid) || canvasHasOverlap(list) || list.some((block) => RAW_COVERAGE.test(String(block.body || "")))) {
      next.blocks[tabId] = laid;
      changed = true;
    }
  }
  return { document: next, changed };
}

export async function presentPulseWorkspace({ store, actor, projectId, coverage, window, timezone, findings } = {}) {
  if (!store || !projectId) return { changed: false };
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const row = await store.get(projectId);
    if (!row || (actor?.userId && String(row.userId) !== String(actor.userId))) return { changed: false };
    const presented = presentPulseDocument(row.document, { coverage, window, timezone, findings });
    if (!presented.changed) return { changed: false, revision: row.revision };
    try {
      const saved = await store.replace(projectId, row.revision, presented.document, {
        capabilityId: "pulse.present",
        commandId: `pulse-present-${projectId}-${row.revision}`,
      });
      return { changed: true, revision: saved?.revision || row.revision + 1 };
    } catch (error) {
      if (error?.code !== "REVISION_CONFLICT") throw error;
    }
  }
  return { changed: false };
}
