import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisJobSchema = new Schema(
  {
    job_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    run_id: { type: String, default: "", index: true },
    type: { type: String, required: true, maxlength: 80 },
    status: {
      type: String,
      enum: ["queued", "leased", "completed", "failed", "canceled", "dead"],
      default: "queued",
      index: true,
    },
    attempts: { type: Number, default: 0 },
    max_attempts: { type: Number, default: 5 },
    lease_owner: { type: String, default: null },
    lease_until: { type: Date, default: null, index: true },
    checkpoint: { type: Schema.Types.Mixed, default: null },
    error: { type: String, default: "" },
  },
  { timestamps: true },
);

JarvisJobSchema.index({ status: 1, lease_until: 1, createdAt: 1 });

export default mongoose.models.JarvisJob || mongoose.model("JarvisJob", JarvisJobSchema);
