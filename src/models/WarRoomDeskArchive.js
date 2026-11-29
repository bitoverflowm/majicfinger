import mongoose from "mongoose";

/**
 * Durable War Room desk archive.
 *
 * - `key: "desk:latest"` — current full tradable desk served to landing / War Room
 * - `key: "desk:YYYY-MM-DD"` — daily snapshot for history
 *
 * Cron refreshes latest (and today’s daily) so cold visitors read Mongo instead of
 * each triggering a full Kalshi/Gamma pipeline.
 */
const WarRoomDeskArchiveSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    asOf: { type: Date, required: true, index: true },
    revision: { type: Number, default: 1 },
    marketCount: { type: Number, default: 0 },
    featuredMarketId: { type: String, default: null },
    /** Mapped War Room markets (full tradable set — do not truncate for speed). */
    markets: { type: [mongoose.Schema.Types.Mixed], default: [] },
    signals: { type: [mongoose.Schema.Types.Mixed], default: [] },
    links: { type: [mongoose.Schema.Types.Mixed], default: [] },
    activity: { type: [mongoose.Schema.Types.Mixed], default: [] },
    freshness: { type: mongoose.Schema.Types.Mixed, default: {} },
    /** Ids seen this refresh — used for delta detection. */
    marketIds: { type: [String], default: [] },
    addedIds: { type: [String], default: [] },
    source: { type: String, default: "cron" },
    mode: { type: String, enum: ["full", "delta", "seed"], default: "full" },
  },
  { timestamps: true, minimize: false },
);

export default mongoose.models.WarRoomDeskArchive ||
  mongoose.model("WarRoomDeskArchive", WarRoomDeskArchiveSchema);
