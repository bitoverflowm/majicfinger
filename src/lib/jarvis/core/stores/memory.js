import { nowIso } from "../ids.js";

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/**
 * Isolated in-memory durable store for tests and local worker fixtures.
 * Claim/lease updates are serialized so concurrent workers cannot take the same job.
 */
export function createMemoryStore() {
  const sessions = new Map();
  const conversations = new Map();
  const messages = new Map();
  const runs = new Map();
  const jobs = new Map();
  const events = [];
  const receipts = new Map();
  const confirmations = new Map();
  const reservations = new Map();
  const accounts = new Map();
  const ledger = [];
  let lock = Promise.resolve();

  function withLock(fn) {
    const run = lock.then(fn, fn);
    lock = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return {
    kind: "memory",

    async putSession(row) {
      sessions.set(row.sessionId, clone(row));
      return clone(row);
    },
    async getSession(sessionId) {
      return clone(sessions.get(sessionId) || null);
    },
    async listSessions(userId) {
      return [...sessions.values()].filter((row) => row.userId === userId).map(clone);
    },

    async putConversation(row) {
      conversations.set(row.conversationId, clone(row));
      return clone(row);
    },
    async getConversation(conversationId) {
      return clone(conversations.get(conversationId) || null);
    },
    async listConversations(userId) {
      return [...conversations.values()].filter((row) => row.userId === userId).map(clone);
    },

    async putMessage(row) {
      const list = messages.get(row.conversationId) || [];
      list.push(clone(row));
      messages.set(row.conversationId, list);
      return clone(row);
    },
    async listMessages(conversationId) {
      return (messages.get(conversationId) || []).map(clone);
    },

    async putRun(row) {
      runs.set(row.runId, clone(row));
      return clone(row);
    },
    async getRun(runId) {
      return clone(runs.get(runId) || null);
    },
    async listRuns(userId) {
      return [...runs.values()].filter((row) => row.userId === userId).map(clone);
    },

    async putJob(row) {
      jobs.set(row.jobId, clone(row));
      return clone(row);
    },
    async getJob(jobId) {
      return clone(jobs.get(jobId) || null);
    },
    async listJobs(filter = {}) {
      return [...jobs.values()]
        .filter((row) => {
          if (filter.userId && row.userId !== filter.userId) return false;
          if (filter.runId && row.runId !== filter.runId) return false;
          if (filter.status && row.status !== filter.status) return false;
          return true;
        })
        .map(clone);
    },

    async claimJob({ workerId, now, leaseMs }) {
      return withLock(() => {
        const due = [...jobs.values()]
          .filter((job) => {
            if (job.status === "queued") return true;
            if (job.status === "leased" && job.leaseUntil && Date.parse(job.leaseUntil) <= now) {
              return true;
            }
            return false;
          })
          .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        const job = due[0];
        if (!job) return null;
        job.status = "leased";
        job.leaseOwner = workerId;
        job.leaseUntil = nowIso(now + leaseMs);
        job.attempts = (job.attempts || 0) + 1;
        job.updatedAt = nowIso(now);
        jobs.set(job.jobId, job);
        return clone(job);
      });
    },

    async heartbeatJob({ jobId, workerId, now, leaseMs }) {
      return withLock(() => {
        const job = jobs.get(jobId);
        if (!job || job.status !== "leased" || job.leaseOwner !== workerId) return null;
        job.leaseUntil = nowIso(now + leaseMs);
        job.updatedAt = nowIso(now);
        jobs.set(jobId, job);
        return clone(job);
      });
    },

    async recoverExpiredLeases({ now, maxAttempts }) {
      return withLock(() => {
        const recovered = [];
        for (const job of jobs.values()) {
          if (job.status !== "leased") continue;
          if (!job.leaseUntil || Date.parse(job.leaseUntil) > now) continue;
          if ((job.attempts || 0) >= (maxAttempts || job.maxAttempts || 5)) {
            job.status = "dead";
            job.error = "lease_expired";
          } else {
            job.status = "queued";
          }
          job.leaseOwner = null;
          job.leaseUntil = null;
          job.updatedAt = nowIso(now);
          recovered.push(clone(job));
        }
        return recovered;
      });
    },

    async appendEvent(event) {
      events.push(clone(event));
      return clone(event);
    },
    async listEvents({ runId, userId, afterCursor } = {}) {
      let rows = events.filter((event) => {
        if (runId && event.runId !== runId) return false;
        if (userId && event.actorUserId !== userId) return false;
        return true;
      });
      if (afterCursor) {
        const idx = rows.findIndex((event) => event.cursor === afterCursor || event.eventId === afterCursor);
        if (idx >= 0) rows = rows.slice(idx + 1);
      }
      return rows.map(clone);
    },

    async getReceipt(key) {
      return clone(receipts.get(key) || null);
    },
    async putReceipt(key, receipt) {
      const existing = receipts.get(key);
      if (existing && existing.pending !== true) return clone(existing);
      receipts.set(key, clone(receipt));
      return clone(receipt);
    },
    async claimReceipt(key, receipt) {
      return withLock(() => {
        if (receipts.has(key)) return { claimed: false, receipt: clone(receipts.get(key)) };
        receipts.set(key, clone(receipt));
        return { claimed: true, receipt: clone(receipt) };
      });
    },

    async putConfirmation(row) {
      confirmations.set(row.token, clone(row));
      return clone(row);
    },
    async getConfirmation(token) {
      return clone(confirmations.get(token) || null);
    },
    async transitionConfirmation({ token, userId, fromStatus, patch, nowMs }) {
      return withLock(() => {
        const pending = confirmations.get(token);
        if (!pending || pending.userId !== userId) return null;
        if (pending.status !== fromStatus) return clone(pending);
        if (pending.expiresAt && Date.parse(pending.expiresAt) < nowMs) {
          pending.status = "expired";
          confirmations.set(token, pending);
          return clone(pending);
        }
        const next = { ...pending, ...patch };
        confirmations.set(token, next);
        return clone(next);
      });
    },

    async getAccount(userId) {
      return clone(accounts.get(userId) || null);
    },
    async putAccount(userId, account) {
      accounts.set(userId, clone(account));
      return clone(account);
    },
    async updateAccount(userId, updater) {
      return withLock(() => {
        const current = accounts.get(userId) || {
          userId,
          balance: 0,
          reserved: 0,
          unlimited: false,
          lifetimeSpent: 0,
        };
        const next = updater(clone(current));
        accounts.set(userId, clone(next));
        return clone(next);
      });
    },

    async getReservation(key) {
      return clone(reservations.get(key) || null);
    },
    async putReservation(key, row) {
      reservations.set(key, clone(row));
      return clone(row);
    },
    async claimReservation(key, row) {
      return withLock(() => {
        if (reservations.has(key)) {
          return { claimed: false, reservation: clone(reservations.get(key)) };
        }
        reservations.set(key, clone(row));
        return { claimed: true, reservation: clone(row) };
      });
    },
    async deleteReservation(key) {
      return withLock(() => {
        reservations.delete(key);
        return true;
      });
    },
    async transitionReservation(key, fromStatuses, patch) {
      return withLock(() => {
        const existing = reservations.get(key);
        if (!existing) return null;
        if (!fromStatuses.includes(existing.status)) return null;
        const next = { ...existing, ...patch };
        reservations.set(key, next);
        return clone(next);
      });
    },
    async listReservations(filter = {}) {
      return [...reservations.values()]
        .filter((row) => {
          if (filter.userId && row.actorUserId !== filter.userId) return false;
          if (filter.status && row.status !== filter.status) return false;
          return true;
        })
        .map(clone);
    },

    async appendLedger(row) {
      ledger.push(clone(row));
      return clone(row);
    },
    async listLedger(userId) {
      return ledger.filter((row) => row.userId === userId).map(clone);
    },
  };
}
