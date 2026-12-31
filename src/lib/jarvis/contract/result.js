import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { JARVIS_RESULT_STATUSES } from "./statuses.js";
import { jarvisRefSchema } from "./refs.js";

export const sourceDescriptorSchema = z
  .object({
    sourceId: z.string().min(1).max(120),
    venue: z.string().min(1).max(40).optional(),
    label: z.string().min(1).max(200).optional(),
    fetchedAt: z.string().min(1).max(40).optional(),
    coverage: z.string().min(1).max(400).optional(),
    freshness: z.string().min(1).max(80).optional(),
  })
  .strict();

export const capabilityResultSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    status: z.enum(JARVIS_RESULT_STATUSES),
    capabilityId: z.string().min(3).max(120),
    operationId: z.string().min(1).max(120),
    explanation: z.string().min(1).max(2000),
    refs: z.array(jarvisRefSchema).max(50).default([]),
    revision: z.number().int().nonnegative().optional(),
    sources: z.array(sourceDescriptorSchema).max(40).default([]),
    counts: z
      .object({
        rows: z.number().int().nonnegative().optional(),
        matched: z.number().int().nonnegative().optional(),
        returned: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    cost: z
      .object({
        estimatedCredits: z.number().nonnegative().optional(),
        chargedCredits: z.number().nonnegative().optional(),
        receiptId: z.string().min(1).max(120).optional(),
      })
      .strict()
      .optional(),
    data: z.unknown().optional(),
    followUp: z.string().max(500).optional(),
    errorCode: z.string().max(80).optional(),
  })
  .strict();
