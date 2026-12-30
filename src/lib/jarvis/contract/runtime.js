import { z } from "zod";
import { JARVIS_CONTRACT_VERSION } from "./version.js";

/**
 * Additive runtime schemas for sessions, runs, jobs, and events.
 * Architecture checkpoint 1.0.0 field names stay frozen; this file only adds
 * types later workstreams persist.
 */

export const JARVIS_RUN_STATUSES = Object.freeze([
  "queued",
  "running",
  "completed",
  "failed",
  "canceled",
  "budget_exhausted",
  "needs_confirmation",
  "needs_clarification",
]);

export const JARVIS_JOB_STATUSES = Object.freeze([
  "queued",
  "leased",
  "completed",
  "failed",
  "canceled",
  "dead",
]);

export const jarvisSessionSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    sessionId: z.string().min(8).max(120),
    userId: z.string().min(1).max(80),
    clientId: z.string().min(1).max(120).optional(),
    conversationId: z.string().min(8).max(120).optional(),
    locale: z.string().min(2).max(20),
    timezone: z.string().min(1).max(80),
    createdAt: z.string().min(10).max(40),
    lastSeenAt: z.string().min(10).max(40),
  })
  .strict();

export const jarvisRunSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    runId: z.string().min(8).max(120),
    sessionId: z.string().min(8).max(120),
    userId: z.string().min(1).max(80),
    status: z.enum(JARVIS_RUN_STATUSES),
    goal: z.string().min(1).max(4000),
    generation: z.number().int().nonnegative(),
    cancelRequested: z.boolean(),
    toolCallCount: z.number().int().nonnegative(),
    conversationId: z.string().min(8).max(120).optional(),
    resultText: z.string().max(8000).optional(),
    receipts: z.array(z.record(z.string(), z.unknown())).optional(),
    createdAt: z.string().min(10).max(40),
    updatedAt: z.string().min(10).max(40),
  })
  .strict();

export const jarvisJobSchema = z
  .object({
    schemaVersion: z.literal(JARVIS_CONTRACT_VERSION),
    jobId: z.string().min(8).max(120),
    userId: z.string().min(1).max(80),
    runId: z.string().min(8).max(120).optional(),
    type: z.string().min(1).max(80),
    status: z.enum(JARVIS_JOB_STATUSES),
    attempts: z.number().int().nonnegative(),
    maxAttempts: z.number().int().positive(),
    leaseOwner: z.string().min(1).max(120).nullable(),
    leaseUntil: z.string().min(10).max(40).nullable(),
    checkpoint: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string().min(10).max(40),
    updatedAt: z.string().min(10).max(40),
  })
  .strict();
