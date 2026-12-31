import { JARVIS_CONTRACT_VERSION } from "../../contract/version.js";
import { nowIso } from "../ids.js";

function iso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function confirmationFromDoc(doc) {
  if (!doc) return null;
  return {
    token: doc.token,
    userId: doc.user_id,
    binding: doc.binding,
    capabilityId: doc.capability_id,
    args: doc.args || {},
    estimatedCredits: doc.estimated_credits || 0,
    runId: doc.run_id || "",
    commandId: doc.command_id || "",
    target: doc.target || null,
    expectedRevision: doc.expected_revision,
    status: doc.status,
    expiresAt: iso(doc.expires_at),
    createdAt: iso(doc.createdAt),
    resolvedAt: iso(doc.resolved_at),
    consumedAt: iso(doc.consumed_at),
  };
}

function reservationSet(row) {
  return {
    reservation_id: row.reservationId,
    actor_user_id: row.actorUserId,
    operation_id: row.operationId,
    idempotency_key: row.idempotencyKey,
    capability_id: row.capabilityId,
    usage_category: row.usageCategory,
    estimated_credits: row.estimatedCredits,
    reserved_credits: row.reservedCredits,
    actual_credits: row.actualCredits ?? null,
    status: row.status,
    price_schedule_version: row.priceScheduleVersion,
    settled_at: row.settledAt ? new Date(row.settledAt) : null,
    release_reason: row.releaseReason || "",
  };
}

function reservationDoc(row) {
  return reservationSet(row);
}

/**
 * Mongo-backed durable store. Reuses McpCreditAccount for balances and adds
 * Jarvis collections only. Does not change MCP charge behavior.
 */
export async function createMongoStore() {
  const { default: dbConnect } = await import("@/lib/dbConnect");
  await dbConnect();

  const [
    { default: JarvisSession },
    { default: JarvisConversation },
    { default: JarvisMessage },
    { default: JarvisRun },
    { default: JarvisJob },
    { default: JarvisEvent },
    { default: JarvisIdempotency },
    { default: JarvisCreditReservation },
    { default: JarvisConfirmation },
    { default: McpCreditAccount },
    { default: McpCreditLedger },
    { ensureCreditAccount },
  ] = await Promise.all([
    import("@/models/JarvisSession"),
    import("@/models/JarvisConversation"),
    import("@/models/JarvisMessage"),
    import("@/models/JarvisRun"),
    import("@/models/JarvisJob"),
    import("@/models/JarvisEvent"),
    import("@/models/JarvisIdempotency"),
    import("@/models/JarvisCreditReservation"),
    import("@/models/JarvisConfirmation"),
    import("@/models/McpCreditAccount"),
    import("@/models/McpCreditLedger"),
    import("@/lib/mcp/credits"),
  ]);

  function sessionFromDoc(doc) {
    if (!doc) return null;
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      sessionId: doc.session_id,
      userId: doc.user_id,
      clientId: doc.client_id || undefined,
      conversationId: doc.conversation_id || undefined,
      locale: doc.locale,
      timezone: doc.timezone,
      createdAt: iso(doc.createdAt),
      lastSeenAt: iso(doc.last_seen_at || doc.updatedAt),
    };
  }

  function runFromDoc(doc) {
    if (!doc) return null;
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      runId: doc.run_id,
      sessionId: doc.session_id,
      userId: doc.user_id,
      status: doc.status,
      goal: doc.goal,
      generation: doc.generation,
      cancelRequested: !!doc.cancel_requested,
      toolCallCount: doc.tool_call_count || 0,
      conversationId: doc.conversation_id || undefined,
      resultText: doc.result_text || "",
      receipts: doc.receipts || [],
      createdAt: iso(doc.createdAt),
      updatedAt: iso(doc.updatedAt),
    };
  }

  function jobFromDoc(doc) {
    if (!doc) return null;
    return {
      schemaVersion: JARVIS_CONTRACT_VERSION,
      jobId: doc.job_id,
      userId: doc.user_id,
      runId: doc.run_id || undefined,
      type: doc.type,
      status: doc.status,
      attempts: doc.attempts || 0,
      maxAttempts: doc.max_attempts || 5,
      leaseOwner: doc.lease_owner || null,
      leaseUntil: iso(doc.lease_until),
      checkpoint: doc.checkpoint || null,
      error: doc.error || "",
      createdAt: iso(doc.createdAt),
      updatedAt: iso(doc.updatedAt),
    };
  }

  return {
    kind: "mongo",

    async putSession(row) {
      await JarvisSession.findOneAndUpdate(
        { session_id: row.sessionId },
        {
          $set: {
            user_id: row.userId,
            client_id: row.clientId || "",
            conversation_id: row.conversationId || "",
            locale: row.locale,
            timezone: row.timezone,
            last_seen_at: row.lastSeenAt ? new Date(row.lastSeenAt) : new Date(),
          },
        },
        { upsert: true, new: true },
      );
      return row;
    },
    async getSession(sessionId) {
      return sessionFromDoc(await JarvisSession.findOne({ session_id: sessionId }).lean());
    },
    async listSessions(userId) {
      const rows = await JarvisSession.find({ user_id: userId }).sort({ updatedAt: -1 }).lean();
      return rows.map(sessionFromDoc);
    },

    async putConversation(row) {
      await JarvisConversation.findOneAndUpdate(
        { conversation_id: row.conversationId },
        {
          $set: {
            user_id: row.userId,
            session_id: row.sessionId,
            title: row.title || "New conversation",
            working_context: row.workingContext || {},
          },
        },
        { upsert: true },
      );
      return row;
    },
    async getConversation(conversationId) {
      const doc = await JarvisConversation.findOne({ conversation_id: conversationId }).lean();
      if (!doc) return null;
      return {
        conversationId: doc.conversation_id,
        userId: doc.user_id,
        sessionId: doc.session_id,
        title: doc.title,
        workingContext: doc.working_context || {},
        createdAt: iso(doc.createdAt),
        updatedAt: iso(doc.updatedAt),
      };
    },
    async listConversations(userId) {
      const rows = await JarvisConversation.find({ user_id: userId }).sort({ updatedAt: -1 }).lean();
      return rows.map((doc) => ({
        conversationId: doc.conversation_id,
        userId: doc.user_id,
        sessionId: doc.session_id,
        title: doc.title,
        workingContext: doc.working_context || {},
        createdAt: iso(doc.createdAt),
        updatedAt: iso(doc.updatedAt),
      }));
    },

    async putMessage(row) {
      await JarvisMessage.findOneAndUpdate(
        { message_id: row.messageId },
        {
          $set: {
            conversation_id: row.conversationId,
            user_id: row.userId,
            role: row.role,
            text: row.text,
            refs: row.refs || [],
          },
        },
        { upsert: true },
      );
      return row;
    },
    async listMessages(conversationId) {
      const rows = await JarvisMessage.find({ conversation_id: conversationId }).sort({ createdAt: 1 }).lean();
      return rows.map((doc) => ({
        messageId: doc.message_id,
        conversationId: doc.conversation_id,
        userId: doc.user_id,
        role: doc.role,
        text: doc.text,
        refs: doc.refs || [],
        createdAt: iso(doc.createdAt),
      }));
    },

    async putRun(row) {
      await JarvisRun.findOneAndUpdate(
        { run_id: row.runId },
        {
          $set: {
            session_id: row.sessionId,
            user_id: row.userId,
            status: row.status,
            goal: row.goal,
            generation: row.generation,
            cancel_requested: !!row.cancelRequested,
            tool_call_count: row.toolCallCount || 0,
            conversation_id: row.conversationId || "",
            result_text: row.resultText || "",
            receipts: row.receipts || [],
          },
        },
        { upsert: true },
      );
      return row;
    },
    async getRun(runId) {
      return runFromDoc(await JarvisRun.findOne({ run_id: runId }).lean());
    },
    async listRuns(userId) {
      const rows = await JarvisRun.find({ user_id: userId }).sort({ createdAt: -1 }).lean();
      return rows.map(runFromDoc);
    },

    async putJob(row) {
      await JarvisJob.findOneAndUpdate(
        { job_id: row.jobId },
        {
          $set: {
            user_id: row.userId,
            run_id: row.runId || "",
            type: row.type,
            status: row.status,
            attempts: row.attempts || 0,
            max_attempts: row.maxAttempts || 5,
            lease_owner: row.leaseOwner || null,
            lease_until: row.leaseUntil ? new Date(row.leaseUntil) : null,
            checkpoint: row.checkpoint || null,
            error: row.error || "",
          },
        },
        { upsert: true },
      );
      return row;
    },
    async getJob(jobId) {
      return jobFromDoc(await JarvisJob.findOne({ job_id: jobId }).lean());
    },
    async listJobs(filter = {}) {
      const query = {};
      if (filter.userId) query.user_id = filter.userId;
      if (filter.runId) query.run_id = filter.runId;
      if (filter.status) query.status = filter.status;
      const rows = await JarvisJob.find(query).lean();
      return rows.map(jobFromDoc);
    },

    async claimJob({ workerId, now, leaseMs }) {
      const nowDate = new Date(now);
      const leaseUntil = new Date(now + leaseMs);
      const doc = await JarvisJob.findOneAndUpdate(
        {
          $or: [
            { status: "queued" },
            { status: "leased", lease_until: { $lte: nowDate } },
          ],
        },
        {
          $set: {
            status: "leased",
            lease_owner: workerId,
            lease_until: leaseUntil,
          },
          $inc: { attempts: 1 },
        },
        { sort: { createdAt: 1 }, new: true },
      );
      return jobFromDoc(doc);
    },

    async heartbeatJob({ jobId, workerId, now, leaseMs }) {
      const doc = await JarvisJob.findOneAndUpdate(
        { job_id: jobId, status: "leased", lease_owner: workerId },
        { $set: { lease_until: new Date(now + leaseMs) } },
        { new: true },
      );
      return jobFromDoc(doc);
    },

    async recoverExpiredLeases({ now, maxAttempts }) {
      const nowDate = new Date(now);
      const expired = await JarvisJob.find({
        status: "leased",
        lease_until: { $lte: nowDate },
      });
      const recovered = [];
      for (const job of expired) {
        const dead = (job.attempts || 0) >= (maxAttempts || job.max_attempts || 5);
        job.status = dead ? "dead" : "queued";
        job.lease_owner = null;
        job.lease_until = null;
        if (dead) job.error = "lease_expired";
        await job.save();
        recovered.push(jobFromDoc(job));
      }
      return recovered;
    },

    async appendEvent(event) {
      await JarvisEvent.create({
        event_id: event.eventId,
        type: event.type,
        occurred_at: new Date(event.occurredAt),
        actor_user_id: event.actorUserId,
        run_id: event.runId || "",
        command_id: event.commandId || "",
        client_id: event.clientId || "",
        cursor: event.cursor,
        payload: event.payload || {},
        schema_version: event.schemaVersion,
      });
      return event;
    },
    async listEvents({ runId, userId, afterCursor } = {}) {
      const query = {};
      if (runId) query.run_id = runId;
      if (userId) query.actor_user_id = userId;
      const rows = await JarvisEvent.find(query).sort({ occurred_at: 1, createdAt: 1 }).lean();
      let events = rows.map((doc) => ({
        schemaVersion: doc.schema_version || JARVIS_CONTRACT_VERSION,
        eventId: doc.event_id,
        type: doc.type,
        occurredAt: iso(doc.occurred_at),
        actorUserId: doc.actor_user_id,
        runId: doc.run_id || undefined,
        commandId: doc.command_id || undefined,
        clientId: doc.client_id || undefined,
        cursor: doc.cursor,
        payload: doc.payload || {},
      }));
      if (afterCursor) {
        const idx = events.findIndex((event) => event.cursor === afterCursor || event.eventId === afterCursor);
        if (idx >= 0) events = events.slice(idx + 1);
      }
      return events;
    },

    async getReceipt(key) {
      const doc = await JarvisIdempotency.findOne({ key }).lean();
      return doc?.receipt || null;
    },
    async putReceipt(key, receipt) {
      const existing = await JarvisIdempotency.findOne({ key }).lean();
      if (existing?.receipt && existing.receipt.pending !== true) return existing.receipt;
      if (existing) {
        await JarvisIdempotency.updateOne({ key }, { $set: { receipt } });
        return receipt;
      }
      try {
        await JarvisIdempotency.create({
          key,
          user_id: key.split(":")[0],
          receipt,
        });
        return receipt;
      } catch (err) {
        if (err?.code === 11000) {
          const raced = await JarvisIdempotency.findOne({ key }).lean();
          return raced?.receipt || receipt;
        }
        throw err;
      }
    },
    async claimReceipt(key, receipt) {
      try {
        await JarvisIdempotency.create({
          key,
          user_id: key.split(":")[0],
          receipt,
        });
        return { claimed: true, receipt };
      } catch (err) {
        if (err?.code === 11000) {
          const existing = await JarvisIdempotency.findOne({ key }).lean();
          return { claimed: false, receipt: existing?.receipt || receipt };
        }
        throw err;
      }
    },

    async putConfirmation(row) {
      await JarvisConfirmation.findOneAndUpdate(
        { token: row.token },
        {
          $set: {
            user_id: row.userId,
            binding: row.binding,
            capability_id: row.capabilityId,
            args: row.args || {},
            estimated_credits: row.estimatedCredits || 0,
            run_id: row.runId || "",
            command_id: row.commandId || "",
            target: row.target || null,
            expected_revision: row.expectedRevision ?? null,
            status: row.status,
            expires_at: new Date(row.expiresAt),
            resolved_at: row.resolvedAt ? new Date(row.resolvedAt) : null,
            consumed_at: row.consumedAt ? new Date(row.consumedAt) : null,
          },
        },
        { upsert: true },
      );
      return row;
    },
    async getConfirmation(token) {
      const doc = await JarvisConfirmation.findOne({ token }).lean();
      if (!doc) return null;
      return confirmationFromDoc(doc);
    },
    async transitionConfirmation({ token, userId, fromStatus, patch, nowMs }) {
      const nowDate = new Date(nowMs);
      const expired = await JarvisConfirmation.findOneAndUpdate(
        { token, user_id: userId, status: fromStatus, expires_at: { $lte: nowDate } },
        { $set: { status: "expired" } },
        { new: true },
      ).lean();
      if (expired) return confirmationFromDoc(expired);
      const set = { status: patch.status };
      if (patch.resolvedAt) set.resolved_at = new Date(patch.resolvedAt);
      if (patch.consumedAt) set.consumed_at = new Date(patch.consumedAt);
      const doc = await JarvisConfirmation.findOneAndUpdate(
        { token, user_id: userId, status: fromStatus, expires_at: { $gt: nowDate } },
        { $set: set },
        { new: true },
      ).lean();
      if (doc) return confirmationFromDoc(doc);
      return this.getConfirmation(token);
    },

    async getAccount(userId) {
      await ensureCreditAccount(userId);
      const doc = await McpCreditAccount.findOne({ user_id: String(userId) }).lean();
      if (!doc) return null;
      return {
        userId: doc.user_id,
        balance: Number(doc.balance) || 0,
        reserved: Number(doc.jarvis_reserved) || 0,
        unlimited: !!doc.unlimited,
        lifetimeSpent: Number(doc.lifetime_spent) || 0,
      };
    },
    async putAccount(userId, account) {
      await McpCreditAccount.findOneAndUpdate(
        { user_id: String(userId) },
        {
          $setOnInsert: {
            user_id: String(userId),
            balance: account.balance || 0,
            unlimited: !!account.unlimited,
            lifetime_spent: account.lifetimeSpent || 0,
          },
        },
        { upsert: true },
      );
      return this.getAccount(userId);
    },
    async updateAccount(userId, updater) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const current = (await this.getAccount(userId)) || {
          userId,
          balance: 0,
          reserved: 0,
          unlimited: false,
          lifetimeSpent: 0,
        };
        const next = updater({ ...current });
        const balanceDelta = (Number(next.balance) || 0) - (Number(current.balance) || 0);
        const reservedDelta = (Number(next.reserved) || 0) - (Number(current.reserved) || 0);
        const spentDelta = (Number(next.lifetimeSpent) || 0) - (Number(current.lifetimeSpent) || 0);
        if (!balanceDelta && !reservedDelta && !spentDelta) return this.getAccount(userId);
        const filter = { user_id: String(userId) };
        if (!current.unlimited && balanceDelta < 0) filter.balance = { $gte: -balanceDelta };
        const inc = {};
        if (balanceDelta) inc.balance = balanceDelta;
        if (reservedDelta) inc.jarvis_reserved = reservedDelta;
        if (spentDelta) inc.lifetime_spent = spentDelta;
        const updated = await McpCreditAccount.findOneAndUpdate(filter, { $inc: inc }, { new: true });
        if (updated) return this.getAccount(userId);
        if (!current.unlimited && balanceDelta < 0) {
          const err = new Error("Not enough credits to reserve this operation");
          err.code = "CREDITS_EXHAUSTED";
          err.snapshot = current;
          throw err;
        }
      }
      const err = new Error("Credit account update conflicted");
      err.code = "CREDIT_CONFLICT";
      throw err;
    },

    async getReservation(key) {
      const doc = await JarvisCreditReservation.findOne({ key }).lean();
      if (!doc) return null;
      return {
        schemaVersion: JARVIS_CONTRACT_VERSION,
        reservationId: doc.reservation_id,
        actorUserId: doc.actor_user_id,
        operationId: doc.operation_id,
        idempotencyKey: doc.idempotency_key,
        capabilityId: doc.capability_id,
        usageCategory: doc.usage_category,
        estimatedCredits: doc.estimated_credits,
        reservedCredits: doc.reserved_credits,
        actualCredits: doc.actual_credits == null ? undefined : doc.actual_credits,
        status: doc.status,
        priceScheduleVersion: doc.price_schedule_version,
        createdAt: iso(doc.createdAt),
        settledAt: iso(doc.settled_at) || undefined,
      };
    },
    async putReservation(key, row) {
      await JarvisCreditReservation.findOneAndUpdate(
        { key },
        {
          $set: reservationSet(row),
        },
        { upsert: true },
      );
      return row;
    },
    async claimReservation(key, row) {
      try {
        await JarvisCreditReservation.create({ key, ...reservationDoc(row) });
        return { claimed: true, reservation: row };
      } catch (err) {
        if (err?.code === 11000) {
          return { claimed: false, reservation: await this.getReservation(key) };
        }
        throw err;
      }
    },
    async deleteReservation(key) {
      await JarvisCreditReservation.deleteOne({ key });
      return true;
    },
    async transitionReservation(key, fromStatuses, patch) {
      const set = {};
      if (patch.status) set.status = patch.status;
      if (patch.actualCredits != null) set.actual_credits = patch.actualCredits;
      if (patch.settledAt) set.settled_at = new Date(patch.settledAt);
      if (patch.releaseReason) set.release_reason = patch.releaseReason;
      const doc = await JarvisCreditReservation.findOneAndUpdate(
        { key, status: { $in: fromStatuses } },
        { $set: set },
        { new: true },
      ).lean();
      if (!doc) return null;
      return this.getReservation(key);
    },
    async listReservations(filter = {}) {
      const query = {};
      if (filter.userId) query.actor_user_id = filter.userId;
      if (filter.status) query.status = filter.status;
      const rows = await JarvisCreditReservation.find(query).lean();
      const out = [];
      for (const doc of rows) out.push(await this.getReservation(doc.key));
      return out.filter(Boolean);
    },

    async appendLedger(row) {
      await McpCreditLedger.create({
        user_id: String(row.userId),
        delta: row.delta,
        balance_after: null,
        reason: String(row.reason || "jarvis").slice(0, 80),
        tool: String(row.tool || "").slice(0, 120),
        class: String(row.class || "").slice(0, 40),
        meta: {
          reservationId: row.reservationId,
          operationId: row.operationId,
          actualCredits: row.actualCredits,
        },
        unlimited_account: !!row.unlimited,
      });
      return row;
    },
    async listLedger(userId) {
      return McpCreditLedger.find({ user_id: String(userId) }).sort({ createdAt: -1 }).limit(50).lean();
    },
  };
}

export async function ensureJarvisIndexes() {
  const store = await createMongoStore();
  return { ok: true, store: store.kind, at: nowIso() };
}
