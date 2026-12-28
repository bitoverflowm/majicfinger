export const LAKE_END = Date.UTC(2026, 0, 1) / 1000;

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function gammaBase() {
  return (process.env.POLYMARKET_GAMMA_API_URL || "https://gamma-api.polymarket.com").replace(/\/$/, "");
}

export function dataApiBase() {
  return (process.env.POLYMARKET_DATA_API_URL || "https://data-api.polymarket.com").replace(/\/$/, "");
}

export function seconds(value) {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  if (!s) return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    const a = Math.abs(n);
    if (a >= 1e17) return n / 1e9;
    if (a >= 1e14) return n / 1e6;
    if (a >= 1e11) return n / 1e3;
    return n;
  }
  let text = s.replace(" ", "T");
  if (text.includes("T")) text = text.replace(/([+-]\d{2})$/, "$1:00");
  // Athena returns timestamps without a zone; they are UTC.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) text += "Z";
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms / 1000 : null;
}

export function iso(value) {
  const s = seconds(value);
  return s == null ? null : new Date(s * 1000).toISOString();
}

export function number(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function array(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function parseRange(start, end) {
  const parse = (value, name, isEnd) => {
    if (value == null || value === "") return null;
    let s = seconds(value);
    if (s == null) throw new Error(`${name} must be an ISO date or Unix timestamp.`);
    // A date-only end includes that whole UTC day.
    if (isEnd && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
      s += 86399.999;
    }
    return s;
  };
  const from = parse(start, "start_utc", false);
  const to = parse(end, "end_utc", true);
  if (from != null && to != null && from > to) throw new Error("start_utc must be before end_utc.");
  return { start: from, end: to };
}

export function inRange(t, range) {
  if (range.start == null && range.end == null) return true;
  if (t == null) return false;
  if (range.start != null && t < range.start) return false;
  if (range.end != null && t > range.end) return false;
  return true;
}

export function withQuery(base, params = {}) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== "") qs.set(key, String(value));
  }
  const text = qs.toString();
  return text ? `${base}?${text}` : base;
}

export async function getJson(url, { allow404 = false, deadline = 0 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const remaining = deadline ? deadline - Date.now() : 15000;
    if (remaining <= 0) {
      const err = new Error("Historical data request reached its time limit.");
      err.code = "TIMEOUT";
      throw err;
    }
    let res;
    try {
      res = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(Math.max(1, Math.min(15000, remaining))),
      });
    } catch (err) {
      if (attempt < 1 && (!deadline || Date.now() + 500 < deadline)) {
        await sleep(300);
        continue;
      }
      throw err;
    }
    if (allow404 && res.status === 404) {
      await res.text().catch(() => "");
      return null;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      const retry = Number(res.headers.get("retry-after"));
      const wait = retry > 0 ? Math.min(retry * 1000, 3000) : 400 * 2 ** attempt;
      if (!deadline || Date.now() + wait < deadline) {
        await res.text().catch(() => "");
        await sleep(wait);
        continue;
      }
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(text.slice(0, 500) || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }
}
