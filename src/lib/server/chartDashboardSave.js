/**
 * Shared ChartDashboard write path used by PUT /api/chart-dashboards/[id]
 * and Jarvis free-text commands. Layout, theme, and publish fields stay on
 * that document. Stale expected revisions conflict instead of overwriting.
 */

import {
  nextDocumentRevision,
  readDocumentRevision,
  revisionFilter,
  withDocumentRevision,
} from "@/lib/workspaceRevision";

function asPlain(doc) {
  if (!doc) return null;
  return typeof doc.toObject === "function" ? doc.toObject() : doc;
}

async function readOne(Model, id) {
  const query = Model.findOne({ _id: id });
  const doc = query && typeof query.lean === "function" ? await query.lean() : await query;
  return asPlain(doc);
}

export async function writeChartDashboard(Model, { id, userId, $set = {}, $unset = null, expectedRevision = null }) {
  const current = await readOne(Model, id);
  if (!current) return { ok: false, status: 404, message: "Dashboard not found" };
  if (String(current.user_id) !== String(userId)) {
    return { ok: false, status: 403, message: "Forbidden" };
  }
  const currentRevision = readDocumentRevision(current);
  if (expectedRevision != null && Number(expectedRevision) !== currentRevision) {
    return {
      ok: false,
      status: 409,
      message: "Chart dashboard revision conflict",
      document_revision: currentRevision,
    };
  }

  const filter = { _id: current._id, user_id: current.user_id };
  if (expectedRevision != null) Object.assign(filter, revisionFilter(currentRevision));
  const update = {
    $set: {
      ...$set,
      document_revision: nextDocumentRevision(currentRevision),
      last_edited_date: $set.last_edited_date || new Date(),
    },
  };
  if ($unset && Object.keys($unset).length) update.$unset = $unset;

  const updated = asPlain(await Model.findOneAndUpdate(filter, update, { new: true, runValidators: true }));
  if (!updated) {
    const latest = await readOne(Model, id);
    return {
      ok: false,
      status: latest ? 409 : 404,
      message: latest ? "Chart dashboard revision conflict" : "Dashboard not found",
      document_revision: readDocumentRevision(latest),
    };
  }
  return { ok: true, status: 200, data: withDocumentRevision(updated) };
}
