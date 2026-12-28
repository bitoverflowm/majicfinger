import { z } from "zod";

export const historicalInputSchema = {
  query: z.string().min(2).max(500).optional().describe("Market name, event name, or Polymarket/Kalshi URL."),
  venue: z.enum(["both", "polymarket", "kalshi"]).optional().describe("Default: both venues."),
  condition_id: z.string().min(8).max(120).optional().describe("Exact Polymarket condition_id."),
  ticker: z.string().min(2).max(120).optional().describe("Exact Kalshi market or event ticker."),
  data_type: z.enum(["trades", "prices", "both"]).optional().describe("Default: trades."),
  start_utc: z.string().max(40).optional().describe("Inclusive start, ISO date/time or Unix timestamp."),
  end_utc: z.string().max(40).optional().describe("Inclusive end. A date without time includes that whole UTC day."),
  limit: z.number().int().min(1).max(5000).optional().describe("Rows per market and data type in this call. Default 2000; at most 10000 rows total per call."),
  markets_per_venue: z.number().int().min(1).max(5).optional().describe("Number of markets to pull from the matched event on each venue. Default 1."),
  save_to_project: z.boolean().optional().describe("Save sheets and charts to Lychee. Default true. Set false to return all rows in the response."),
  include_rows: z.boolean().optional().describe("Also return every row in the response when saving to a project."),
  project_id: z.string().min(8).max(40).optional(),
  project_name: z.string().max(120).optional(),
  cursor: z.string().max(100).optional().describe("next_cursor from a previous call. Pass only this to continue the same pull."),
};
