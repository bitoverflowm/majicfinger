import { randomBytes } from "node:crypto";
import dbConnect from "@/lib/dbConnect";
import JarvisWatch from "@/models/JarvisWatch";
import JarvisAlertNotification from "@/models/JarvisAlertNotification";

function publicRow(doc) {
  if (!doc) return null;
  const record = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete record._id;
  delete record.__v;
  return record;
}

export function newWatchId() {
  return `watch_${randomBytes(8).toString("hex")}`;
}

export function newNotificationId() {
  return `ntf_${randomBytes(8).toString("hex")}`;
}

export async function putWatch(record) {
  await dbConnect();
  const saved = await JarvisWatch.findOneAndUpdate(
    { watchId: record.watchId, userId: String(record.userId) },
    { $set: { ...record, userId: String(record.userId) } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  return publicRow(saved);
}

export async function getWatch(watchId) {
  await dbConnect();
  return publicRow(await JarvisWatch.findOne({ watchId: String(watchId || "") }).lean());
}

export async function requireOwnedWatch(actor, watchId) {
  const record = await getWatch(watchId);
  if (!record) return { ok: false, reason: "missing" };
  if (String(record.userId) !== String(actor?.userId || "") && !actor?.isOwner) {
    return { ok: false, reason: "denied" };
  }
  return { ok: true, record };
}

export async function listWatches(userId) {
  await dbConnect();
  const rows = await JarvisWatch.find({ userId: String(userId || "") }).sort({ createdAt: -1 }).lean();
  return rows.map(publicRow);
}

export async function listDueWatches(now = new Date()) {
  await dbConnect();
  const rows = await JarvisWatch.find({
    status: "active",
    $or: [{ nextEvaluateAt: null }, { nextEvaluateAt: { $lte: now } }],
  }).lean();
  return rows.map(publicRow);
}

export async function claimWatch({ watchId, workerId, now = new Date(), leaseMs = 15_000 }) {
  await dbConnect();
  const leaseUntil = new Date(now.getTime() + leaseMs);
  const claimed = await JarvisWatch.findOneAndUpdate(
    {
      watchId,
      status: "active",
      $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }, { leaseOwner: workerId }],
    },
    { $set: { leaseOwner: workerId, leaseUntil } },
    { new: true },
  ).lean();
  return publicRow(claimed);
}

export async function releaseWatch(watchId, patch = {}) {
  await dbConnect();
  const saved = await JarvisWatch.findOneAndUpdate(
    { watchId },
    { $set: { ...patch, leaseOwner: null, leaseUntil: null } },
    { new: true },
  ).lean();
  return publicRow(saved);
}

export async function insertNotification(record) {
  await dbConnect();
  try {
    const created = await JarvisAlertNotification.create(record);
    return { inserted: true, record: publicRow(created) };
  } catch (err) {
    if (err?.code === 11000) {
      const existing = await JarvisAlertNotification.findOne({ dedupKey: record.dedupKey }).lean();
      return { inserted: false, record: publicRow(existing) };
    }
    throw err;
  }
}

export async function listNotifications(userId, { watchId } = {}) {
  await dbConnect();
  const filter = { userId: String(userId || "") };
  if (watchId) filter.watchId = String(watchId);
  const rows = await JarvisAlertNotification.find(filter).sort({ createdAt: -1 }).lean();
  return rows.map(publicRow);
}

export async function clearWatchState() {
  await dbConnect();
  await JarvisWatch.deleteMany({});
  await JarvisAlertNotification.deleteMany({});
}
