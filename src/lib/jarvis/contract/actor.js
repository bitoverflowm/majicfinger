import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";

/**
 * Authenticated actor context. userId comes from the existing signed-in
 * session or MCP actor resolver. Client, model, or tool-supplied identity
 * fields are never trusted.
 */
export const actorContextSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    userId: z.string().min(1).max(80),
    authKind: z.enum(["session", "pat", "oauth", "preview_fixture"]),
    sessionId: z.string().min(1).max(120).optional(),
    runId: z.string().min(1).max(120).optional(),
    clientId: z.string().min(1).max(120).optional(),
    isOwner: z.boolean(),
    hasMembership: z.boolean(),
    membershipTier: z.string().min(1).max(40).optional(),
    scopes: z.array(z.string().min(1).max(80)).max(40),
    locale: z.string().min(2).max(20),
    timezone: z.string().min(1).max(80),
    authorizedProjectIds: z.array(z.string().min(1).max(80)).max(200),
  })
  .strict();

export function assertServerActor(actor) {
  const parsed = actorContextSchema.parse(actor);
  if (!parsed.userId) {
    throw new Error("Actor userId must be resolved server-side");
  }
  return parsed;
}
