/**
 * Polymarket condition ids are `0x` plus 64 hex characters.
 * Keep the venue string exactly. Do not pad, trim zeros, or rewrite it.
 * Holder Terminal looks the market up by this id.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function keepPolymarketConditionId(raw) {
  const id = String(raw || "").trim();
  if (!/^0x[a-fA-F0-9]{64}$/.test(id)) return "";
  return id;
}
