# Jarvis owner setup

Jarvis full platform stays off until the owner turns it on. This page is the setup checklist for `cursor/jarvis-full-platform`. It does not enable production by itself.

## Keep the feature off

Leave these unset, or set them explicitly off:

```
JARVIS_FULL_PLATFORM_ENABLED=false
JARVIS_UI_PREVIEW=0
```

`JARVIS_FULL_PLATFORM_ENABLED` defaults to false. While it is off:

- Core routes return unavailable.
- The worker process stays healthy and does not claim jobs.
- The signed-in Jarvis panel stays hidden unless `JARVIS_UI_PREVIEW=1`.

`JARVIS_UI_PREVIEW=1` is a local preview switch. It shows the panel without turning the production flag on. Do not set `JARVIS_UI_PREVIEW` in production.

`JARVIS_FIXTURE_TRANSPORT=1` forces the UI to use the fixture planner. Leave it unset for the live planner.

Isolated fixture stores:

```
JARVIS_CORE_STORE=memory
JARVIS_FIXTURE_MODE=1
```

Those switches are for disposable tests only. They must not be used with real user data or a live paid provider. If Mongo or the model key is missing and fixture mode is off, Jarvis fails clearly instead of opening an implicit unlimited memory account.

## Turn the feature on

Only after review:

```
JARVIS_FULL_PLATFORM_ENABLED=true
```

Accepted on values are `1`, `true`, `yes`, and `on`. The UI also turns on when this flag is on.

## Model keys

The planner and voice minting read a server-only key. Prefer:

```
JARVIS_LLM_API_KEY=
```

`OPENAI_API_KEY` is the fallback when `JARVIS_LLM_API_KEY` is empty. Never put either value in a `NEXT_PUBLIC_*` variable.

Optional model settings:

| Variable | Default |
|---|---|
| `JARVIS_PLANNER_MODEL` or `JARVIS_LLM_MODEL` | `gpt-4.1` |
| `JARVIS_LLM_BASE_URL` | unset, OpenAI default |
| `JARVIS_LLM_DISABLED=1` | forces the fixture provider even if a key is present |

Without a key, or with `JARVIS_LLM_DISABLED=1`, the planner uses the fixture provider. That is enough for local contract tests. It is not a live model.

## Voice keys

Voice uses the same server key as the planner. With no key, voice returns `voice_not_configured` and text fallback stays available.

Optional voice models:

| Variable | Default |
|---|---|
| `JARVIS_REALTIME_MODEL` | `gpt-realtime-2.1` |
| `JARVIS_TRANSCRIBE_MODEL` | `gpt-live-transcribe` |
| `JARVIS_TTS_MODEL` | `gpt-4o-mini-tts` |

A live microphone check still needs a browser. This repository's automated tests cover text fallback, duplicate transcripts, and panel layout only.

## Mongo

Jarvis durable state uses the app Mongo connection.

- Local and development: `MONGODB_URI_DEV`
- Production: `MONGODB_URI`

`NODE_ENV=production` selects the production target, so a production build still needs `MONGODB_URI`. For a local production build against the dev database:

```
MONGODB_URI="$MONGODB_URI_DEV" npm run build
```

The production build script already uses a 6144 MB heap.

`JARVIS_CORE_STORE=memory` forces the core worker onto the in-memory store. `JARVIS_WORKSPACE_STORE=memory` forces workspace storage onto memory. Preview actors that are not 24-hex user ids also use memory.

## Worker

```
npm run jarvis:worker
```

The worker heartbeats leases, recovers expired leases, and reconciles orphaned credit reservations. It does not claim jobs while `JARVIS_FULL_PLATFORM_ENABLED` is off. When the flag is on, the same process also evaluates due durable watches against the shared live tape and writes inbox notifications once per source trade and threshold.

Index ensure is a dry run unless `--apply` is passed:

```
npm run jarvis:core-indexes
npm run jarvis:core-indexes -- --apply
```

## Metering

Jarvis reserves and settles against the existing `McpCreditAccount` and `McpCreditLedger`. There is no separate Jarvis balance.

- Core owns reserve and settle for Jarvis runs.
- The Jarvis historical path skips the second MCP charge when `meteredByCore` is true.
- The existing MCP path still uses `chargeCredits`.

A signed-in user needs an MCP credit account. Exhausted credits return `budget_exhausted` or `CREDITS_EXHAUSTED`. They do not go negative.

## Wake-word assets

Optional "Hey Jarvis" uses self-hosted LiveKit WakeWord assets. `npm install` and `npm run build` already run:

```
npm run sync:jarvis-wakeword
```

That copies onnxruntime WASM into `public/jarvis/wakeword` and downloads `hey_jarvis.onnx` from the LiveKit v2.2.0 release. The model SHA-256 must be:

```
8b554c50809888ac14f67fa21acc3bd85e58f5678ee4f2be5d0041f9a2e62843
```

If the checksum does not match, the sync fails and the old file is not trusted. The browser loads these files from the app, not from a CDN.

## Checks that do not need live credentials

```
npm run test:jarvis-contract
npm run test:jarvis-core
npm run test:jarvis-data
npm run test:jarvis-platform
npm run test:jarvis-workspace
npm run test:jarvis-terminals
npm run test:jarvis-ui
npm run test:jarvis-qa
npm run jarvis:parity-gate
```

## Checks that still need a live key, mic, or paid service

These stay pending until the owner runs them:

| Check | Command or action |
|---|---|
| Live planner model | Set `JARVIS_LLM_API_KEY` or `OPENAI_API_KEY`, enable preview, and send a text turn |
| Live voice | Same key, then allow the microphone in the browser |
| Hey Jarvis wake word | Browser with synced wake-word assets and a microphone |
| MCP eval | `LYCHEE_MCP_TOKEN=... npm run jarvis:eval` against a running MCP server |
| Paid lake pull | Configure Athena env and run a historical pull the owner intends to pay for |

Do not treat a pending live check as a pass.
