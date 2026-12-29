function normalizeText(text) {
  return String(text || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * Final transcripts submit once. Partial segments never submit.
 * Replayed segment IDs and identical finalized text for the same turn are ignored.
 */
export function createTranscriptGate() {
  const seenSegments = new Set();
  const seenTurns = new Set();
  const submitted = [];

  function keyFor({ segmentId, turnId, text }) {
    if (segmentId) return `seg:${segmentId}`;
    return `turn:${turnId || "none"}:${normalizeText(text)}`;
  }

  return {
    consider(input = {}) {
      const text = String(input.text || "").trim();
      const isFinal = input.isFinal !== false && input.partial !== true;
      if (!text) {
        return { submit: false, reason: "empty" };
      }
      if (!isFinal) {
        return { submit: false, reason: "partial" };
      }
      const segmentKey = keyFor(input);
      if (seenSegments.has(segmentKey)) {
        return { submit: false, reason: "duplicate_segment" };
      }
      const turnKey = `${input.turnId || ""}:${normalizeText(text)}`;
      if (input.turnId && seenTurns.has(turnKey)) {
        return { submit: false, reason: "duplicate_turn_text" };
      }
      seenSegments.add(segmentKey);
      if (input.turnId) seenTurns.add(turnKey);
      const record = {
        text,
        segmentId: input.segmentId || null,
        turnId: input.turnId || null,
        source: input.source || "voice",
      };
      submitted.push(record);
      return { submit: true, reason: "accepted", record };
    },
    submittedCount() {
      return submitted.length;
    },
    submitted() {
      return submitted.slice();
    },
  };
}

export function createSubmitLog() {
  const keys = new Set();
  const turns = [];
  return {
    accept(idempotencyKey, payload) {
      const key = String(idempotencyKey || "");
      if (!key) return { accepted: false, reason: "missing_key" };
      if (keys.has(key)) return { accepted: false, reason: "duplicate" };
      keys.add(key);
      turns.push(payload);
      return { accepted: true, reason: "accepted" };
    },
    count() {
      return turns.length;
    },
    all() {
      return turns.slice();
    },
  };
}
