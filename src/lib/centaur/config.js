/**
 * Centaur REST credentials for the Social Signals demo.
 *
 * `CENTAUR_REST_DEV` is the primary server secret (API key for `x-api-key`).
 * In production prefer `CENTAUR_REST` / `CENTAUR_API_KEY` when set.
 *
 * Optional overrides:
 * - `CENTAUR_REST_BASE` — API origin (default https://api.centaur.io)
 * - If `CENTAUR_REST_DEV` itself is an https URL, treat it as the base and
 *   read the key from `CENTAUR_API_KEY` / `CENTAUR_REST`.
 */

const DEFAULT_BASE = "https://api.centaur.io";

const ASSET_CLASSES = Object.freeze(["crypto", "stocks", "indices", "commodities", "fx"]);

export function isCentaurAssetClass(value) {
  return ASSET_CLASSES.includes(String(value || "").trim().toLowerCase());
}

export function centaurAssetClasses() {
  return ASSET_CLASSES;
}

function firstNonEmpty(...values) {
  for (const value of values) {
    const trimmed = String(value || "").trim();
    if (trimmed) return trimmed;
  }
  return "";
}

function looksLikeUrl(value) {
  return /^https?:\/\//i.test(value);
}

/**
 * @returns {{ apiKey: string, baseUrl: string, configured: boolean }}
 */
export function resolveCentaurRestConfig() {
  const isProd = process.env.NODE_ENV === "production";
  const primary = firstNonEmpty(
    isProd ? process.env.CENTAUR_REST : process.env.CENTAUR_REST_DEV,
    process.env.CENTAUR_REST_DEV,
    process.env.CENTAUR_REST,
    process.env.CENTAUR_API_KEY,
  );

  let apiKey = "";
  let baseUrl = firstNonEmpty(process.env.CENTAUR_REST_BASE, DEFAULT_BASE);

  if (looksLikeUrl(primary)) {
    baseUrl = primary.replace(/\/+$/, "").replace(/\/v2$/i, "");
    apiKey = firstNonEmpty(process.env.CENTAUR_API_KEY, process.env.CENTAUR_REST, process.env.CENTAUR_REST_DEV);
    if (looksLikeUrl(apiKey)) apiKey = "";
  } else {
    apiKey = primary;
  }

  return {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, "") || DEFAULT_BASE,
    configured: Boolean(apiKey),
  };
}
