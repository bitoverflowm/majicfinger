import mongoose from "mongoose";

const { Schema } = mongoose;

/** Dataset metadata only. Full row payloads live in chunked blob storage, not this document. */
const JarvisDatasetRefSchema = new Schema(
  {
    datasetId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    catalogId: { type: String, default: "" },
    revision: { type: Number, default: 1 },
    schema: { type: Schema.Types.Mixed, default: [] },
    rowCount: { type: Number, default: 0 },
    hash: { type: String, default: "" },
    query: { type: String, default: "" },
    range: { type: Schema.Types.Mixed, default: null },
    complete: { type: Boolean, default: false },
    incomplete: { type: Boolean, default: false },
    warnings: { type: [String], default: [] },
    sources: { type: Schema.Types.Mixed, default: [] },
    markets: { type: Schema.Types.Mixed, default: [] },
    nextCursor: { type: String, default: null },
    lastCursor: { type: String, default: null },
    consumedCursors: { type: [String], default: [] },
    cursorReplays: { type: Schema.Types.Mixed, default: {} },
    charge: { type: Schema.Types.Mixed, default: null },
    storage: { type: Schema.Types.Mixed, default: { backend: "", chunks: [] } },
    live: { type: Boolean, default: false },
    liveStopped: { type: Boolean, default: false },
    liveSource: { type: Schema.Types.Mixed, default: null },
    sourceIdentity: { type: String, default: "", index: true },
    provenance: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, minimize: false },
);

export default mongoose.models.JarvisDatasetRef || mongoose.model("JarvisDatasetRef", JarvisDatasetRefSchema);
