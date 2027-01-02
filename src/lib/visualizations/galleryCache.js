import snapshots from "./gallery-cache/snapshots.json";
import drafts from "./gallery-cache/drafts.json";
import { GALLERY_SHEETS } from "./galleryFixtures.js";

export function gallerySnapshots() {
  return snapshots;
}

export function galleryDrafts() {
  return drafts;
}

export function galleryAssetState(entryId) {
  const asset = snapshots?.assets?.[entryId] || null;
  const draft = drafts?.drafts?.[entryId] || null;
  const snapshotHash = asset?.snapshotHash || snapshots?.snapshotHash || "";
  const stale = Boolean(draft && snapshotHash && draft.snapshotHash && draft.snapshotHash !== snapshotHash);
  return {
    kind: asset?.kind || "illustrative",
    reason: asset?.reason || "",
    provenance: asset?.provenance || null,
    snapshotHash,
    draft: draft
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
