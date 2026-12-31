# Jarvis core orchestration

Workstream 1 modules on `cursor/jarvis-core`. Production flag `JARVIS_FULL_PLATFORM_ENABLED` stays off.

## Owned paths

- `src/lib/jarvis/core/` — registry executor, schema validation, planner, provider adapter, sessions, runs, jobs, streaming, cancel, idempotency, authorization, shared credits, worker
- `src/lib/jarvis/contract/runtime.js` — additive session/run/job schemas
- `src/models/Jarvis*.js` — additive collections
- `src/app/api/jarvis/core/` — thin authenticated routes, hidden while the flag is off
- `scripts/jarvis-worker.mjs` — durable worker process

Shared auth, MCP registries, billing charge path, query, and chart systems are unchanged. MCP still uses `chargeCredits`. Jarvis reserves and settles against the same `McpCreditAccount` / `McpCreditLedger`.

## Worker

```
npm run jarvis:worker
```

Mongo is used when `MONGODB_URI` or `MONGODB_URI_DEV` is set. `JARVIS_CORE_STORE=memory` forces the fixture store. The process heartbeats leases, recovers expired leases, and reconciles orphaned credit reservations. It does not claim jobs while the feature flag is off.

Index ensure is dry-run by default:

```
npm run jarvis:core-indexes
npm run jarvis:core-indexes -- --apply
```

## Tests

```
npm run test:jarvis-core
npm run test:jarvis-contract
```

Parallel workers should follow `docs/JARVIS_CORE_CONTRACTS.md` for conversation, confirmation, event-stream, and dataset ownership.
```
