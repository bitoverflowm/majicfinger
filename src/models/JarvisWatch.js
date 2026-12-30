import mongoose from "mongoose";

const { Schema } = mongoose;

/** Durable watch. Evaluation continues after the browser or panel closes. */
const JarvisWatchSchema = new Schema(
  {
    watchId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    kind: { type: String, default: "watch" },
    datasetId: { type: String, default: "", index: true },
    sourceIdentity: { type: String, default: "", index: true },
    feed: { type: String, default: "" },
    venue: { type: String, default: "" },
    marketId: { type: String, default: "" },
    conditionId: { type: String, default: "" },
    ticker: { type: String, default: "" },
    predicate: { type: String, default: "trade_notional_gte" },
    threshold: { type: Number, default: null },
    status: {
      type: String,
      enum: ["active", "paused", "canceled"],
      default: "active",
      index: true,
    },
    seenTradeIds: { type: [String], default: [] },
    lastEvaluatedRevision: { type: Number, default: 0 },
    lastEvaluatedAt: { type: Date, default: null },
    nextEvaluateAt: { type: Date, default: null, index: true },
    leaseOwner: { type: String, default: null },
    leaseUntil: { type: Date, default: null },
    jobId: { type: String, default: "" },
  },
  { timestamps: true, minimize: false },
);

JarvisWatchSchema.index({ userId: 1, status: 1 });
JarvisWatchSchema.index({ status: 1, nextEvaluateAt: 1, leaseUntil: 1 });

export default mongoose.models.JarvisWatch || mongoose.model("JarvisWatch", JarvisWatchSchema);
