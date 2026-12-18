/**
 * Related panel → single-venue Integration Connect build handoff.
 * Arms a live pick; IntegrationBuildWorkspace claims it on the markets table.
 * `relatedFlow` skips Connect search and lands on MatchStep-style stats.
 * `placeDashboard` opens Kalshi Live on the Markets step with the explored
 * ticker already selected and its `/markets/get` row in the preview. The user
 * stays in the pipeline to add attributes or markets, then Next through joins.
 *
 * `pending` is the one-shot handoff. `active` survives `take` / React Strict Mode
 * effect re-runs so the table-load wipe (`setLivePicks([])`) can re-apply the
 * same Related pick instead of leaving RelatedMarketStatsPane on an empty skeleton.
 */

/** @type {{ integrationId: string, pick: Record<string, unknown>, relatedFlow: boolean, placeDashboard: boolean } | null} */
let pending = null;

/** @type {{ integrationId: string, pick: Record<string, unknown>, relatedFlow: boolean, placeDashboard: boolean } | null} */
let active = null;

/**
 * @param {{ integrationId?: string, pick?: Record<string, unknown>, relatedFlow?: boolean, placeDashboard?: boolean } | null | undefined} seed
 */
export function armRelatedConnectSeed(seed) {
  const integrationId = String(seed?.integrationId || "").trim();
  const pick = seed?.pick && typeof seed.pick === "object" ? seed.pick : null;
  pending =
    integrationId && pick
      ? {
          integrationId,
          pick,
          relatedFlow: seed?.relatedFlow !== false,
          placeDashboard: seed?.placeDashboard === true,
        }
      : null;
  active = pending;
}

export function peekRelatedConnectSeed() {
  return pending || active;
}

/**
 * Claim the armed Related pick for Connect. Clears `pending` but keeps `active`
 * until `clearRelatedConnectSeed` so table-load effect re-runs can re-apply it.
 */
export function takeRelatedConnectSeed() {
  if (pending) {
    active = pending;
    pending = null;
  }
  return active;
}

export function clearRelatedConnectSeed() {
  pending = null;
  active = null;
}
