/**
 * Compare resolution rules for a Kalshi ↔ Polymarket market pair.
 * GPT path uses Jarvis LLM when configured; otherwise a light heuristic.
 */

/**
 * @typedef {{
 *   similarities: string[];
 *   differences: string[];
 *   note?: string;
 *   source: "gpt" | "heuristic";
 * }} ResolutionCompareResult
 */

/**
 * @param {string | null | undefined} text
 */
function clean(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

/**
 * @param {string} text
 */
function sentences(text) {
  return clean(text)
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 12);
}

/**
 * Side-by-side heuristic when the language model is unavailable.
 * @param {{ title?: string; rules?: string }} left
 * @param {{ title?: string; rules?: string }} right
 * @returns {ResolutionCompareResult}
 */
export function compareResolutionRulesHeuristic(left, right) {
  const a = clean(left?.rules);
  const b = clean(right?.rules);
  const similarities = [];
  const differences = [];

  if (!a && !b) {
    return {
      similarities: [],
      differences: ["Neither market returned resolution-rule text to compare."],
      note: "Fetch failed or the venues did not publish rules on these records.",
      source: "heuristic",
    };
  }
  if (!a || !b) {
    differences.push(
      !a
        ? "Kalshi rules text is missing on this market record."
        : "Polymarket description / rules text is missing on this market record.",
    );
    return {
      similarities,
      differences,
      note: "Our engine can make mistakes — confirm settlement on each venue before trading.",
      source: "heuristic",
    };
  }

  const aLower = a.toLowerCase();
  const bLower = b.toLowerCase();
  const sharedTokens = new Set(
    aLower
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length > 4)
      .filter((tok) => bLower.includes(tok)),
  );
  if (sharedTokens.size >= 3) {
    similarities.push(`Both texts mention overlapping terms such as ${[...sharedTokens].slice(0, 5).join(", ")}.`);
  }
  if (/yes|no|binary/i.test(a) && /yes|no|binary/i.test(b)) {
    similarities.push("Both look like binary yes/no markets.");
  }
  if (/before|by |deadline|expire|close/i.test(a) !== /before|by |deadline|expire|close/i.test(b)) {
    differences.push("One side emphasizes a calendar deadline more clearly than the other.");
  }
  if (/official|source|according to|reported by/i.test(a) !== /official|source|according to|reported by/i.test(b)) {
    differences.push("Settlement-source language differs between the two markets.");
  }
  const aLen = sentences(a).length;
  const bLen = sentences(b).length;
  if (Math.abs(aLen - bLen) >= 2) {
    differences.push("One venue’s rules text is substantially longer or more detailed.");
  }
  if (!similarities.length) {
    similarities.push("Titles may align, but shared settlement wording is limited — read both carefully.");
  }
  if (!differences.length) {
    differences.push("No obvious contractual differences jumped out of a text scan; still verify both venues.");
  }
  return {
    similarities,
    differences,
    note: "Heuristic skim only — our engine can make mistakes. Confirm resolution rules on each venue.",
    source: "heuristic",
  };
}

/**
 * Pull Kalshi rules_primary (and secondary) for a ticker via the live proxy.
 * @param {string} ticker
 * @param {AbortSignal} [signal]
 */
export async function fetchKalshiMarketRules(ticker, signal) {
  const t = clean(ticker);
  if (!t) return { title: "", rules: "" };
  const qs = new URLSearchParams({ ticker: t });
  const res = await fetch(`/api/integrations/kalshi-live/markets/get?${qs}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof body?.message === "string" ? body.message : "Could not load Kalshi market rules.");
  }
  const market = body?.market || {};
  const primary = clean(market.rules_primary);
  const secondary = clean(market.rules_secondary);
  return {
    title: clean(market.title || market.yes_sub_title || t),
    rules: [primary, secondary].filter(Boolean).join("\n\n"),
    ticker: t,
    venue: "kalshi",
  };
}

/**
 * Gamma `/markets/{id}` expects a numeric market id — not a conditionId (`0x…`)
 * and not a War Room composite (`polymarket:0x…`).
 * @param {unknown} value
 */
export function isPolymarketGammaMarketNumericId(value) {
  const id = String(value ?? "").trim();
  if (!id) return false;
  if (id.includes(":")) return false;
  if (/^0x[a-f0-9]+$/i.test(id)) return false;
  if (/^market:/i.test(id)) return false;
  return /^\d+$/.test(id);
}

/**
 * Normalize explore / match refs so rules fetch never sends conditionIds as Gamma `id`.
 * @param {{
 *   conditionId?: string;
 *   slug?: string;
 *   entityId?: string;
 *   id?: string;
 *   venueMarketId?: string;
 * }} [ref]
 * @returns {{ conditionId: string; slug: string; entityId: string }}
 */
export function normalizePolymarketRulesRef(ref) {
  const slug = clean(ref?.slug);
  let conditionId = clean(ref?.conditionId || ref?.venueMarketId);
  let entityId = clean(ref?.entityId);
  const rawId = clean(ref?.id);

  const promoteCondition = (value) => {
    const v = clean(value);
    if (!v || conditionId) return;
    if (/^0x[a-f0-9]+$/i.test(v)) {
      conditionId = v;
      return;
    }
    if (v.includes(":")) {
      const tail = v.slice(v.indexOf(":") + 1).trim();
      if (/^0x[a-f0-9]+$/i.test(tail)) conditionId = tail;
    }
  };

  if (entityId && !isPolymarketGammaMarketNumericId(entityId)) {
    promoteCondition(entityId);
    entityId = "";
  }
  if (rawId) {
    if (isPolymarketGammaMarketNumericId(rawId) && !entityId) entityId = rawId;
    else promoteCondition(rawId);
  }
  if (conditionId && conditionId.includes(":")) {
    const tail = conditionId.slice(conditionId.indexOf(":") + 1).trim();
    if (/^0x[a-f0-9]+$/i.test(tail)) conditionId = tail;
  }

  return { conditionId, slug, entityId };
}

/**
 * Human message from Polymarket proxy / Gamma validation payloads.
 * @param {unknown} body
 * @param {string} fallback
 */
export function polymarketRulesErrorMessage(body, fallback = "Could not load Polymarket market rules.") {
  if (!body || typeof body !== "object") return fallback;
  const row = /** @type {Record<string, unknown>} */ (body);
  for (const key of ["message", "error", "msg"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) {
      const text = value.trim();
      // Proxy sometimes stringifies Gamma `{type,error}` into message.
      if (text.startsWith("{") && text.includes("id is invalid")) return "Polymarket market id is invalid — use condition id or slug.";
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object") {
          const nested = polymarketRulesErrorMessage(parsed, "");
          if (nested) return nested;
        }
      } catch {
        /* plain string */
      }
      return text;
    }
    if (value && typeof value === "object") {
      const nested = /** @type {Record<string, unknown>} */ (value);
      for (const nestedKey of ["error", "message", "details"]) {
        const part = nested[nestedKey];
        if (typeof part === "string" && part.trim()) return part.trim();
      }
    }
  }
  if (row.type === "validation error" && typeof row.error === "string" && row.error.trim()) {
    return row.error.trim() === "id is invalid"
      ? "Polymarket market id is invalid — use condition id or slug."
      : row.error.trim();
  }
  return fallback;
}

/**
 * Pull Polymarket market description (resolution prose) via Gamma proxy.
 * Prefer slug / condition_ids — never pass War Room or condition ids as Gamma `id`.
 * @param {{ conditionId?: string; slug?: string; entityId?: string; id?: string; venueMarketId?: string }} ref
 * @param {AbortSignal} [signal]
 */
function polymarketRulesRows(body) {
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body)) return body;
  if (body?.data && typeof body.data === "object") return [body.data];
  if (body?.market) return [body.market];
  if (body?.question || body?.description) return [body];
  return [];
}

async function polymarketRulesGet(params, signal) {
  const res = await fetch(`/api/integrations/polymarket?${params}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(polymarketRulesErrorMessage(body));
  }
  return polymarketRulesRows(body);
}

export async function fetchPolymarketMarketRules(ref, signal) {
  const { conditionId, slug, entityId } = normalizePolymarketRulesRef(ref);
  /** @type {URLSearchParams[]} */
  const attempts = [];
  if (slug) {
    const bySlug = new URLSearchParams({ query: "getMarketBySlug", slug });
    attempts.push(bySlug);
  }
  if (conditionId) {
    const open = new URLSearchParams({
      query: "listMarkets",
      condition_ids: conditionId,
      limit: "1",
    });
    const closed = new URLSearchParams(open);
    closed.set("closed", "true");
    attempts.push(open, closed);
  }
  if (entityId) {
    attempts.push(new URLSearchParams({ query: "getMarket", id: entityId }));
  }
  if (!attempts.length) return { title: "", rules: "" };

  let market = null;
  let lastError = null;
  for (const params of attempts) {
    try {
      const rows = await polymarketRulesGet(params, signal);
      if (rows[0]) {
        market = rows[0];
        break;
      }
    } catch (err) {
      lastError = err;
    }
  }
  if (!market) {
    if (lastError) throw lastError;
    return {
      title: clean(slug || conditionId),
      rules: "",
      conditionId,
      slug,
      venue: "polymarket",
    };
  }
  return {
    title: clean(market.question || market.title || slug || conditionId),
    rules: clean(market.description || market.resolutionSource || ""),
    conditionId: clean(market.conditionId || market.condition_id || conditionId),
    slug: clean(market.slug || slug),
    venue: "polymarket",
  };
}

/**
 * Call the compare-resolution-rules API (GPT when configured).
 * @param {{
 *   kalshi: { title?: string; rules?: string; ticker?: string };
 *   polymarket: { title?: string; rules?: string; conditionId?: string; slug?: string };
 * }} pair
 * @param {AbortSignal} [signal]
 * @returns {Promise<ResolutionCompareResult>}
 */
export async function compareResolutionRulesViaApi(pair, signal) {
  const res = await fetch("/api/integrations/compare-resolution-rules", {
    method: "POST",
    credentials: "same-origin",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(pair),
    signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof body?.error === "string" ? body.error : "Compare failed");
  }
  return {
    similarities: Array.isArray(body.similarities) ? body.similarities.map(String) : [],
    differences: Array.isArray(body.differences) ? body.differences.map(String) : [],
    note: typeof body.note === "string" ? body.note : undefined,
    source: body.source === "gpt" ? "gpt" : "heuristic",
  };
}

/**
 * Sheet title for a cross-venue join result.
 * @param {"kalshi" | "polymarket"} venue
 * @param {string} joinTitle
 * @param {string} marketLabel
 */
export function crossVenueJoinSheetTitle(venue, joinTitle, marketLabel) {
  const venueName = venue === "polymarket" ? "Polymarket" : "Kalshi";
  const join = clean(joinTitle) || "Data";
  const label = clean(marketLabel) || "market";
  const short = label.length > 48 ? `${label.slice(0, 45)}…` : label;
  return `${venueName} · ${join} · ${short}`;
}
