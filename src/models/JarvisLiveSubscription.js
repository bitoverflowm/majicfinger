import mongoose from "mongoose";

const { Schema } = mongoose;

/** Durable live subscription. Exact source/market identity lives here so refresh and reload keep the same tape. */
const JarvisLiveSubscriptionSchema = new Schema(
  {
    subscriptionId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    datasetId: { type: String, required: true, index: true },
    sourceIdentity: { type: String, required: true, index: true },
    feed: { type: String, required: true },
    venue: { type: String, default: "" },
    conditionId: { type: String, default: "" },
    ticker: { type: String, default: "" },
    marketId: { type: String, default: "" },
    query: { type: Schema.Types.Mixed, default: {} },
    stopped: { type: Boolean, default: false },
    consumers: { type: Schema.Types.Mixed, default: [] },
    lastAsOf: { type: String, default: "" },
    charge: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, minimize: false },
);

JarvisLiveSubscriptionSchema.index({ userId: 1, datasetId: 1 });
JarvisLiveSubscriptionSchema.index({ sourceIdentity: 1, stopped: 1 });

export default mongoose.models.JarvisLiveSubscription ||
  mongoose.model("JarvisLiveSubscription", JarvisLiveSubscriptionSchema);
