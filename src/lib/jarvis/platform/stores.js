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
  const id = String(userId || "");
  if (!/^[a-fA-F0-9]{24}$/.test(id)) return [];
  try {
    if (injectedWorkspaceStore || process.env.JARVIS_WORKSPACE_STORE === "memory") {
      const store = await getPlatformWorkspaceStore();
      const rows = await store.list({ userId: id });
      return rows.map((row) => String(row.projectId));
    }
    const dbConnect = (await import("@/lib/dbConnect")).default;
    await dbConnect();
    const Dashboard = (await import("@/models/WorkspaceDashboards")).default;
    const rows = await Dashboard.find({ user_id: id }).select({ _id: 1 }).lean();
    return (rows || []).map((row) => String(row._id));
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
    mongoWorkspaceStore = createMongoWorkspaceStore();
    await mongoWorkspaceStore.list({ userId: "jarvis-store-probe", isOwner: true });
  }
  return mongoWorkspaceStore;
}
