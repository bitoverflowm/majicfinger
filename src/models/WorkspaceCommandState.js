import mongoose from "mongoose";

const { Schema } = mongoose;

/** Durable undo snapshots and idempotent Jarvis workspace command results. */
const WorkspaceCommandStateSchema = new mongoose.Schema(
  {
    project_id: { type: String, required: true, unique: true },
    user_id: { type: String, required: true, index: true },
    undo: { type: Schema.Types.Mixed, default: () => [] },
    redo: { type: Schema.Types.Mixed, default: () => [] },
  },
  { timestamps: true },
);

export const WorkspaceCommandState =
  mongoose.models.WorkspaceCommandState ||
  mongoose.model("WorkspaceCommandState", WorkspaceCommandStateSchema);

const WorkspaceIdempotencySchema = new mongoose.Schema(
  {
    user_id: { type: String, required: true },
    key: { type: String, required: true },
    result: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

WorkspaceIdempotencySchema.index({ user_id: 1, key: 1 }, { unique: true });

export const WorkspaceIdempotency =
  mongoose.models.WorkspaceIdempotency ||
  mongoose.model("WorkspaceIdempotency", WorkspaceIdempotencySchema);

const WorkspaceExportRecordSchema = new mongoose.Schema(
  {
    export_id: { type: String, required: true, unique: true },
    user_id: { type: String, required: true, index: true },
    project_id: { type: String, required: true, index: true },
    block_id: { type: String, default: "" },
    payload: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

export const WorkspaceExportRecord =
  mongoose.models.WorkspaceExportRecord ||
  mongoose.model("WorkspaceExportRecord", WorkspaceExportRecordSchema);
