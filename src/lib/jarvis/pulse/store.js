import dbConnect from "@/lib/dbConnect";
import { DEFAULT_PULSE_PREFERENCES, sanitizePulsePreferences } from "./preferences.js";

const memory = {
  preferences: new Map(),
  visits: new Map(),
  briefings: new Map(),
};

async function mongoReady() {
  try {
    await dbConnect();
    return true;
  } catch {
    return false;
  }
}

async function models() {
  return import("@/models/JarvisPulseState");
}

export function resetPulseMemoryStore() {
  memory.preferences.clear();
  memory.visits.clear();
  memory.briefings.clear();
}

export async function loadPulsePreferences(userId) {
  const id = String(userId);
  if (await mongoReady()) {
    const { JarvisPulsePreference } = await models();
    const row = await JarvisPulsePreference.findOne({ userId: id }).lean();
    if (!row) return { ...DEFAULT_PULSE_PREFERENCES };
    return sanitizePulsePreferences({ ...row.preferences, bumpVersion: false }, { ...DEFAULT_PULSE_PREFERENCES, version: row.version || 1 });
  }
  return memory.preferences.get(id) || { ...DEFAULT_PULSE_PREFERENCES };
}

export async function savePulsePreferences(userId, patch) {
  const id = String(userId);
  const current = await loadPulsePreferences(id);
  const next = sanitizePulsePreferences({ ...current, ...patch, bumpVersion: true }, current);
  next.version = Number(current.version || 1) + 1;
  if (await mongoReady()) {
    const { JarvisPulsePreference } = await models();
    await JarvisPulsePreference.findOneAndUpdate(
      { userId: id },
      { $set: { preferences: next, version: next.version, userId: id } },
      { upsert: true, new: true },
    );
    return next;
  }
  memory.preferences.set(id, next);
  return next;
}

export async function loadPulseVisit(userId) {
  const id = String(userId);
  if (await mongoReady()) {
    const { JarvisPulseVisit } = await models();
    return (await JarvisPulseVisit.findOne({ userId: id }).lean()) || emptyVisit(id);
  }
  return memory.visits.get(id) || emptyVisit(id);
}

function emptyVisit(userId) {
  return {
    userId,
    lastInteractiveAt: null,
    lastBriefingViewedAt: null,
    lastCompletedBriefingId: "",
    pulseProjectId: "",
    coverageWatermarks: {},
    currentGeneration: 0,
  };
}

export async function claimPulseProjectId(userId, projectId) {
  const id = String(userId);
  const wanted = String(projectId || "");
  if (!wanted) return "";
  if (await mongoReady()) {
    const { JarvisPulseVisit } = await models();
    const existing = await JarvisPulseVisit.findOne({ userId: id }).lean();
    if (existing?.pulseProjectId) return String(existing.pulseProjectId);
    try {
      const claimed = await JarvisPulseVisit.findOneAndUpdate(
        { userId: id, $or: [{ pulseProjectId: "" }, { pulseProjectId: { $exists: false } }, { pulseProjectId: null }] },
        { $set: { userId: id, pulseProjectId: wanted } },
        { upsert: true, new: true },
      ).lean();
      if (claimed?.pulseProjectId) return String(claimed.pulseProjectId);
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    const winner = await JarvisPulseVisit.findOne({ userId: id }).lean();
    return String(winner?.pulseProjectId || wanted);
  }
  const current = memory.visits.get(id) || emptyVisit(id);
  if (current.pulseProjectId) return String(current.pulseProjectId);
  const next = { ...current, pulseProjectId: wanted, userId: id };
  memory.visits.set(id, next);
  return wanted;
}

export async function savePulseVisit(userId, patch) {
  const id = String(userId);
  const current = await loadPulseVisit(id);
  const next = { ...current, ...patch, userId: id };
  if (await mongoReady()) {
    const { JarvisPulseVisit } = await models();
    return JarvisPulseVisit.findOneAndUpdate({ userId: id }, { $set: next }, { upsert: true, new: true }).lean();
  }
  memory.visits.set(id, next);
  return next;
}

function livePulseRuns() {
  if (!globalThis.__lycheePulseLiveRuns) globalThis.__lycheePulseLiveRuns = new Map();
  return globalThis.__lycheePulseLiveRuns;
}

export function markPulseRunLive(idempotencyKey, token = "live") {
  if (idempotencyKey) livePulseRuns().set(String(idempotencyKey), String(token || "live"));
}

export function clearPulseRunLive(idempotencyKey, token) {
  if (!idempotencyKey) return;
  const key = String(idempotencyKey);
  if (token != null && livePulseRuns().get(key) !== String(token)) return;
  livePulseRuns().delete(key);
}

export function pulseRunIsLive(idempotencyKey) {
  return livePulseRuns().has(String(idempotencyKey || ""));
}

export async function claimPulseBriefing({ userId, generation, projectId, idempotencyKey, window, preferenceVersion }) {
  if (await mongoReady()) {
    const { JarvisPulseBriefing } = await models();
    const existing = await JarvisPulseBriefing.findOne({ idempotencyKey }).lean();
    if (existing) {
      if (String(existing.projectId) !== String(projectId) || Number(existing.preferenceVersion) !== Number(preferenceVersion)) {
        return { claimed: false, mismatch: true, briefing: existing };
      }
      const ageMs = Date.now() - new Date(existing.heartbeatAt || existing.updatedAt || existing.claimedAt || 0).getTime();
      const stale = ageMs > 120000;
      if (
        (existing.status === "running" || existing.status === "pending") &&
        stale &&
        (!pulseRunIsLive(idempotencyKey) || ageMs > 180000)
      ) {
        const reclaimed = await JarvisPulseBriefing.findOneAndUpdate(
          { _id: existing._id, status: { $in: ["running", "pending"] } },
          { $set: { status: "running", claimedAt: new Date(), heartbeatAt: new Date(), lastError: "reclaimed_stale_run" } },
          { new: true },
        ).lean();
        if (reclaimed) {
          markPulseRunLive(idempotencyKey, reclaimed.claimedAt?.toISOString?.() || String(reclaimed.claimedAt));
          return { claimed: true, briefing: reclaimed, reclaimed: true };
        }
      }
      return { claimed: false, briefing: existing };
    }
    try {
      const created = await JarvisPulseBriefing.create({
        userId: String(userId),
        generation,
        projectId,
        idempotencyKey,
        status: "running",
        window,
        preferenceVersion,
        claimedAt: new Date(),
      });
      const briefing = created.toObject();
      markPulseRunLive(idempotencyKey, briefing.claimedAt?.toISOString?.() || String(briefing.claimedAt || ""));
      return { claimed: true, briefing };
    } catch (error) {
      if (error?.code === 11000) {
        const replay = await JarvisPulseBriefing.findOne({ idempotencyKey }).lean();
        if (replay && (String(replay.projectId) !== String(projectId) || Number(replay.preferenceVersion) !== Number(preferenceVersion))) {
          return { claimed: false, mismatch: true, briefing: replay };
        }
        return { claimed: false, briefing: replay };
      }
      throw error;
    }
  }
  if (memory.briefings.has(idempotencyKey)) {
    const existing = memory.briefings.get(idempotencyKey);
    if (String(existing.projectId) !== String(projectId) || Number(existing.preferenceVersion) !== Number(preferenceVersion)) {
      return { claimed: false, mismatch: true, briefing: existing };
    }
    const ageMs = Date.now() - new Date(existing.heartbeatAt || existing.updatedAt || existing.claimedAt || 0).getTime();
    if ((existing.status === "running" || existing.status === "pending") && ageMs > 120000 && (!pulseRunIsLive(idempotencyKey) || ageMs > 180000)) {
      existing.claimedAt = new Date();
      existing.heartbeatAt = new Date();
      existing.updatedAt = new Date();
      markPulseRunLive(idempotencyKey, existing.claimedAt.toISOString());
      existing.lastError = "reclaimed_stale_run";
      memory.briefings.set(idempotencyKey, existing);
      return { claimed: true, briefing: existing, reclaimed: true };
    }
    return { claimed: false, briefing: existing };
  }
  const briefing = {
    _id: idempotencyKey,
    userId: String(userId),
    generation,
    projectId,
    idempotencyKey,
    status: "running",
    window,
    preferenceVersion,
    claimedAt: new Date(),
  };
  memory.briefings.set(idempotencyKey, briefing);
  markPulseRunLive(idempotencyKey);
  return { claimed: true, briefing };
}

export async function readPulseBriefing(id) {
  if (!id) return null;
  if (await mongoReady()) {
    const { JarvisPulseBriefing } = await models();
    return JarvisPulseBriefing.findById(id).lean();
  }
  for (const [key, row] of memory.briefings) {
    if (String(row._id) === String(id) || key === id) return row;
  }
  return null;
}

export async function updatePulseBriefing(id, patch) {
  if (await mongoReady()) {
    const { JarvisPulseBriefing } = await models();
    return JarvisPulseBriefing.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
  }
  for (const [key, row] of memory.briefings) {
    if (String(row._id) === String(id) || key === id) {
      const next = { ...row, ...patch };
      memory.briefings.set(key, next);
      return next;
    }
  }
  return null;
}

export async function prunePulseBriefings(userId, keep = 8) {
  const id = String(userId);
  const limit = Math.max(1, Number(keep) || 8);
  if (await mongoReady()) {
    const { JarvisPulseBriefing } = await models();
    const rows = await JarvisPulseBriefing.find({ userId: id }).sort({ generation: -1 }).select({ _id: 1 }).lean();
    const drop = rows.slice(limit).map((row) => row._id);
    if (drop.length) await JarvisPulseBriefing.deleteMany({ _id: { $in: drop }, userId: id });
    return drop.length;
  }
  const rows = [...memory.briefings.values()].filter((row) => row.userId === id).sort((a, b) => b.generation - a.generation);
  for (const row of rows.slice(limit)) memory.briefings.delete(row.idempotencyKey);
  return Math.max(0, rows.length - limit);
}

export async function latestPulseBriefing(userId) {
  const id = String(userId);
  if (await mongoReady()) {
    const { JarvisPulseBriefing } = await models();
    return JarvisPulseBriefing.findOne({ userId: id }).sort({ generation: -1 }).lean();
  }
  return [...memory.briefings.values()].filter((row) => row.userId === id).sort((a, b) => b.generation - a.generation)[0] || null;
}

export async function latestCompletedPulseBriefing(userId) {
  const id = String(userId);
  if (await mongoReady()) {
    const { JarvisPulseBriefing } = await models();
    return JarvisPulseBriefing.findOne({ userId: id, status: { $in: ["complete", "partial"] } }).sort({ generation: -1 }).lean();
  }
  return [...memory.briefings.values()]
    .filter((row) => row.userId === id && ["complete", "partial"].includes(String(row.status || "")))
    .sort((a, b) => b.generation - a.generation)[0] || null;
}
