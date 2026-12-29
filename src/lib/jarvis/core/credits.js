import { meteringReservationSchema } from "../contract/metering.js";
import { JARVIS_CONTRACT_VERSION } from "../contract/version.js";
import { JARVIS_PRICE_SCHEDULE_VERSION, quoteCapabilityCredits } from "./priceSchedule.js";
import { newId, nowIso } from "./ids.js";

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
    if (existing) {
      return { ok: true, replay: true, reservation: asReservation(existing) };
    }

    const quoteAmount =
      estimatedCredits == null
        ? quoteCapabilityCredits(capability, { rows })
        : Math.max(0, Number(estimatedCredits) || 0);
    const need = Math.ceil(quoteAmount);

    await ensureAccount(userId, {
      unlimited: !!actor.isOwner,
      balance: actor.isOwner ? 0 : 0,
    });

    const updated = await store.updateAccount(userId, (account) => {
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
    }).catch((err) => err);

    if (updated?.code === "CREDITS_EXHAUSTED") {
      return {
        ok: false,
        code: "CREDITS_EXHAUSTED",
        message: updated.message,
        snapshot: updated.snapshot,
      };
    }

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
      status: "reserved",
      priceScheduleVersion: JARVIS_PRICE_SCHEDULE_VERSION,
      createdAt: nowIso(now()),
    };
    await store.putReservation(key, reservation);
    await store.appendLedger({
      userId,
      delta: need === 0 ? 0 : -need,
      reason: "jarvis_reserve",
      tool: capability.id,
      class: capability.usageCategory,
      reservationId: reservation.reservationId,
      operationId,
      unlimited: !!updated.unlimited,
      createdAt: reservation.createdAt,
    });
    return { ok: true, replay: false, reservation: asReservation(reservation), snapshot: updated };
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
    if (existing.status === "settled" || existing.status === "released" || existing.status === "refunded") {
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
    await store.putReservation(key, settled);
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
    await store.putReservation(key, released);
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
    reservationKey,
  };
}
