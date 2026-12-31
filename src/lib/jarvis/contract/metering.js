import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { JARVIS_METER_STATUSES, JARVIS_USAGE_CATEGORIES } from "./statuses.js";

/**
 * Shared metering contract. Settlement reuses Lychee McpCreditAccount /
 * McpCreditLedger. This checkpoint does not change billing behavior.
 */
export const meteringReservationSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    reservationId: z.string().min(8).max(120),
    actorUserId: z.string().min(1).max(80),
    operationId: z.string().min(8).max(120),
    idempotencyKey: z.string().min(8).max(160),
    capabilityId: z.string().min(3).max(120),
    usageCategory: z.enum(JARVIS_USAGE_CATEGORIES),
    estimatedCredits: z.number().nonnegative(),
    reservedCredits: z.number().nonnegative(),
    actualCredits: z.number().nonnegative().optional(),
    status: z.enum(JARVIS_METER_STATUSES),
    priceScheduleVersion: z.string().min(1).max(40),
    createdAt: z.string().min(10).max(40),
    settledAt: z.string().min(10).max(40).optional(),
  })
  .strict();

export const METERING_POLICY = Object.freeze({
  ledger: "McpCreditLedger",
  account: "McpCreditAccount",
  quoteSource: "src/lib/mcp/credits.js#quoteCredits",
  idempotency: "actorUserId+operationId",
  settleOnce: true,
  unknownActualCost: "stop_at_approved_bound_and_record_unknown",
  zeroPriceDiscovery: true,
  noSeparateJarvisBalance: true,
});
