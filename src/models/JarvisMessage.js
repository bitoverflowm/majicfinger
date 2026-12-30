import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisMessageSchema = new Schema(
  {
    message_id: { type: String, required: true, unique: true, index: true },
    conversation_id: { type: String, required: true, index: true },
    user_id: { type: String, required: true, index: true },
    role: { type: String, enum: ["user", "assistant", "system"], required: true },
    text: { type: String, default: "", maxlength: 8000 },
    refs: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);

JarvisMessageSchema.index({ conversation_id: 1, createdAt: 1 });

export default mongoose.models.JarvisMessage || mongoose.model("JarvisMessage", JarvisMessageSchema);
