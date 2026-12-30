import crypto from "crypto";

export function hashPublishPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 32).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

export function verifyPublishPassword(password, stored) {
  const [kind, salt, hash] = String(stored || "").split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const given = crypto.scryptSync(String(password ?? ""), salt, 32);
  const want = Buffer.from(hash, "hex");
  return want.length === given.length && crypto.timingSafeEqual(given, want);
}
