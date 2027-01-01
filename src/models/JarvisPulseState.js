import mongoose from "mongoose";

const { Schema } = mongoose;

const PulsePreferenceSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    preferences: { type: Schema.Types.Mixed, default: () => ({}) },
    version: { type: Number, default: 1 },
  },
  { timestamps: true },
);

const PulseBriefingSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    generation: { type: Number, required: true },
    projectId: { type: String, required: true },
    idempotencyKey: { type: String, required: true, unique: true },
    status: { type: String, default: "pending" },
    window: { type: Schema.Types.Mixed, default: () => ({}) },
    coverage: { type: Schema.Types.Mixed, default: () => ({}) },
    findings: { type: Schema.Types.Mixed, default: () => [] },
    preferenceVersion: { type: Number, default: 1 },
    greeting: { type: String, default: "" },
    tabId: { type: String, default: "" },
    claimedAt: { type: Date, default: null },
    heartbeatAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    lastError: { type: String, default: "" },
  },
  { timestamps: true },
);

PulseBriefingSchema.index({ userId: 1, generation: -1 });

const PulseVisitSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    lastInteractiveAt: { type: Date, default: null },
    lastBriefingViewedAt: { type: Date, default: null },
    lastCompletedBriefingId: { type: String, default: "" },
    pulseProjectId: { type: String, default: "" },
    coverageWatermarks: { type: Schema.Types.Mixed, default: () => ({}) },
    currentGeneration: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const JarvisPulsePreference =
  mongoose.models.JarvisPulsePreference || mongoose.model("JarvisPulsePreference", PulsePreferenceSchema);
export const JarvisPulseBriefing =
  mongoose.models.JarvisPulseBriefing || mongoose.model("JarvisPulseBriefing", PulseBriefingSchema);
export const JarvisPulseVisit =
  mongoose.models.JarvisPulseVisit || mongoose.model("JarvisPulseVisit", PulseVisitSchema);
