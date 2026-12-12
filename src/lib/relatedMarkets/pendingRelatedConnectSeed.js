/**
 * Related panel → single-venue Integration Connect build handoff.
 * Arms a live pick; IntegrationBuildWorkspace takes it once on mount.
 */

/** @type {{ integrationId: string, pick: Record<string, unknown> } | null} */
let pending = null;

/**
 * @param {{ integrationId?: string, pick?: Record<string, unknown> } | null | undefined} seed
 */
export function armRelatedConnectSeed(seed) {
  const integrationId = String(seed?.integrationId || "").trim();
  const pick = seed?.pick && typeof seed.pick === "object" ? seed.pick : null;
  pending = integrationId && pick ? { integrationId, pick } : null;
}

export function peekRelatedConnectSeed() {
  return pending;
}

export function takeRelatedConnectSeed() {
  const next = pending;
  pending = null;
  return next;
}

export function clearRelatedConnectSeed() {
  pending = null;
}
