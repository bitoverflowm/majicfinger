import {
  DAY, aggregate, chartRowLabel, describeColumns, getChartStyle, getChartType, isRowMapIndex,
  parseDate, parseNumber, chartMappingColumns, resolveMapping, resolveOptions,
} from "@/lib/chartDesign";

const END = Date.UTC(2026, 7, 21);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const round = (n) => Math.round(n * 100) / 100;

function table(title, columns, rows) {
  return {
    id: "sample",
    title,
    columns: columns.map((c, i) => ({ id: `sample-${i}`, title: c })),
    rows: rows.map((r) => r.map(String)),
    rowCount: rows.length,
    sample: true,
  };
}

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleIdentity(type, style) {
  if (style === "stock") {
    if (type === "price") return { symbol: "NVDA", name: "NVIDIA", start: 118, seed: 31 };
    return { symbol: "AAPL", name: "Apple Inc.", start: 189, seed: 17 };
  }
  if (style === "crypto") {
    if (type === "orderbook") return { symbol: "ETH", name: "Ethereum · USDT", start: 3842.6, seed: 55 };
    return { symbol: "BTC", name: type === "depth" ? "Bitcoin · USDT" : "Bitcoin", start: 61400, seed: 41 };
  }
  if (style === "tvl") return { symbol: "TVL", name: "Solana DeFi", start: 6.12e9, seed: 8 };
  return { symbol: "SOL", name: type === "depth" || type === "orderbook" ? "Solana · USDC" : "Solana", start: 128, seed: 20 };
}

const sampleCache = new Map();
export function sampleSheet(design) {
  const type = design.type;
  const style = getChartStyle(type, design.style)?.id || "default";
  const key = `${type}:${style}`;
  if (sampleCache.has(key)) return sampleCache.get(key);
  const identity = sampleIdentity(type, style);
  const rand = random(identity.seed);
  let result;
  if (["market", "candlestick", "indicator", "price", "portfolio", "liveline"].includes(type)) {
    const count = type === "price" || type === "liveline" ? 30 : type === "candlestick" ? 30 : 120;
    let price = identity.start;
    const rows = [];
    for (let i = 0; i < count; i += 1) {
      const open = price;
      const close = Math.max(0.01, open * (1 + 0.003 + (rand() - 0.5) * 0.045));
      const high = Math.max(open, close) * (1 + rand() * 0.012);
      const low = Math.min(open, close) * (1 - rand() * 0.012);
      const date = iso(END - (count - 1 - i) * DAY);
      if (type === "price" || type === "liveline") rows.push([date, round(close), round(3420 * (1 + i * 0.004 + Math.sin(i / 3) * 0.025))]);
      else if (type === "portfolio") rows.push([date, round(42000 * close / identity.start), 40000 + Math.floor(i / 30) * 1800]);
      else rows.push([date, round(open), round(high), round(low), round(close), Math.round(400000 + rand() * 1200000)]);
      price = close;
    }
    const columns = type === "price" || type === "liveline" ? ["Date", "Price", "Benchmark"]
      : type === "portfolio" ? ["Date", "Portfolio value", "Cost basis"]
        : ["Date", "Open", "High", "Low", "Close", "Volume"];
    result = table(identity.name, columns, rows);
  } else if (type === "depth" || type === "orderbook") {
    const rows = [];
    const mid = identity.start;
    const step = Math.max(0.01, mid * 0.0008);
    for (let i = 1; i <= 16; i += 1) {
      rows.push([round(mid - step * i), Math.round((200 + i * 65) * (0.5 + rand())), "Bid"]);
      rows.push([round(mid + step * i), Math.round((200 + i * 65) * (0.5 + rand())), "Ask"]);
    }
    result = table(identity.name, ["Price", "Size", "Side"], rows);
  } else if (type === "histogram") {
    const rows = Array.from({ length: 300 }, () => {
      const normal = Math.sqrt(-2 * Math.log(Math.max(1e-6, rand()))) * Math.cos(2 * Math.PI * rand());
      return [round(Math.exp((style === "orders" ? 4.05 : 3.4) + normal * 0.5))];
    });
    result = table("Sample data", [style === "orders" ? "Order value" : "Latency"], rows);
  } else if (type === "heatmap") {
    result = table("Sample data", ["Holder", "Shares", "Change", "Group"], [
      ["Holder A", 4800, 12, "Large"], ["Holder B", 3600, -5, "Large"], ["Holder C", 2900, 8, "Large"],
      ["Holder D", 2100, 3, "Medium"], ["Holder E", 1700, -9, "Medium"], ["Holder F", 1300, 6, "Medium"],
      ["Holder G", 950, -2, "Small"], ["Holder H", 700, 4, "Small"], ["Holder I", 420, 1, "Small"],
    ]);
  } else if (type === "cohort") {
    const weekly = style === "weekly";
    const rows = Array.from({ length: 8 }, (_, i) => {
      const label = weekly ? `Week ${i + 1}` : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"][i];
      return [label, Math.round(420 + rand() * 900), ...Array.from({ length: 8 }, (_, p) =>
        p > 7 - i ? "" : p === 0 ? 100 : round(58 * Math.pow(0.88, p - 1) + rand() * 8))];
    });
    result = table("Sample data", ["Cohort", "Users", ...Array.from({ length: 8 }, (_, i) => `Period ${i}`)], rows);
  } else if (type === "calendar") {
    const rows = Array.from({ length: 365 }, (_, i) => {
      const r = rand();
      return [iso(END - (364 - i) * DAY), r < 0.25 ? 0 : Math.round(r * (style === "deploys" ? 8 : 14))];
    });
    result = table("Sample data", ["Date", style === "deploys" ? "Deploys" : "Contributions"], rows);
  } else if (type === "pie" || type === "radial") {
    result = table("Sample data", ["Browser", "Desktop", "Mobile"], [
      ["Chrome", 275, 110], ["Safari", 200, 160], ["Firefox", 187, 65], ["Edge", 173, 40], ["Other", 90, 55],
    ]);
  } else if (type === "radar") {
    result = table("Sample data", ["Metric", "Desktop", "Mobile"], [
      ["Speed", 186, 80], ["Reliability", 305, 200], ["Usability", 237, 120],
      ["Security", 273, 190], ["Scale", 209, 130], ["Cost", 214, 140],
    ]);
  } else {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
    const desktop = [186, 305, 237, 273, 209, 314];
    const mobile = [80, 200, 120, 190, 130, 140];
    result = table("Sample data", ["Month", "Desktop", "Mobile"], months.map((m, i) => [
      m, type === "bar" && style === "negative" ? [186, -80, 237, -120, 209, -60][i] : desktop[i], mobile[i],
    ]));
  }
  sampleCache.set(key, result);
  return result;
}

export const hasIndex = (v) => Number.isInteger(v) && v >= 0;

export function buildChartModel(design, sheet, selection) {
  const def = getChartType(design?.type);
  if (!def) return null;
  const options = resolveOptions(design);
  const sample = !selection?.selected;
  const source = sample ? sampleSheet(design) : sheet;
  if (!source) return { def, options, sample, columns: [], mapping: {}, rows: [], source: null };
  const chosen = sample ? null : selection;
  const columns = sample ? describeColumns(source, chosen) : chartMappingColumns(source, chosen, design);
  // Sample charts always use their own automatic mapping.
  const mapping = resolveMapping(sample ? { ...design, mapping: {} } : design, columns);
  const titleOf = (index) => columns.find((c) => c.index === index)?.title || source.columns[index]?.title || "";
  const x = mapping.x;
  const xColumn = columns.find((c) => c.index === x);
  const numericMaps = def.fields.flatMap((field) => {
    if (field.accepts !== "number") return [];
    const value = mapping[field.key];
    return Array.isArray(value) ? value : hasIndex(value) ? [value] : [];
  });
  const rowSeries = !sample && numericMaps.some(isRowMapIndex) && numericMaps.every(isRowMapIndex);

  let rows;
  if (rowSeries) {
    const scope = chosen?.columns?.length ? chosen.columns : source.columns.map((_, index) => index);
    rows = scope.map((col) => {
      const cells = [];
      for (const field of columns) {
        if (field.kind === "row") cells[field.index] = source.rows[field.row]?.[col] ?? "";
      }
      return { cells, index: col, label: source.columns[col]?.title || `Column ${col + 1}` };
    });
  } else {
    const sourceRows = source.rows || [];
    const picked = chosen?.rows?.length ? new Set(chosen.rows) : null;
    rows = sourceRows
      .map((cells, index) => ({ cells, index, rowLabel: chartRowLabel(source, index) }))
      .filter((row) => !picked || picked.has(row.index));
  }
  const primary = Array.isArray(mapping.y) ? mapping.y : hasIndex(mapping.y) ? [mapping.y] : [];

  const numericFields = def.fields.filter((f) => f.accepts === "number" && f.key !== "x");
  const required = numericFields.filter((f) => !f.optional);
  const requiredIndices = [...new Set(required.flatMap((f) => {
    const v = mapping[f.key];
    return Array.isArray(v) ? v : hasIndex(v) ? [v] : [];
  }))];

  rows = rows.filter((r) => {
    if (!r.cells.some((v) => v != null && v !== "")) return false;
    if (options.missing !== "skip" || !requiredIndices.length) return true;
    return requiredIndices.some((i) => parseNumber(r.cells[i]) != null);
  });

  const valueOf = (row, index) => {
    if (!hasIndex(index)) return null;
    const n = parseNumber(row.cells[index]);
    if (n == null && options.missing === "zero") return 0;
    return n;
  };

  // Combine repeated dimension values when requested.
  if (options.aggregation && options.aggregation !== "none" && hasIndex(x)) {
    const groups = new Map();
    for (const row of rows) {
      const group = hasIndex(mapping.group) ? row.cells[mapping.group] : "";
      const key = JSON.stringify([row.label || (isRowMapIndex(x) ? row.rowLabel : row.cells[x]) || "", group ?? ""]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    const numeric = new Set();
    for (const f of numericFields) {
      const v = mapping[f.key];
      (Array.isArray(v) ? v : [v]).forEach((i) => { if (hasIndex(i) && i !== x) numeric.add(i); });
    }
    rows = [...groups.values()].map((list) => {
      const cells = [...list[0].cells];
      for (const i of numeric) {
        const result = aggregate(list.map((r) => parseNumber(r.cells[i])), options.aggregation);
        cells[i] = result == null ? "" : String(result);
      }
      return { cells, index: list[0].index, label: list[0].label, rowLabel: list[0].rowLabel };
    });
  }

  const chronological = ["market", "candlestick", "indicator", "price", "portfolio", "calendar"].includes(def.id);
  const sort = options.sort !== "none" ? options.sort : chronological && xColumn?.type === "date" ? "xAsc" : "none";
  if (sort !== "none") {
    const compareX = (a, b) => {
      const av = a.label || (isRowMapIndex(x) ? a.rowLabel : a.cells[x]) || "";
      const bv = b.label || (isRowMapIndex(x) ? b.rowLabel : b.cells[x]) || "";
      if (xColumn?.type === "date") return (parseDate(av, xColumn.title) ?? 0) - (parseDate(bv, xColumn.title) ?? 0);
      if (xColumn?.type === "number") return (parseNumber(av) ?? 0) - (parseNumber(bv) ?? 0);
      return String(av).localeCompare(String(bv), undefined, { numeric: true });
    };
    const yIndex = primary[0];
    rows = [...rows].sort((a, b) => {
      if (sort === "xAsc") return compareX(a, b);
      if (sort === "xDesc") return compareX(b, a);
      const d = (valueOf(a, yIndex) ?? 0) - (valueOf(b, yIndex) ?? 0);
      return sort === "yAsc" ? d : -d;
    });
  }
  if (options.limit > 0) rows = rows.slice(0, options.limit);

  const labelOf = (row) => {
    if (row.label) return String(row.label);
    if (isRowMapIndex(x)) return String(row.rowLabel || row.index + 1);
    if (hasIndex(x)) return String(row.cells[x] ?? "");
    return String(row.index + 1);
  };
  const timeOf = (row, i) => {
    const raw = isRowMapIndex(x) ? row.rowLabel : row.cells[x];
    if (hasIndex(x) || row.label) {
      const t = parseDate(row.label || raw, titleOf(x));
      if (t != null) return t;
    }
    return END - (rows.length - 1 - i) * DAY;
  };

  return { def, options, sample, columns, mapping, rows, source, titleOf, valueOf, labelOf, timeOf, xColumn };
}
