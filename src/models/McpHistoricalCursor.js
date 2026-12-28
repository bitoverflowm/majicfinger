import mongoose from "mongoose";

const { Schema } = mongoose;

const McpHistoricalCursorSchema = new Schema(
  {
    token: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    state: { type: Schema.Types.Mixed, required: true },
    expires_at: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, minimize: false },
);

export default mongoose.models.McpHistoricalCursor ||
  mongoose.model("McpHistoricalCursor", McpHistoricalCursorSchema);
