import { createMemoryWorkspaceStore } from "../workspace/store.js";
import { createMongoWorkspaceStore } from "../workspace/mongoStore.js";

let injectedWorkspaceStore = null;
let mongoWorkspaceStore = null;
let memoryWorkspaceStore = null;

export function setPlatformWorkspaceStore(store) {
  injectedWorkspaceStore = store;
}

export function resetPlatformWorkspaceStore() {
  injectedWorkspaceStore = null;
  mongoWorkspaceStore = null;
  memoryWorkspaceStore = null;
}

export async function loadAuthorizedProjectIds(userId) {
  if (!/^[a-fA-F0-9]{24}$/.test(String(userId || ""))) return [];
  try {
    const store = await getPlatformWorkspaceStore();
    const rows = await store.list({ userId: String(userId) });
    return rows.map((row) => String(row.projectId));
  } catch {
    return [];
  }
}

export async function getPlatformWorkspaceStore() {
  if (injectedWorkspaceStore) return injectedWorkspaceStore;
  if (process.env.JARVIS_WORKSPACE_STORE === "memory") {
    if (!memoryWorkspaceStore) memoryWorkspaceStore = createMemoryWorkspaceStore();
    return memoryWorkspaceStore;
  }
  if (!mongoWorkspaceStore) {
    try {
      mongoWorkspaceStore = createMongoWorkspaceStore();
      await mongoWorkspaceStore.list({ userId: "jarvis-store-probe", isOwner: true });
    } catch {
      if (!memoryWorkspaceStore) memoryWorkspaceStore = createMemoryWorkspaceStore();
      return memoryWorkspaceStore;
    }
  }
  return mongoWorkspaceStore;
}
