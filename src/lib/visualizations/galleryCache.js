import snapshots from "./gallery-cache/snapshots.json";
import drafts from "./gallery-cache/drafts.json";
import { GALLERY_SHEETS } from "./galleryFixtures.js";

const PUBLIC_BUILD = process.env.NODE_ENV === "production";

export function gallerySnapshots() {
  return snapshots;
}

export function galleryDrafts() {
  return drafts;
}

function draftVisible(draft) {
  if (!draft) return false;
  if (!PUBLIC_BUILD) return true;
  return draft.approved === true || draft.status === "approved";
}

export function galleryAssetState(entryId) {
  const asset = snapshots?.assets?.[entryId] || null;
  const draft = drafts?.drafts?.[entryId] || null;
  const snapshotHash = asset?.snapshotHash || snapshots?.snapshotHash || "";
  const configHash = asset?.configHash || "";
  const stale = Boolean(
    draft &&
      ((snapshotHash && draft.snapshotHash && draft.snapshotHash !== snapshotHash) ||
        (configHash && draft.configHash && draft.configHash !== configHash)),
  );
  const visible = draftVisible(draft);
  return {
    kind: asset?.kind || "illustrative",
    reason: asset?.reason || "",
    provenance: asset?.provenance || null,
    snapshotHash,
    configHash,
    config: asset?.config || null,
    approved: Boolean(asset?.approved && draft?.approved),
    draft: !visible
      ? { status: draft ? "unapproved" : "missing" }
      : draft
        ? { ...draft, status: stale ? "stale" : draft.status || "draft" }
        : { status: "missing" },
  };
}

export function galleryResolvedSheet(entry, fallbackSheet) {
  const key = entry?.sheetKey;
  if (key && snapshots?.sheets?.[key]) return snapshots.sheets[key];
  if (entry?.registryKey && snapshots?.sheets?.[entry.registryKey]) return snapshots.sheets[entry.registryKey];
  return fallbackSheet || (key ? GALLERY_SHEETS[key] : null);
}

export function galleryPublishPair(entryId) {
  const state = galleryAssetState(entryId);
  if (!state.approved || state.draft?.status !== "approved") return null;
  if (state.draft.snapshotHash && state.snapshotHash && state.draft.snapshotHash !== state.snapshotHash) return null;
  if (state.draft.configHash && state.configHash && state.draft.configHash !== state.configHash) return null;
  return { snapshotHash: state.snapshotHash, configHash: state.configHash, draft: state.draft };
}
