# Jarvis core contracts for parallel workers

These contracts are owned by the core planner/auth/credits workstream. Chart/voice and live-data workers should call them. Do not rewrite the stores, confirmation resolver, or event log.

Production flag `JARVIS_FULL_PLATFORM_ENABLED` stays off. Do not enable it from UI code.

## Conversation

Server conversation state is authoritative.

- Create once with `sessions.resolveOwnedConversation({ actor, conversationId, clientId })`.
- Resume the owned `conversationId` on later turns. A missing or foreign id is rejected.
- Persist user and assistant messages with `sessions.appendMessage`.
- Persist working context with `sessions.saveWorkingContext`: `mode`, `plan`, `outstandingQuestion`, `datasets`, `decisions`, `pendingConfirmation`, and the provider `transcript` (assistant `tool_calls` plus linked `tool` results).
- Restore with `GET /api/jarvis/ui/session?conversationId=` or `GET /api/jarvis/ui/conversations?conversationId=`.
- Optional client cache must use `createConversationStore(storage, { userId })`. Clear it on logout or account switch with `clearJarvisConversationCache`. Do not use the unscoped `lychee:jarvis:conversations` key.

`POST /api/jarvis/ui/turns` accepts `text`, `conversationId`, `clientId`, `idempotencyKey`, `source`, `segmentId`, `turnId`. It returns `runId`, `conversationId`, `sessionId`, `streamUrl`, `events`, `status`, and `text`.

## Confirmation

- The executor stores the exact capability, args, target, revision, estimated credits, run, and binding.
- `POST /api/jarvis/ui/confirm` requires `runId`, `confirmationId`, and `decision` (`approved` or `denied`).
- Do not fall back to an event id when `confirmationId` is missing.
- Only the current signed-in owner of the run may resolve it.
- Approval consumes the confirmation once and executes that exact stored command.
- Denial, expiry, replay, or a foreign caller does not execute.

Event `confirmation.requested` includes `payload.confirmationId`.

## Event stream

- Canonical execution owner is the durable job/worker. A completed run is not executed again.
- UI clients should subscribe to `GET /api/jarvis/ui/events?runId=&cursor=` or the same route with `Accept: text/event-stream`.
- Replay from `cursor`. Foreign actors receive 403 and no events.
- `command.completed` now includes the safe result receipt in `payload.result`.
- Do not display private reasoning. Public progress uses `run.progress.payload.publicSummary`.

Core SSE remains at `GET /api/jarvis/core/runs/:runId/events` when the production flag is on.

## Dataset ownership

- New dataset ids are generated server-side when the caller does not already own the id.
- Updates must pass `requireOwned` and, when supplied, `expectedRevision` before blob writes.
- Upserts are scoped by `datasetId` + `userId`. Another account cannot overwrite the record.
- `datasets.attach_live` may reuse a `datasetId` only after ownership and revision checks. Live-data work should keep these checks and must not add a second auth path.

## Credits and cancellation

- Reserve model credits before each provider call. A denial must prevent the call.
- Settle actual usage from every completion, including failures that return usage.
- Unknown usage stays reconcilable (`status: unknown`).
- Discovery quotes remain zero.
- `POST /api/jarvis/ui/cancel` cancels only the caller's run, increments generation, and drops late results.

## Auth

UI and core routes resolve the actor from the signed-in Lychee session and `userHasDashboardAccess` / owner checks. Client-supplied `userId`, membership, or role is rejected. Missing Mongo or model config fails clearly unless `JARVIS_CORE_STORE=memory` / `JARVIS_FIXTURE_MODE=1` is set for isolated fixtures.
