/**
 * Additive document revision for workspace projects.
 * Legacy documents without `document_revision` read as revision 1.
 */

export function readDocumentRevision(doc) {
  const n = Number(doc?.document_revision);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

export function revisionFilter(expectedRevision) {
  const expected = Number(expectedRevision);
  if (!Number.isFinite(expected) || expected < 1) {
    return { document_revision: expected };
  }
  if (expected === 1) {
    return {
      $or: [
        { document_revision: 1 },
        { document_revision: { $exists: false } },
        { document_revision: null },
      ],
    };
  }
  return { document_revision: expected };
}

export function nextDocumentRevision(current) {
  return readDocumentRevision({ document_revision: current }) + 1;
}

/** Attach the revision a client must send back. Legacy documents without the field read as 1. */
export function withDocumentRevision(doc) {
  if (!doc || typeof doc !== "object") return doc;
  return { ...doc, document_revision: readDocumentRevision(doc) };
}

export function expectedRevisionOf(body) {
  const raw = body?.expected_revision ?? body?.document_revision;
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Editing saves must name the revision they loaded. A missing or stale revision conflicts. */
export function editingRevisionConflict(editing, expectedRevision, currentRevision) {
  if (!editing) return false;
  return expectedRevision == null || Number(expectedRevision) !== Number(currentRevision);
}
