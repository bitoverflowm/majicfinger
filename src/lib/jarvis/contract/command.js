import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { actorContextSchema } from "./actor.js";
import { jarvisRefSchema } from "./refs.js";
import { JARVIS_SIDE_EFFECTS } from "./statuses.js";

export const CAPABILITY_ID_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

export const jarvisCommandSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    commandId: z.string().min(8).max(120),
    idempotencyKey: z.string().min(8).max(160),
    capabilityId: z.string().regex(CAPABILITY_ID_PATTERN),
    actor: actorContextSchema,
    target: jarvisRefSchema.optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    args: z.record(z.string(), z.unknown()).default({}),
    confirmationToken: z.string().min(8).max(160).optional(),
    sideEffect: z.enum(JARVIS_SIDE_EFFECTS).optional(),
  })
  .strict();

export function parseJarvisCommand(input) {
  return jarvisCommandSchema.parse(input);
}
