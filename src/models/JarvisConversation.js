import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisConversationSchema = new Schema(
  {
    conversation_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    session_id: { type: String, required: true, index: true },
    title: { type: String, default: "New conversation", maxlength: 200 },
    working_context: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

JarvisConversationSchema.index({ user_id: 1, updatedAt: -1 });

export default mongoose.models.JarvisConversation ||
  mongoose.model("JarvisConversation", JarvisConversationSchema);
