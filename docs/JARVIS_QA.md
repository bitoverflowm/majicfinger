# Jarvis QA coverage (workstream 6)

Status: checkpoint QA against architecture contract `1.0.0` on `cursor/jarvis-full-platform` at `c9cfbe27`. This branch owns tests and the coverage harness only. Product behavior is unchanged.

Unimplemented Jarvis capabilities are **pending**. They are not marked pass.

## Commands

```
npm run test:jarvis-qa
npm run jarvis:qa-coverage
```

Machine-readable report: [`docs/JARVIS_QA_COVERAGE.json`](./JARVIS_QA_COVERAGE.json).

## Checkpoint QA results

Recorded with Node `v24.24.0` after `npm install --legacy-peer-deps`.

| Suite | Result |
|---|---|
| `npm run test:jarvis-contract` | PASS 7/7 |
| `npm run test:jarvis-qa` node tests | PASS 23/23 |
| Coverage harness honesty | PASS 18 / FAIL 0 / PENDING 98 |

The 23 passing node tests check fixture oracles, schema security, product regressions, and that gates stay pending. A passing honesty test is not a passing section 13 gate.

### Section 13 gates

| Gate | Status | Why |
|---|---|---|
| 1 Live sports | pending | Required research/live/chart/alert executors are not wired |
| 2 Weather calibration | pending | `data.sample` / `data.aggregate` / sheet / chart executors are not wired. Fixture oracle is 4/5 scored, mean Brier 0.090625 |
| 3 Full history CSV | pending | Materialize/export executors are not wired. Fixture has 5001 rows, above the 5k sheet cap |
| 4 Chart exhaustiveness | pending | Chart executors are not wired |
| 5 Sheet and workspace | pending | Workspace/sheet executors are not wired |
| 6 Every terminal | pending | Terminal/map executors are not wired. Rain radar remains unavailable in the product inventory |
| 7 Voice and UX | pending | No Playwright/mic harness on this checkpoint; voice capabilities are unwired |
| 8 Async worker/alerts | pending | Watch/alert executors are not wired |
| 9 Metering/security | pending | Runtime denial for forged ids and unauthorized export needs executors |
| 10 Publish/export | pending | Publish/export executors are not wired. No live publish was attempted |
| 11 End-to-end stories | pending | Family capabilities remain contract-only / unimplemented |

### Security cases

| Case | Status |
|---|---|
| Forged extra identity fields rejected by published schemas | pass |
| Prompt-injection strings kept as command `args` data | pass |
| Schema parse is not authorization | pass |
| Runtime forged user id | pending |
| Runtime forged project id | pending |
| Runtime prompt injection treated as data | pending |
| Runtime unauthorized export | pending |
| Signed-out MCP docs denied | pass |
| Project lookup scoped to session user | pass |
| CSV formula neutralization on current sheet export | pending |

### Product honesty checks that passed

- `JARVIS_FULL_PLATFORM_ENABLED` defaults false
- Inventory marks no Jarvis capability implemented
- Rain overlay unavailable; `emptyOverlaySelection()` enables none
- X Jarvis auto-replies paused by default
- Dashboard and publish handlers bind to `sessionUserId`

## Baseline failures recorded separately

These were already documented on the integration branch in `docs/JARVIS_IMPLEMENTATION.md`. They are not QA gate results.

| Command | Result | Kind |
|---|---|---|
| `npm ci` | FAIL | pre-existing lockfile/peer resolution |
| `npm run lint` | FAIL | pre-existing missing ESLint config |
| `npm run test:workspace` | FAIL | pre-existing War Room geography assertion |
| `npm run jarvis:eval` | FAIL | environment: no `LYCHEE_MCP_TOKEN` / local MCP |
| `npm run build` | FAIL | environment: heap OOM |
| `NODE_OPTIONS=--max-old-space-size=6144 npm run build` | FAIL | pre-existing cohort-chart type error |

## Out of scope for this QA pass

No production data, live publishes, paid pulls, or X posts. Live credential smokes remain pending.
