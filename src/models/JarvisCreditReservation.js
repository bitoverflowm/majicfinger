import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * Reservation rows for the shared MCP credit account. Unique per actor +
 * logical operation so retries cannot reserve twice.
 */
const JarvisCreditReservationSchema = new Schema(
  {
    reservation_id: { type: String, required: true, unique: true, index: true },
    key: { type: String, required: true, unique: true, index: true },
    actor_user_id: { type: String, required: true, index: true },
    operation_id: { type: String, required: true },
    idempotency_key: { type: String, required: true },
    capability_id: { type: String, required: true },
    usage_category: { type: String, required: true },
    estimated_credits: { type: Number, required: true },
    reserved_credits: { type: Number, required: true },
    actual_credits: { type: Number, default: null },
    status: {
      type: String,
      enum: ["quoted", "reserved", "settled", "released", "refunded", "unknown", "failed"],
      default: "reserved",
      index: true,
    },
    price_schedule_version: { type: String, required: true },
    settled_at: { type: Date, default: null },
    release_reason: { type: String, default: "" },
  },
  { timestamps: true },
);

JarvisCreditReservationSchema.index({ actor_user_id: 1, operation_id: 1 }, { unique: true });
JarvisCreditReservationSchema.index({ status: 1, createdAt: 1 });

export default mongoose.models.JarvisCreditReservation ||
  mongoose.model("JarvisCreditReservation", JarvisCreditReservationSchema);
