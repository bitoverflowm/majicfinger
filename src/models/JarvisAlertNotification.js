import mongoose from "mongoose";

const { Schema } = mongoose;

/** Durable Lychee inbox row for a watch trigger. Deduped by source trade and threshold. */
const JarvisAlertNotificationSchema = new Schema(
  {
    notificationId: { type: String, required: true, unique: true, index: true },
    dedupKey: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    watchId: { type: String, required: true, index: true },
    datasetId: { type: String, default: "" },
    sourceIdentity: { type: String, default: "" },
    marketId: { type: String, default: "" },
    tradeId: { type: String, default: "" },
    predicate: { type: String, default: "" },
    threshold: { type: Number, default: null },
    notionalUsd: { type: Number, default: null },
    payload: { type: Schema.Types.Mixed, default: {} },
    read: { type: Boolean, default: false },
  },
  { timestamps: true, minimize: false },
);

JarvisAlertNotificationSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.JarvisAlertNotification ||
  mongoose.model("JarvisAlertNotification", JarvisAlertNotificationSchema);
