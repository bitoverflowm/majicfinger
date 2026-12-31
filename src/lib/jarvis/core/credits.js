import { meteringReservationSchema } from "../contract/metering.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { JARVIS_PRICE_SCHEDULE_VERSION, quoteCapabilityCredits } from "./priceSchedule.js";
import { newId, nowIso } from "./ids.js";
import { isJarvisFixtureMode } from "./storeConfig.js";

function reservationKey(userId, operationId) {
  return `${userId}:${operationId}`;
}

function asReservation(row) {
  return meteringReservationSchema.parse({
    schemaVersion: JARVIS_CONTRACT_VERSION,
    reservationId: row.reservationId,
    actorUserId: row.actorUserId,
    operationId: row.operationId,
    idempotencyKey: row.idempotencyKey,
    capabilityId: row.capabilityId,
    usageCategory: row.usageCategory,
    estimatedCredits: row.estimatedCredits,
    reservedCredits: row.reservedCredits,
    actualCredits: row.actualCredits,
    status: row.status,
    priceScheduleVersion: row.priceScheduleVersion,
    createdAt: row.createdAt,
    settledAt: row.settledAt,
  });
}

/**
 * Shared credit service. Reuses McpCreditAccount / McpCreditLedger through the
 * store adapter. MCP chargeCredits stays unchanged. Each actor+operationId
 * reserves and settles once.
 */
export function createCreditService({ store, now = () => Date.now() }) {
  async function ensureAccount(userId, seed = {}) {
    const existing = await store.getAccount(userId);
    if (existing) return existing;
    const account = {
      userId,
      balance: Number(seed.balance) || 0,
      reserved: 0,
      unlimited: !!seed.unlimited,
      lifetimeSpent: 0,
    };
    return store.putAccount(userId, account);
  }

  async function quote({ capability, rows, zeroPrice }) {
    return {
      estimatedCredits: quoteCapabilityCredits(capability, { rows, zeroPrice }),
      priceScheduleVersion: JARVIS_PRICE_SCHEDULE_VERSION,
    };
  }

  async function reserve({
    actor,
    operationId,
    idempotencyKey,
    capability,
    rows = 0,
    estimatedCredits,
  }) {
    const userId = actor.userId;
    const key = reservationKey(userId, operationId);
    const existing = await store.getReservation(key);
    if (existing && existing.status === "released" && existing.releaseReason === "reserve_failed") {
      if (store.deleteReservation) await store.deleteReservation(key);
    } else if (existing) {
      if (existing.status === "released") {
        return {
          ok: false,
          code: "RESERVATION_RELEASED",
          message: "This reservation was already released.",
          reservation: asReservation(existing),
        };
      }
      if (
        (idempotencyKey && existing.idempotencyKey && existing.idempotencyKey !== idempotencyKey) ||
        (capability?.id && existing.capabilityId && existing.capabilityId !== capability.id)
      ) {
        return {
          ok: false,
          code: "IDEMPOTENCY_PAYLOAD_MISMATCH",
          message: "This operation was already used with a different request.",
          reservation: asReservation(existing),
        };
      }
      if (existing.status === "quoted") {
        let funded = await waitForFunded(key);
        if (funded?.status === "quoted") {
          try {
            const recovered = await fundClaimedReservation({
              key,
              reservation: funded,
              actor,
              need: Number(funded.reservedCredits) || 0,
              capability: { id: funded.capabilityId, usageCategory: funded.usageCategory },
            });
            if (recovered.ok) return { ...recovered, replay: true };
          } catch (err) {
            await markReserveFailed(key, funded);
            if (err?.code === "CREDITS_EXHAUSTED") {
              return { ok: false, code: "CREDITS_EXHAUSTED", message: err.message, snapshot: err.snapshot };
            }
            throw err;
          }
          funded = await store.getReservation(key);
        }
        if (!funded || funded.status === "quoted") {
          return { ok: false, code: "RESERVATION_PENDING", message: "This reservation is not funded yet." };
        }
        if (funded.status === "failed" || funded.status === "released") {
          return {
            ok: false,
            code: funded.releaseReason === "reserve_failed" || funded.status === "failed" ? "CREDITS_EXHAUSTED" : "RESERVATION_RELEASED",
            message: "This reservation did not fund.",
            reservation: asReservation(funded),
          };
        }
        return { ok: true, replay: true, reservation: asReservation(funded) };
      }
      if (existing.status === "failed") {
        return {
          ok: false,
          code: "CREDITS_EXHAUSTED",
          message: "This reservation failed and was not funded.",
          reservation: asReservation(existing),
        };
      }
      return { ok: true, replay: true, reservation: asReservation(existing) };
    }

    const quoteAmount =
      estimatedCredits == null
        ? quoteCapabilityCredits(capability, { rows })
        : Math.max(0, Number(estimatedCredits) || 0);
    const need = Math.ceil(quoteAmount);

    await ensureAccount(userId, {
      unlimited: !!actor.isOwner,
      balance: !actor.isOwner && isJarvisFixtureMode() && store.kind === "memory" ? 1000 : 0,
    });

    const reservation = {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      reservationId: newId("rsv"),
      actorUserId: userId,
      operationId,
      idempotencyKey,
      capabilityId: capability.id,
      usageCategory: capability.usageCategory,
      estimatedCredits: need,
      reservedCredits: need,
      status: "quoted",
      priceScheduleVersion: JARVIS_PRICE_SCHEDULE_VERSION,
      createdAt: nowIso(now()),
    };

    const claimed = store.claimReservation
      ? await store.claimReservation(key, reservation)
      : { claimed: true, reservation: await store.putReservation(key, reservation) };
    if (!claimed.claimed) {
      const current = claimed.reservation;
      if (current?.status === "quoted") {
        const funded = await waitForFunded(key);
        if (funded?.status === "reserved" || funded?.status === "settled" || funded?.status === "unknown") {
          return { ok: true, replay: true, reservation: asReservation(funded) };
        }
        return {
          ok: false,
          code: funded?.status === "failed" ? "CREDITS_EXHAUSTED" : "RESERVATION_PENDING",
          message: "This reservation is not funded yet.",
          reservation: funded ? asReservation(funded) : undefined,
        };
      }
      if (current?.status === "failed" || current?.status === "released") {
        return {
          ok: false,
          code: current.status === "failed" ? "CREDITS_EXHAUSTED" : "RESERVATION_RELEASED",
          message: "This reservation did not fund.",
          reservation: asReservation(current),
        };
      }
      return { ok: true, replay: true, reservation: asReservation(current) };
    }

    try {
      const fundedNow = await fundClaimedReservation({ key, reservation, actor, need, capability });
      return fundedNow;
    } catch (err) {
      await markReserveFailed(key, reservation);
      if (err?.code === "CREDITS_EXHAUSTED") {
        return {
          ok: false,
          code: "CREDITS_EXHAUSTED",
          message: err.message,
          snapshot: err.snapshot,
        };
      }
      throw err;
    }
  }

  async function waitForFunded(key, timeoutMs = 2000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const row = await store.getReservation(key);
      if (!row || row.status !== "quoted") return row;
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    return store.getReservation(key);
  }

  async function markReserveFailed(key, reservation) {
    if (store.transitionReservation) {
      await store.transitionReservation(key, ["quoted", "reserved"], {
        status: "failed",
        actualCredits: 0,
        settledAt: nowIso(now()),
        releaseReason: "reserve_failed",
      });
      return;
    }
    await store.putReservation(key, {
      ...reservation,
      status: "failed",
      actualCredits: 0,
      releaseReason: "reserve_failed",
    });
  }

  async function ledgerHasReserve(userId, reservationId) {
    if (!store.listLedger) return false;
    const rows = await store.listLedger(userId);
    return rows.some((row) => row.reservationId === reservationId && row.reason === "jarvis_reserve");
  }

  async function fundClaimedReservation({ key, reservation, actor, need, capability }) {
    const userId = actor.userId;
    const fundKey = `fund:${key}`;
    if (store.claimReceipt) {
      const fundClaim = await store.claimReceipt(fundKey, { pending: true, reservationId: reservation.reservationId });
      if (!fundClaim.claimed) {
        const funded = await waitForFunded(key);
        if (funded?.status === "reserved" || funded?.status === "settled" || funded?.status === "unknown") {
          return { ok: true, replay: true, reservation: asReservation(funded) };
        }
        if (funded?.status === "failed") {
          return { ok: false, code: "CREDITS_EXHAUSTED", message: "This reservation did not fund.", reservation: asReservation(funded) };
        }
        if (!(await ledgerHasReserve(userId, reservation.reservationId))) {
          return { ok: false, code: "RESERVATION_PENDING", message: "This reservation is not funded yet." };
        }
      }
    }
    const already = await ledgerHasReserve(userId, reservation.reservationId);
    let updated = await store.getAccount(userId);
    if (!already) {
      updated = await store.updateAccount(userId, (account) => {
        if (account.unlimited || need === 0) {
          return { ...account, reserved: (account.reserved || 0) + need };
        }
        if ((Number(account.balance) || 0) < need) {
          const err = new Error("Not enough credits to reserve this operation");
          err.code = "CREDITS_EXHAUSTED";
          err.snapshot = account;
          throw err;
        }
        return {
          ...account,
          balance: account.balance - need,
          reserved: (account.reserved || 0) + need,
        };
      });
      await store.appendLedger({
        userId,
        delta: need === 0 ? 0 : -need,
        reason: "jarvis_reserve",
        tool: capability.id,
        class: capability.usageCategory,
        reservationId: reservation.reservationId,
        operationId: reservation.operationId,
        unlimited: !!updated.unlimited,
        createdAt: reservation.createdAt,
      });
    }
    const funded = { ...reservation, status: "reserved" };
    if (store.transitionReservation) {
      const moved = await store.transitionReservation(key, ["quoted"], { status: "reserved" });
      if (!moved) {
        const latest = await store.getReservation(key);
        if (latest?.status === "reserved" || latest?.status === "settled") {
          return { ok: true, replay: true, reservation: asReservation(latest), snapshot: updated };
        }
      }
    } else {
      await store.putReservation(key, funded);
    }
    return { ok: true, replay: false, reservation: asReservation(funded), snapshot: updated };
  }

  async function claimExecution({ actor, operationId, leaseOwner }) {
    const key = reservationKey(actor.userId, operationId);
    const existing = await store.getReservation(key);
    if (!existing || existing.status !== "reserved") {
      return { ok: false, replay: Boolean(existing), reservation: existing ? asReservation(existing) : null };
    }
    const receiptKey = `exec:${actor.userId}:${operationId}`;
    if (!store.claimReceipt) return { ok: true, claimed: true, reservation: asReservation(existing) };
    const claimed = await store.claimReceipt(receiptKey, {
      pending: true,
      leaseOwner: leaseOwner || "exec",
      claimedAt: nowIso(now()),
    });
    if (!claimed.claimed) {
      return { ok: true, claimed: false, replay: true, reservation: asReservation(existing), receipt: claimed.receipt };
    }
    return { ok: true, claimed: true, reservation: asReservation(existing) };
  }

  async function settle({ actor, operationId, actualCredits, unknownActual = false }) {
    const userId = actor.userId;
    const key = reservationKey(userId, operationId);
    const existing = await store.getReservation(key);
    if (!existing) {
      const err = new Error("No reservation to settle");
      err.code = "RESERVATION_MISSING";
      throw err;
    }
    if (existing.status === "settled" || existing.status === "released" || existing.status === "refunded" || existing.status === "failed") {
      return { ok: true, replay: true, reservation: asReservation(existing) };
    }
    if (existing.status !== "reserved") {
      const err = new Error("Reservation is not funded");
      err.code = "RESERVATION_NOT_FUNDED";
      throw err;
    }
    if (existing.status === "unknown") {
      return { ok: true, replay: true, reservation: asReservation(existing) };
    }

    const reserved = Number(existing.reservedCredits) || 0;
    let actual;
    let status = "settled";
    if (unknownActual || actualCredits == null) {
      actual = reserved;
      status = "unknown";
    } else {
      actual = Math.max(0, Math.min(reserved, Math.ceil(Number(actualCredits) || 0)));
    }
    const refund = Math.max(0, reserved - actual);

    if (store.transitionReservation) {
      const claimed = await store.transitionReservation(key, ["reserved"], {
        status: status === "unknown" ? "unknown" : "settled",
        actualCredits: actual,
        settledAt: nowIso(now()),
      });
      if (!claimed) {
        const latest = await store.getReservation(key);
        return { ok: true, replay: true, reservation: asReservation(latest || existing) };
      }
    }

    const snapshot = await store.updateAccount(userId, (account) => {
      const nextReserved = Math.max(0, (account.reserved || 0) - reserved);
      if (account.unlimited) {
        return {
          ...account,
          reserved: nextReserved,
          lifetimeSpent: (account.lifetimeSpent || 0) + actual,
        };
      }
      return {
        ...account,
        reserved: nextReserved,
        balance: (account.balance || 0) + refund,
        lifetimeSpent: (account.lifetimeSpent || 0) + actual,
      };
    });

    const settled = {
      ...existing,
      actualCredits: actual,
      status: status === "unknown" ? "unknown" : "settled",
      settledAt: nowIso(now()),
    };
    if (!store.transitionReservation) await store.putReservation(key, settled);
    await store.appendLedger({
      userId,
      delta: refund,
      reason: status === "unknown" ? "jarvis_settle_unknown" : "jarvis_settle",
      tool: existing.capabilityId,
      class: existing.usageCategory,
      reservationId: existing.reservationId,
      operationId,
      actualCredits: actual,
      reservedCredits: reserved,
      unlimited: !!snapshot.unlimited,
      createdAt: settled.settledAt,
    });
    return { ok: true, replay: false, reservation: asReservation(settled), charged: actual, refund, snapshot };
  }

  async function release({ actor, operationId, reason = "released" }) {
    const userId = actor.userId;
    const key = reservationKey(userId, operationId);
    const existing = await store.getReservation(key);
    if (!existing) return { ok: true, replay: true, reservation: null };
    if (existing.status !== "reserved") {
      return { ok: true, replay: true, reservation: asReservation(existing) };
    }
    const reserved = Number(existing.reservedCredits) || 0;
    if (store.transitionReservation) {
      const claimed = await store.transitionReservation(key, ["reserved"], {
        status: "released",
        actualCredits: 0,
        settledAt: nowIso(now()),
        releaseReason: reason,
      });
      if (!claimed) {
        const latest = await store.getReservation(key);
        return { ok: true, replay: true, reservation: latest ? asReservation(latest) : asReservation(existing) };
      }
    }
    const snapshot = await store.updateAccount(userId, (account) => {
      const nextReserved = Math.max(0, (account.reserved || 0) - reserved);
      if (account.unlimited) return { ...account, reserved: nextReserved };
      return {
        ...account,
        reserved: nextReserved,
        balance: (account.balance || 0) + reserved,
      };
    });
    const released = {
      ...existing,
      actualCredits: 0,
      status: "released",
      settledAt: nowIso(now()),
      releaseReason: reason,
    };
    if (!store.transitionReservation) await store.putReservation(key, released);
    await store.appendLedger({
      userId,
      delta: reserved,
      reason: "jarvis_release",
      tool: existing.capabilityId,
      reservationId: existing.reservationId,
      operationId,
      createdAt: released.settledAt,
    });
    return { ok: true, replay: false, reservation: asReservation(released), snapshot };
  }

  async function reconcileOrphans({ olderThanMs, nowMs = now() }) {
    const rows = await store.listReservations({ status: "reserved" });
    const released = [];
    for (const row of rows) {
      if (nowMs - Date.parse(row.createdAt) < olderThanMs) continue;
      const result = await release({
        actor: { userId: row.actorUserId },
        operationId: row.operationId,
        reason: "orphan_reconcile",
      });
      released.push(result.reservation);
    }
    return released;
  }

  return {
    ensureAccount,
    quote,
    reserve,
    settle,
    release,
    reconcileOrphans,
    claimExecution,
    reservationKey,
  };
}
