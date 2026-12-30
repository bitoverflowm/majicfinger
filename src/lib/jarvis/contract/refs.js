import { z } from "zod";

const id = (label) =>
  z
    .string()
    .min(1)
    .max(200)
    .regex(/^[A-Za-z0-9_.:@/-]+$/, `${label} contains unsupported characters`);

export const actorRefSchema = z
  .object({
    kind: z.literal("actor"),
    userId: id("userId"),
  })
  .strict();

export const workspaceRefSchema = z
  .object({
    kind: z.literal("workspace"),
    projectId: id("projectId"),
    revision: z.number().int().nonnegative().optional(),
  })
  .strict();

export const tabRefSchema = z
  .object({
    kind: z.literal("tab"),
    projectId: id("projectId"),
    tabId: id("tabId"),
    revision: z.number().int().nonnegative().optional(),
  })
  .strict();

export const blockRefSchema = z
  .object({
    kind: z.literal("block"),
    projectId: id("projectId"),
    tabId: id("tabId").optional(),
    blockId: id("blockId"),
    blockType: z.enum(["sheet", "chart", "text", "terminal", "insight"]).optional(),
    revision: z.number().int().nonnegative().optional(),
  })
  .strict();

export const datasetRefSchema = z
  .object({
    kind: z.literal("dataset"),
    datasetId: id("datasetId"),
    revision: z.number().int().nonnegative().optional(),
    catalogId: z.string().min(1).max(120).optional(),
  })
  .strict();

export const marketRefSchema = z
  .object({
    kind: z.literal("market"),
    venue: z.enum(["polymarket", "kalshi"]),
    venueVersion: z.string().min(1).max(40).optional(),
    marketId: id("marketId"),
    outcomeId: z.string().min(1).max(200).optional(),
    eventId: z.string().min(1).max(200).optional(),
    seriesId: z.string().min(1).max(200).optional(),
  })
  .strict();

export const walletRefSchema = z
  .object({
    kind: z.literal("wallet"),
    venue: z.enum(["polymarket", "kalshi"]),
    walletId: id("walletId"),
  })
  .strict();

export const terminalRefSchema = z
  .object({
    kind: z.literal("terminal"),
    surface: z.enum([
      "war-room",
      "markets",
      "holders",
      "kalshi-vs-polymarket",
      "social-signals",
      "historical",
      "present",
      "integrations",
    ]),
    projectId: id("projectId").optional(),
  })
  .strict();

export const jarvisRefSchema = z.discriminatedUnion("kind", [
  actorRefSchema,
  workspaceRefSchema,
  tabRefSchema,
  blockRefSchema,
  datasetRefSchema,
  marketRefSchema,
  walletRefSchema,
  terminalRefSchema,
]);
