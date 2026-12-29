import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisSessionSchema = new Schema(
  {
    session_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    client_id: { type: String, default: "" },
    conversation_id: { type: String, default: "" },
    locale: { type: String, default: "en-US" },
    timezone: { type: String, default: "UTC" },
    last_seen_at: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

JarvisSessionSchema.index({ user_id: 1, updatedAt: -1 });

export default mongoose.models.JarvisSession || mongoose.model("JarvisSession", JarvisSessionSchema);
