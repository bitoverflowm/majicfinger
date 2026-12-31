import mongoose from "mongoose";

const { Schema } = mongoose;

const JarvisEventSchema = new Schema(
  {
    event_id: { type: String, required: true, unique: true, index: true },
    type: { type: String, required: true, index: true },
    occurred_at: { type: Date, required: true },
    actor_user_id: { type: String, required: true, index: true },
    run_id: { type: String, default: "", index: true },
    command_id: { type: String, default: "" },
    client_id: { type: String, default: "" },
    cursor: { type: String, required: true, index: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    schema_version: { type: String, default: "1.0.0" },
  },
  { timestamps: true },
);

JarvisEventSchema.index({ run_id: 1, occurred_at: 1 });
JarvisEventSchema.index({ actor_user_id: 1, occurred_at: -1 });

export default mongoose.models.JarvisEvent || mongoose.model("JarvisEvent", JarvisEventSchema);
