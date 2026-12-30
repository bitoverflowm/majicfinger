import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisConfirmationSchema = new Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    binding: { type: String, required: true },
    capability_id: { type: String, required: true },
    args: { type: Schema.Types.Mixed, default: {} },
    estimated_credits: { type: Number, default: 0 },
    run_id: { type: String, default: "", index: true },
    command_id: { type: String, default: "" },
    target: { type: Schema.Types.Mixed, default: null },
    expected_revision: { type: Number, default: null },
    status: {
      type: String,
      enum: ["pending", "approved", "denied", "consumed", "expired"],
      default: "pending",
    },
    expires_at: { type: Date, required: true, index: true },
    resolved_at: { type: Date, default: null },
    consumed_at: { type: Date, default: null },
  },
  { timestamps: true },
);

export default mongoose.models.JarvisConfirmation ||
  mongoose.model("JarvisConfirmation", JarvisConfirmationSchema);
