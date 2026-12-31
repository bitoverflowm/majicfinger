import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisRunSchema = new Schema(
  {
    run_id: { type: String, required: true, unique: true, index: true },
    session_id: { type: String, required: true, index: true },
    user_id: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: [
        "queued",
        "running",
        "completed",
        "failed",
        "canceled",
        "budget_exhausted",
        "needs_confirmation",
        "needs_clarification",
      ],
      default: "queued",
      index: true,
    },
    goal: { type: String, default: "", maxlength: 4000 },
    generation: { type: Number, default: 1 },
    cancel_requested: { type: Boolean, default: false },
    tool_call_count: { type: Number, default: 0 },
    conversation_id: { type: String, default: "" },
    result_text: { type: String, default: "" },
    receipts: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true },
);

JarvisRunSchema.index({ user_id: 1, createdAt: -1 });

export default mongoose.models.JarvisRun || mongoose.model("JarvisRun", JarvisRunSchema);
