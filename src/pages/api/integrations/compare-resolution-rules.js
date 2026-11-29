import { z } from "zod";

import { llmAvailable, llmJson } from "@/lib/mcp/research/llm";
import { compareResolutionRulesHeuristic } from "@/lib/predictionMarkets/compareResolutionRules";

const CompareSchema = z.object({
  similarities: z.array(z.string()).max(8),
  differences: z.array(z.string()).max(8),
  note: z.string().max(400).optional(),
});

function clean(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

/**
 * POST { kalshi: { title, rules, ticker? }, polymarket: { title, rules, … } }
 * Returns GPT similarities/differences when Jarvis LLM is configured; else heuristic.
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const kalshi = req.body?.kalshi || {};
  const polymarket = req.body?.polymarket || {};
  const left = {
    title: clean(kalshi.title),
    rules: clean(kalshi.rules).slice(0, 6000),
    ticker: clean(kalshi.ticker),
  };
  const right = {
    title: clean(polymarket.title),
    rules: clean(polymarket.rules).slice(0, 6000),
    conditionId: clean(polymarket.conditionId),
    slug: clean(polymarket.slug),
  };

  if (!left.rules && !right.rules) {
    return res.status(200).json(compareResolutionRulesHeuristic(left, right));
  }

  if (!llmAvailable()) {
    return res.status(200).json(compareResolutionRulesHeuristic(left, right));
  }

  try {
    const result = await llmJson({
      system: `You compare prediction-market resolution / settlement rules across Kalshi and Polymarket.
Return JSON: { "similarities": string[], "differences": string[], "note"?: string }.
- similarities: up to 5 short bullets on what both markets settle the same way on.
- differences: up to 5 short bullets on contractual or source differences that could make outcomes diverge.
- note: optional one-line caution.
Be concrete. Do not invent rules that are not in the provided text. If text is thin, say so.`,
      input: {
        kalshi: left,
        polymarket: right,
      },
      schema: CompareSchema,
      temperature: 0.1,
    });
    return res.status(200).json({
      similarities: result.similarities || [],
      differences: result.differences || [],
      note:
        result.note ||
        "Our engine can make mistakes — please check resolution rules on both venues before relying on a match.",
      source: "gpt",
    });
  } catch (err) {
    const fallback = compareResolutionRulesHeuristic(left, right);
    return res.status(200).json({
      ...fallback,
      note: `${fallback.note || ""} Language compare unavailable (${err instanceof Error ? err.message : "error"}).`.trim(),
    });
  }
}
