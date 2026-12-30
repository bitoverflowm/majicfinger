import { randomBytes } from "node:crypto";
import dbConnect from "@/lib/dbConnect";
import JarvisLiveSubscription from "@/models/JarvisLiveSubscription";

function publicRow(doc) {
  if (!doc) return null;
  const record = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete record._id;
  delete record.__v;
  return record;
}

export function newSubscriptionId() {
  return `sub_${randomBytes(8).toString("hex")}`;
}

export async function putLiveSubscription(record) {
  await dbConnect();
  const saved = await JarvisLiveSubscription.findOneAndUpdate(
    { subscriptionId: record.subscriptionId, userId: String(record.userId) },
    { $set: { ...record, userId: String(record.userId) } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  return publicRow(saved);
}

export async function getLiveSubscription(subscriptionId) {
  await dbConnect();
  return publicRow(await JarvisLiveSubscription.findOne({ subscriptionId: String(subscriptionId || "") }).lean());
}

export async function getLiveSubscriptionByDataset(datasetId) {
  await dbConnect();
  return publicRow(await JarvisLiveSubscription.findOne({ datasetId: String(datasetId || "") }).lean());
}

export async function requireOwnedSubscription(actor, { subscriptionId, datasetId } = {}) {
  const record = subscriptionId
    ? await getLiveSubscription(subscriptionId)
    : await getLiveSubscriptionByDataset(datasetId);
  if (!record) return { ok: false, reason: "missing" };
  if (String(record.userId) !== String(actor?.userId || "")) return { ok: false, reason: "denied" };
  return { ok: true, record };
}

export async function listLiveSubscriptionsForIdentity(sourceIdentity) {
  await dbConnect();
  const rows = await JarvisLiveSubscription.find({
    sourceIdentity: String(sourceIdentity || ""),
    stopped: false,
  }).lean();
  return rows.map(publicRow);
}

export async function clearLiveSubscriptions() {
  await dbConnect();
  await JarvisLiveSubscription.deleteMany({});
}
