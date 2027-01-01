import { createCreditService } from "../core/credits.js";
import { loadJarvisCoreStore } from "../core/storeConfig.js";
import { PULSE_CAPS } from "./config.js";

const PULSE_CAPABILITY = Object.freeze({
  id: "pulse.briefing",
  usageCategory: "sample",
});

export async function reservePulseAllowance({ actor, operationId, idempotencyKey, deps = {} }) {
  if (deps.skipCredits) {
    return { ok: true, skipped: true, credits: 0 };
  }
  const store = deps.creditStore || (await loadJarvisCoreStore());
  const credits = deps.credits || createCreditService({ store });
  const reserved = await credits.reserve({
    actor,
    operationId,
    idempotencyKey,
    capability: PULSE_CAPABILITY,
    estimatedCredits: PULSE_CAPS.automaticCreditAllowance,
  });
  if (!reserved.ok) {
    return {
      ok: false,
      code: reserved.code || "CREDITS_EXHAUSTED",
      message: reserved.message || "Not enough credits for an automatic briefing.",
      reservation: reserved.reservation || null,
      credits,
    };
  }
  return { ok: true, replay: Boolean(reserved.replay), reservation: reserved.reservation, credits };
}

export async function settlePulseAllowance({ actor, operationId, actualCredits, credits }) {
  if (!credits) return null;
  return credits.settle({ actor, operationId, actualCredits });
}

export async function releasePulseAllowance({ actor, operationId, credits, reason }) {
  if (!credits) return null;
  return credits.release({ actor, operationId, reason: reason || "pulse_release" });
}
