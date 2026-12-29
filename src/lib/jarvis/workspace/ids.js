/** Stable ids for workspace command adapters. */

let seq = 0;

export function newWorkspaceId(prefix = "id") {
  seq += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}_${rand}`;
}

export function cloneJson(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}
