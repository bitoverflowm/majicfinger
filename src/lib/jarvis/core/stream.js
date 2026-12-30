/**
 * Server-side event stream for a run. Ownership is rechecked on every read.
 * Late events from a canceled generation are omitted by the caller.
 */
export function createRunStreamer({ events, runs }) {
  async function *streamRun({ actor, runId, afterCursor, signal }) {
    await runs.get({ actor, runId });
    let cursor = afterCursor;
    while (!signal?.aborted) {
      const batch = await events.listForActor({ actor, runId, afterCursor: cursor });
      for (const event of batch) {
        cursor = event.cursor;
        yield event;
      }
      const run = await runs.get({ actor, runId });
      if (
        ["completed", "failed", "canceled", "budget_exhausted", "needs_confirmation", "needs_clarification"].includes(
          run.status,
        ) &&
        batch.length === 0
      ) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  function toSse(event) {
    return `id: ${event.cursor}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  }

  return { streamRun, toSse };
}
