import { parseJarvisCommand } from "../contract/command.js";
import { authorizeCapability } from "./authorize.js";
import { parseCapabilityArgs } from "./schemaValidate.js";
import { assertSafeArgs, isForbiddenCapabilityId } from "./security.js";
import { makeResult } from "./result.js";
import { JARVIS_CORE_LIMITS } from "./limits.js";
import { newId } from "./ids.js";

function billableFailureStatus(resultStatus) {
  return (
    resultStatus === "error" ||
    resultStatus === "permission_required" ||
    resultStatus === "unavailable" ||
    resultStatus === "needs_clarification"
  );
}

async function waitForReceipt(idempotency, userId, idempotencyKey, { timeoutMs = 4000 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const current = await idempotency.lookup(userId, idempotencyKey);
    if (current?.result) return current;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return idempotency.lookup(userId, idempotencyKey);
}

/**
 * Canonical capability executor. Validates schema, auth, confirmation,
 * idempotency, and credits before calling a trusted service function.
 */
export function createExecutor({
  registry,
  store,
  credits,
  idempotency,
  confirmations,
  events,
  flagEnabled,
}) {
  async function execute(rawCommand, serverActor, { run } = {}) {
    if (!serverActor?.userId) {
      return makeResult({
        status: "permission_required",
        capabilityId: String(rawCommand?.capabilityId || "tool.discover"),
        operationId: String(rawCommand?.commandId || newId("op")),
        explanation: "Sign in to use Jarvis.",
        errorCode: "SIGNED_OUT",
      });
    }

    if (rawCommand?.actor?.userId && rawCommand.actor.userId !== serverActor.userId) {
      return makeResult({
        status: "permission_required",
        capabilityId: String(rawCommand?.capabilityId || "tool.discover"),
        operationId: String(rawCommand?.commandId || newId("op")),
        explanation: "Client-supplied user identity is ignored and does not match the signed-in actor.",
        errorCode: "ACTOR_MISMATCH",
      });
    }

    let command;
    try {
      command = parseJarvisCommand({
        ...rawCommand,
        actor: {
          ...serverActor,
          clientId: rawCommand?.actor?.clientId || serverActor?.clientId,
        },
      });
    } catch (err) {
      return makeResult({
        status: "error",
        capabilityId: String(rawCommand?.capabilityId || "tool.discover"),
        operationId: String(rawCommand?.commandId || newId("op")),
        explanation: "Command failed schema validation.",
        errorCode: "COMMAND_INVALID",
        data: { message: String(err.message || err).slice(0, 300) },
      });
    }

    if (run?.cancelRequested || run?.status === "canceled") {
      return makeResult({
        status: "error",
        capabilityId: command.capabilityId,
        operationId: command.commandId,
        explanation: "The run was canceled before this operation started.",
        errorCode: "RUN_CANCELED",
      });
    }

    if (isForbiddenCapabilityId(command.capabilityId)) {
      return makeResult({
        status: "permission_required",
        capabilityId: command.capabilityId,
        operationId: command.commandId,
        explanation: "That operation is not allowed.",
        errorCode: "FORBIDDEN_CAPABILITY",
      });
    }

    const capability = registry.get(command.capabilityId);
    if (!capability) {
      return makeResult({
        status: "unavailable",
        capabilityId: command.capabilityId,
        operationId: command.commandId,
        explanation: "That capability is not registered.",
        errorCode: "CAPABILITY_UNKNOWN",
      });
    }

    const auth = authorizeCapability({
      actor: serverActor,
      capability,
      command,
      flagEnabled,
    });
    if (!auth.ok) {
      return makeResult({
        status: auth.status,
        capabilityId: command.capabilityId,
        operationId: command.commandId,
        explanation: auth.explanation,
        errorCode: auth.errorCode,
      });
    }

    try {
      assertSafeArgs(command.args, { maxBytes: JARVIS_CORE_LIMITS.maxArgBytes });
      parseCapabilityArgs(capability, command.args);
    } catch (err) {
      return makeResult({
        status: "error",
        capabilityId: command.capabilityId,
        operationId: command.commandId,
        explanation: "Arguments failed strict schema or safety validation.",
        errorCode: err.code || "SCHEMA_INVALID",
        data: { message: String(err.message || err).slice(0, 300) },
      });
    }

    if (capability.availability !== "jarvis_wired") {
      return makeResult({
        status: "unavailable",
        capabilityId: command.capabilityId,
        operationId: command.commandId,
        explanation: "This capability exists in the product but is not wired to Jarvis yet.",
        errorCode: "NOT_WIRED",
      });
    }

    const replay = await idempotency.lookup(serverActor.userId, command.idempotencyKey);
    if (replay?.result) {
      return replay.result;
    }
    const claimed = await idempotency.claim(serverActor.userId, command.idempotencyKey, {
      pending: true,
      commandId: command.commandId,
    });
    if (!claimed.claimed) {
      if (claimed.receipt?.result) return claimed.receipt.result;
      const waited = await waitForReceipt(idempotency, serverActor.userId, command.idempotencyKey);
      if (waited?.result) return waited.result;
      return makeResult({
        status: "error",
        capabilityId: capability.id,
        operationId: command.commandId,
        explanation: "The same command is already running.",
        errorCode: "IDEMPOTENCY_IN_FLIGHT",
      });
    }

    const quote = await credits.quote({ capability, rows: command.args?.rows });
    if (capability.requiresConfirmation) {
      if (!command.confirmationToken) {
        const pending = await confirmations.request({
          actorUserId: serverActor.userId,
          capabilityId: capability.id,
          args: command.args,
          expectedRevision: command.expectedRevision,
          estimatedCredits: quote.estimatedCredits,
          runId: serverActor.runId,
          commandId: command.commandId,
          target: command.target || null,
        });
        const result = makeResult({
          status: "needs_confirmation",
          capabilityId: capability.id,
          operationId: command.commandId,
          explanation: "This action needs explicit approval.",
          cost: { estimatedCredits: quote.estimatedCredits },
          data: {
            confirmationToken: pending.token,
            confirmationId: pending.token,
            expiresAt: pending.expiresAt,
            capabilityId: capability.id,
            args: command.args,
            target: command.target || null,
            expectedRevision: command.expectedRevision ?? null,
            estimatedCredits: quote.estimatedCredits,
            runId: serverActor.runId || null,
          },
        });
        await events.emit({
          type: "confirmation.requested",
          actorUserId: serverActor.userId,
          runId: serverActor.runId,
          commandId: command.commandId,
          payload: {
            confirmationId: pending.token,
            capabilityId: capability.id,
            estimatedCredits: quote.estimatedCredits,
            expiresAt: pending.expiresAt,
            args: command.args,
            target: command.target || null,
          },
        });
        await idempotency.remember(serverActor.userId, command.idempotencyKey, { result });
        return result;
      }
      const consumed = await confirmations.consume({
        token: command.confirmationToken,
        actorUserId: serverActor.userId,
        bindingInput: {
          actorUserId: serverActor.userId,
          capabilityId: capability.id,
          args: command.args,
          expectedRevision: command.expectedRevision,
          estimatedCredits: quote.estimatedCredits,
        },
      });
      if (!consumed.ok) {
        const result = makeResult({
          status: "needs_confirmation",
          capabilityId: capability.id,
          operationId: command.commandId,
          explanation: consumed.message,
          errorCode: consumed.code,
        });
        await idempotency.remember(serverActor.userId, command.idempotencyKey, { result });
        return result;
      }
    }

    const reserved = await credits.reserve({
      actor: serverActor,
      operationId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      capability,
      rows: command.args?.rows,
      estimatedCredits: quote.estimatedCredits,
    });
    if (reserved.ok && credits.claimExecution) {
      const execution = await credits.claimExecution({
        actor: serverActor,
        operationId: command.commandId,
        leaseOwner: command.idempotencyKey,
      });
      if (execution.replay && !execution.claimed) {
        const waited = await waitForReceipt(idempotency, serverActor.userId, command.idempotencyKey);
        if (waited?.result) return waited.result;
        return makeResult({
          status: "error",
          capabilityId: capability.id,
          operationId: command.commandId,
          explanation: "The same funded operation is already running.",
          errorCode: "IDEMPOTENCY_IN_FLIGHT",
        });
      }
    }
    if (!reserved.ok) {
      const result = makeResult({
        status: "budget_exhausted",
        capabilityId: capability.id,
        operationId: command.commandId,
        explanation: reserved.message,
        errorCode: reserved.code,
        cost: { estimatedCredits: quote.estimatedCredits },
      });
      await idempotency.remember(serverActor.userId, command.idempotencyKey, { result });
      return result;
    }

    await events.emit({
      type: "meter.reserved",
      actorUserId: serverActor.userId,
      runId: serverActor.runId,
      commandId: command.commandId,
      payload: { reservationId: reserved.reservation.reservationId, estimatedCredits: quote.estimatedCredits },
    });

    const executor = registry.getExecutor(capability.id);
    let outcome;
    try {
      outcome = await executor({
        actor: serverActor,
        command,
        args: command.args,
        capability,
        run,
      });
    } catch (err) {
      await credits.release({ actor: serverActor, operationId: command.commandId, reason: "executor_error" });
      await events.emit({
        type: "meter.released",
        actorUserId: serverActor.userId,
        runId: serverActor.runId,
        commandId: command.commandId,
        payload: { reason: "executor_error" },
      });
      const result = makeResult({
        status: "error",
        capabilityId: capability.id,
        operationId: command.commandId,
        explanation: "The operation failed and reserved credits were released.",
        errorCode: "EXECUTOR_ERROR",
        data: { message: String(err.message || err).slice(0, 300) },
      });
      await idempotency.remember(serverActor.userId, command.idempotencyKey, { result });
      return result;
    }

    if (run) {
      const latest = await store.getRun(run.runId);
      if (latest?.cancelRequested || latest?.status === "canceled" || latest?.generation !== run.generation) {
        await credits.release({ actor: serverActor, operationId: command.commandId, reason: "late_canceled" });
        const dropped = makeResult({
          status: "error",
          capabilityId: capability.id,
          operationId: command.commandId,
          explanation: "A late result from a canceled or superseded run was dropped.",
          errorCode: "LATE_RESULT_DROPPED",
        });
        await idempotency.remember(serverActor.userId, command.idempotencyKey, { result: dropped });
        return dropped;
      }
    }

    const actual =
      outcome?.cost?.chargedCredits != null ? outcome.cost.chargedCredits : quote.estimatedCredits;
    const settled = await credits.settle({
      actor: serverActor,
      operationId: command.commandId,
      actualCredits: billableFailureStatus(outcome?.status) ? 0 : actual,
      unknownActual: outcome?.cost?.unknownActual === true,
    });

    const result = makeResult({
      status: outcome.status || "success",
      capabilityId: capability.id,
      operationId: command.commandId,
      explanation: outcome.explanation || "Completed.",
      refs: outcome.refs || [],
      revision: outcome.revision,
      sources: outcome.sources || [],
      counts: outcome.counts,
      cost: {
        estimatedCredits: quote.estimatedCredits,
        chargedCredits: settled.charged ?? settled.reservation.actualCredits ?? 0,
        receiptId: settled.reservation.reservationId,
      },
      data: outcome.data,
      followUp: outcome.followUp,
      errorCode: outcome.errorCode,
    });

    await events.emit({
      type: "meter.settled",
      actorUserId: serverActor.userId,
      runId: serverActor.runId,
      commandId: command.commandId,
      payload: { receiptId: settled.reservation.reservationId, chargedCredits: result.cost.chargedCredits },
    });
    await events.emit({
      type: "command.completed",
      actorUserId: serverActor.userId,
      runId: serverActor.runId,
      commandId: command.commandId,
      payload: {
        capabilityId: capability.id,
        status: result.status,
        result,
      },
    });

    await idempotency.remember(serverActor.userId, command.idempotencyKey, { result });
    return result;
  }

  return { execute };
}
