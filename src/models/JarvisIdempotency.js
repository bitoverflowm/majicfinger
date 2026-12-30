import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisIdempotencySchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    receipt: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export default mongoose.models.JarvisIdempotency ||
  mongoose.model("JarvisIdempotency", JarvisIdempotencySchema);
