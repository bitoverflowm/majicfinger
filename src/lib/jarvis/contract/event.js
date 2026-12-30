import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";
import { JARVIS_EVENT_TYPES } from "./statuses.js";

export const jarvisEventSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    eventId: z.string().min(8).max(120),
    type: z.enum(JARVIS_EVENT_TYPES),
    occurredAt: z.string().min(10).max(40),
    actorUserId: z.string().min(1).max(80),
    runId: z.string().min(1).max(120).optional(),
    commandId: z.string().min(1).max(120).optional(),
    clientId: z.string().min(1).max(120).optional(),
    cursor: z.string().min(1).max(200).optional(),
    payload: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export function parseJarvisEvent(input) {
  return jarvisEventSchema.parse(input);
}
