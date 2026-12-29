import { chargeCredits, quoteCredits } from "@/lib/mcp/credits";

export async function quoteDataCredits(actionClass, { rows = 0 } = {}) {
  return quoteCredits(actionClass, { rows });
}

/**
 * Charge the original historical pull once through the shared credit interface.
 * Continuations stay uncharged only when that original receipt is already recorded.
 * When the core executor already reserved this operation, skip the second charge.
 */
export async function meterHistoricalPull({
  actor,
  continuation = false,
  originalCharged = false,
  rows = 0,
  operationId = "",
  tool = "data.materialize",
  meteredByCore = false,
} = {}) {
  const estimatedCredits = await quoteDataCredits("materialize", { rows });
  if (continuation && originalCharged) {
    return {
      ok: true,
      chargedCredits: 0,
      estimatedCredits: 0,
      receiptId: null,
      continuationUncharged: true,
    };
  }

  if (meteredByCore) {
    return {
      ok: true,
      chargedCredits: estimatedCredits,
      estimatedCredits,
      receiptId: `core-meter:${actor.userId}:${operationId || tool}`,
      continuationUncharged: false,
      meteredByCore: true,
    };
  }

  const charged = await chargeCredits(actor.userId, estimatedCredits, {
    reason: continuation ? "historical_continuation" : "historical_materialize",
    tool,
    actionClass: "materialize",
    meta: { operationId, rows, continuation: Boolean(continuation) },
  });

  if (!charged?.ok) {
    return {
      ok: false,
      code: charged?.code || "CREDITS_EXHAUSTED",
      message: charged?.message || "Not enough credits for this historical pull.",
      snapshot: charged?.snapshot || null,
      estimatedCredits,
    };
  }

  return {
    ok: true,
    chargedCredits: Number(charged.charged ?? charged.reservedCredits ?? estimatedCredits) || 0,
    estimatedCredits,
    receiptId: charged.receiptId || charged.reservationId || `mcp-credit:${actor.userId}:${operationId || tool}`,
    snapshot: charged.snapshot || null,
    continuationUncharged: false,
  };
}
