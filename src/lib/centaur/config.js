/**
 * Centaur REST credentials for the Social Signals demo.
 *
 * Dev: `CENTAUR_REST_DEV` (unchanged).
 * Production (`NODE_ENV === "production"`): `CENTAUR_REST_PROD`.
 *
 * Optional overrides:
 * - `CENTAUR_REST_BASE` — API origin (default https://api.centaur.io)
 * - If the selected key env itself is an https URL, treat it as the base and
 *   read the key from the sibling key env for that runtime.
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

export function isCentaurProductionRuntime() {
  return process.env.NODE_ENV === "production";
}

/** Env var name operators should set for the current runtime. */
export function centaurRestKeyEnvName() {
  return isCentaurProductionRuntime() ? "CENTAUR_REST_PROD" : "CENTAUR_REST_DEV";
}

export function centaurRestNotConfiguredMessage() {
  return `Centaur REST is not configured. Set ${centaurRestKeyEnvName()} (API key) on the server.`;
}

/**
 * @returns {{ apiKey: string, baseUrl: string, configured: boolean }}
 */
export function resolveCentaurRestConfig() {
  const isProd = isCentaurProductionRuntime();
  const primary = isProd
    ? firstNonEmpty(
        process.env.CENTAUR_REST_PROD,
        // Legacy aliases from earlier Social Signals wiring — prefer CENTAUR_REST_PROD.
        process.env.CENTAUR_REST,
        process.env.CENTAUR_API_KEY,
      )
    : firstNonEmpty(process.env.CENTAUR_REST_DEV);

  let apiKey = "";
  let baseUrl = firstNonEmpty(process.env.CENTAUR_REST_BASE, DEFAULT_BASE);

  if (looksLikeUrl(primary)) {
    baseUrl = primary.replace(/\/+$/, "").replace(/\/v2$/i, "");
    apiKey = isProd
      ? firstNonEmpty(process.env.CENTAUR_REST_PROD, process.env.CENTAUR_API_KEY, process.env.CENTAUR_REST)
      : firstNonEmpty(process.env.CENTAUR_API_KEY, process.env.CENTAUR_REST_DEV);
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
