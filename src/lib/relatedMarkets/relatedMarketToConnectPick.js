/**
 * Thin adapter: Related panel row → Kalshi Live / Polymarket Connect live pick.
 * Same-venue only — no cross-venue MatchStep / fast-track.
 */

import {
  ensurePolymarketMarketPick,
  polymarketPickFromSuggestion,
} from "@/components/dashboardComposer/polymarketLiveBuild";
import { parseOutcomeList, parseTokenIdList } from "@/lib/polymarketLive/orderbooksCompose";

/**
 * @param {Record<string, unknown> | null | undefined} row
 * @param {{ signal?: AbortSignal }} [opts]
 * @returns {Promise<{ integrationId: "kalshiLive" | "polymarket", pick: Record<string, unknown> } | null>}
 */
export async function relatedMarketToConnectPick(row, opts = {}) {
  const venue = String(row?.venue || "").toLowerCase();
  if (venue === "kalshi") return kalshiConnectPick(row);
  if (venue === "polymarket") return polymarketConnectPick(row, opts);
  return null;
}

/**
 * @param {Record<string, unknown>} row
 */
function kalshiConnectPick(row) {
  const ticker = String(row?.ticker || row?.id || "").trim().toUpperCase();
  if (!ticker) return null;
  const title = String(row?.title || row?.yesSubtitle || row?.eventTitle || ticker).trim() || ticker;
  return {
    integrationId: /** @type {const} */ ("kalshiLive"),
    pick: {
      id: `market:${ticker}`,
      kind: "market",
      ticker,
      label: ticker,
      title,
    },
  };
}

/**
 * @param {Record<string, unknown>} row
 * @param {{ signal?: AbortSignal }} opts
 */
async function polymarketConnectPick(row, opts) {
  const entityId = String(row?.id || row?.marketId || "").trim();
  const slug = String(row?.slug || "").trim();
  const conditionId = String(row?.conditionId || row?.condition_id || "").trim();
  if (!entityId && !slug && !conditionId) return null;

  const tokenIds = parseTokenIdList(row.tokenIds || row.clobTokenIds || row.clob_token_ids);
  const outcomes = parseOutcomeList(row.outcomes || row.outcome);
  const title = String(row.title || row.question || slug || entityId || conditionId).trim();

  let suggestion = {
    id: entityId || undefined,
    slug: slug || undefined,
    conditionId: conditionId || undefined,
    title,
    question: title,
    tokenIds: tokenIds.length ? tokenIds : undefined,
    clobTokenIds: tokenIds.length ? tokenIds : undefined,
    outcomes: outcomes.length ? outcomes : undefined,
    closed: row.closed === true,
  };

  if (!suggestion.tokenIds?.length || !suggestion.conditionId) {
    try {
      const hydrated = await ensurePolymarketMarketPick({
        entityId: entityId || undefined,
        slug: slug || undefined,
        conditionId: conditionId || undefined,
        title,
        tokenIds: suggestion.tokenIds,
        outcomes: suggestion.outcomes,
      });
      if (opts.signal?.aborted) return null;
      suggestion = {
        ...suggestion,
        id: hydrated.entityId || suggestion.id,
        slug: hydrated.slug || suggestion.slug,
        conditionId: hydrated.conditionId || suggestion.conditionId,
        title: hydrated.title || suggestion.title,
        question: hydrated.title || suggestion.question,
        tokenIds: hydrated.tokenIds?.length ? hydrated.tokenIds : suggestion.tokenIds,
        clobTokenIds: hydrated.tokenIds?.length ? hydrated.tokenIds : suggestion.clobTokenIds,
        outcomes: hydrated.outcomes?.length ? hydrated.outcomes : suggestion.outcomes,
      };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
    }
  }

  const pick = polymarketPickFromSuggestion(suggestion);
  if (!pick) return null;
  return {
    integrationId: /** @type {const} */ ("polymarket"),
    pick,
  };
}
