import { randomBytes } from "node:crypto";

export function newId(prefix) {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

export function nowIso(now = Date.now()) {
  return new Date(now).toISOString();
}
