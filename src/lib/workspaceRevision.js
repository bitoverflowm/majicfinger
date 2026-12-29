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
