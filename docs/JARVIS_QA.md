# Jarvis QA coverage

Status: integrated QA on `cursor/jarvis-full-platform`. A section 13 gate passes only after its local story ran on real executors. Gates that still need a live key, microphone, paid pull, or an unavailable product feature stay pending.

## Commands

```
npm run test:jarvis-qa
npm run jarvis:qa-coverage
```

Machine-readable report: [`docs/JARVIS_QA_COVERAGE.json`](./JARVIS_QA_COVERAGE.json).

## Section 13 gates

| Gate | Status | Why |
|---|---|---|
| 1 Live sports | pending | Local fixture attach, shared dataset, and durable watch create ran. Live sports search against a current fixture catalog still needs a live feed. Command: `JARVIS_UI_PREVIEW=1 npm run dev`, then search a real game, attach the live feed, and confirm the shared dataset and watch. |
| 2 Weather calibration | pass | Fixture sample, Brier, sheet, and chart used eligible pre-cutoff rows. 4/5 scored, mean Brier 0.090625. |
| 3 Full history CSV | pass | Fixture export kept 5001 rows, denied the other actor, did not recharge continuation, and escaped a formula cell. |
| 4 Chart exhaustiveness | pass | All 19 chart types were created from real rows, styled, resized, and undone. Empty sheets did not fall back to sample data. The full option matrix is also covered by `npm run test:jarvis-workspace`. |
| 5 Sheet and workspace | pass | Formula, filter, sort, revision conflict, CSV export, and live attach/stop ran on fixture rows and an injected snapshot. |
| 6 Every terminal | pass | War Room, markets, holders, compare, and social signals applied with readback. Rain radar and Centaur stayed unavailable. |
| 7 Voice and UX | pending | Text fallback, duplicate transcript, and panel layout ran. Live microphone, barge-in, and Hey Jarvis still need a browser. Command: `JARVIS_UI_PREVIEW=1 npm run dev`. |
| 8 Async worker/alerts | pending | Worker lease recovery ran locally. Durable watch evaluation is covered by the live-alert fixture suite; a live worker against a real sports feed is still pending. Command: `JARVIS_CORE_STORE=memory npm run jarvis:worker`. |
| 9 Metering/security | pass | Credits refused an overdraw. Forged ids, injection, and unauthorized export were denied. Signed-out MCP stayed denied. CSV formula cells were neutralized. |
| 10 Publish/export | pass | Preview, confirmation, unpublish, and export ran on the memory store. No live public publish was attempted. Custom domain stayed unavailable. X replies stayed paused. |
| 11 End-to-end stories | pending | Gates 1, 7, and 8 are still pending, so family stories are not marked complete. Command: `npm run test:jarvis-qa`. |

## Security and product checks

| Case | Status |
|---|---|
| Forged extra identity fields rejected by published schemas | pass |
| Prompt-injection strings kept as command `args` data | pass |
| Schema parse is not authorization | pass |
| Runtime forged user id | pass |
| Runtime forged project id | pass |
| Runtime prompt injection treated as data | pass |
| Runtime unauthorized export | pass |
| Signed-out MCP docs denied | pass |
| Project lookup scoped to session user | pass |
| CSV formula neutralization on sheet export | pass |

## Still pending outside the local gates

- Live planner and voice need `JARVIS_LLM_API_KEY` or `OPENAI_API_KEY`.
- Live microphone and Hey Jarvis need a browser.
- `npm run jarvis:eval` needs `LYCHEE_MCP_TOKEN` and a running MCP server.
- Paid Athena pulls were not run.

## Baseline failures recorded separately

The QA baseline file still records the earlier checkpoint failures. Those rows are not section 13 results. Current build and lint results belong in `docs/JARVIS_IMPLEMENTATION.md`.
