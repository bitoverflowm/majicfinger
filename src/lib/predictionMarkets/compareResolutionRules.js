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
 * Pull Polymarket market description (resolution prose) via Gamma proxy.
 * @param {{ conditionId?: string; slug?: string; entityId?: string }} ref
 * @param {AbortSignal} [signal]
 */
export async function fetchPolymarketMarketRules(ref, signal) {
  const conditionId = clean(ref?.conditionId);
  const slug = clean(ref?.slug);
  const entityId = clean(ref?.entityId);
  const params = new URLSearchParams({ query: "getMarket" });
  if (entityId) params.set("id", entityId);
  else if (slug) {
    params.set("query", "getMarketBySlug");
    params.set("slug", slug);
  } else if (conditionId) {
    params.set("query", "listMarkets");
    params.set("condition_ids", conditionId);
    params.set("limit", "1");
    params.set("closed", "true");
  } else {
    return { title: "", rules: "" };
  }
  const res = await fetch(`/api/integrations/polymarket?${params}`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
    signal,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof body?.message === "string"
        ? body.message
        : typeof body?.error === "string"
          ? body.error
          : "Could not load Polymarket market rules.",
    );
  }
  const rows = Array.isArray(body?.data)
    ? body.data
    : Array.isArray(body)
      ? body
      : body?.data && typeof body.data === "object"
        ? [body.data]
        : body?.market
          ? [body.market]
          : body?.question || body?.description
            ? [body]
            : [];
  const market = rows[0] || {};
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
