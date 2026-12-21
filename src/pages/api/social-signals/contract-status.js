import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { loadContractStatus } from "@/lib/socialSignals/seriesWindows";

function queryParam(req, name) {
  const raw = req.query[name];
  return String(Array.isArray(raw) ? raw[0] : raw || "").trim();
}

/**
 * GET /api/social-signals/contract-status
 * Fresh venue trading status for the selected child. No winner is inferred from price.
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Use GET" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "social-contract-status",
      max: 60,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  try {
    const payload = await loadContractStatus({
      venue: queryParam(req, "venue"),
      ticker: queryParam(req, "ticker"),
      conditionId: queryParam(req, "conditionId"),
    });
    return res.status(200).json(payload);
  } catch (error) {
    const status = Number(error?.status);
    return res.status(status >= 400 && status < 600 ? status : 502).json({
      error: error instanceof Error ? error.message : "Contract status unavailable",
    });
  }
}
