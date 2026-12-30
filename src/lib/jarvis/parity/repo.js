import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

export function repoPath(relativePath) {
  return join(REPO_ROOT, relativePath);
}

export function readRepoFile(relativePath) {
  return readFileSync(repoPath(relativePath), "utf8");
}

export function repoFileExists(relativePath) {
  return existsSync(repoPath(relativePath));
}
