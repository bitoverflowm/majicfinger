import mongoose from "mongoose";

const { Schema } = mongoose;

/** Export metadata only. CSV/JSON bodies live in chunked blob storage, not this document. */
const JarvisExportArtifactSchema = new Schema(
  {
    exportId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    datasetId: { type: String, required: true, index: true },
    revision: { type: Number, default: 1 },
    format: { type: String, required: true },
    rowCount: { type: Number, default: 0 },
    hash: { type: String, default: "" },
    complete: { type: Boolean, default: false },
    incomplete: { type: Boolean, default: false },
    sheetPreviewCap: { type: Number, default: 5000 },
    exceededSheetPreviewCap: { type: Boolean, default: false },
    contentType: { type: String, default: "text/csv;charset=utf-8" },
    storage: { type: Schema.Types.Mixed, default: { backend: "", key: "" } },
    charged: { type: Boolean, default: false },
  },
  { timestamps: true, minimize: false },
);

export default mongoose.models.JarvisExportArtifact ||
  mongoose.model("JarvisExportArtifact", JarvisExportArtifactSchema);
