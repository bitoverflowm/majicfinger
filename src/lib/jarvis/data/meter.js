import { chargeCredits, quoteCredits } from "@/lib/mcp/credits";

async function loadCoreMetering() {
  try {
    return await import("@/lib/jarvis/core/metering.js");
  } catch {
    return null;
  }
}

export async function quoteDataCredits(actionClass, { rows = 0 } = {}) {
  const core = await loadCoreMetering();
  if (typeof core?.quoteCredits === "function") return core.quoteCredits(actionClass, { rows });
  if (typeof core?.quote === "function") return core.quote(actionClass, { rows });
  return quoteCredits(actionClass, { rows });
}

async function chargeThroughSharedInterface(userId, amount, meta) {
  const core = await loadCoreMetering();
  if (typeof core?.reserveCredits === "function") {
    return core.reserveCredits(userId, amount, meta);
  }
  if (typeof core?.chargeCredits === "function") {
    return core.chargeCredits(userId, amount, meta);
  }
  return chargeCredits(userId, amount, meta);
}

/**
 * Charge the original historical pull once through the shared credit interface.
 * Continuations stay uncharged only when that original receipt is already recorded.
 */
export async function meterHistoricalPull({
  actor,
  continuation = false,
  originalCharged = false,
  rows = 0,
  operationId = "",
  tool = "data.materialize",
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

  const charged = await chargeThroughSharedInterface(actor.userId, estimatedCredits, {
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
