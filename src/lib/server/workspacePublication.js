import crypto from "crypto";
import dbConnect from "@/lib/dbConnect";
import User from "@/models/Users";
import WorkspaceDashboard from "@/models/WorkspaceDashboards";
import WorkspacePublication from "@/models/WorkspacePublications";
import { PUBLISH_IMAGE_DATA_URL } from "@/lib/workspacePublish";

/** Fields on a publication anyone may read. Images and the password stay server-side. */
export const PUBLICATION_PUBLIC_FIELDS =
  "project_id user_id slug published published_at first_published_at mode visibility tabs title description seo_title seo_description keywords labels category og_at header_at password_on snapshot_at updatedAt";

/** Tab fields a published page needs. Anything else a tab carries stays private. */
const TAB_FIELDS = ["id", "name", "blank", "terminal", "terminalSubject", "terminalLayout", "margins"];

/** Keys that could hold a credential, wherever they sit in a block. */
const SECRET_KEY = /(api[_-]?key|secret|token|password|passphrase|authorization|credential|cookie|private[_-]?key|bearer)/i;

function scrubSecrets(value, depth = 0) {
  if (depth > 12 || value == null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => scrubSecrets(item, depth + 1));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) continue;
    out[key] = scrubSecrets(item, depth + 1);
  }
  return out;
}

function publicTab(tab) {
  const out = {};
  for (const key of TAB_FIELDS) if (tab?.[key] !== undefined) out[key] = tab[key];
  return out;
}

/**
 * The part of a project a published page shows: only the tabs it lists, in the project's order,
 * their blocks without anything that looks like a credential, and the tables those blocks use.
 */
export function publishedContent(doc, tabIds) {
  const wanted = new Set((tabIds || []).map(String));
  const allTabs = Array.isArray(doc?.tabs) ? doc.tabs : [];
  const tabs = allTabs.filter((tab) => wanted.has(String(tab?.id))).map(publicTab);
  const blocks = {};
  const blockById = new Set();
  for (const tab of tabs) {
    const list = Array.isArray(doc?.blocks?.[tab.id]) ? doc.blocks[tab.id] : [];
    blocks[tab.id] = list.map((block) => scrubSecrets(block));
    for (const block of list) {
      if (block?.id) blockById.add(String(block.id));
      if (block?.tableId) blockById.add(String(block.tableId));
    }
  }
  const tables = (Array.isArray(doc?.tables) ? doc.tables : []).filter((table) => table?.id && blockById.has(String(table.id))).map((table) => scrubSecrets(table));
  const active = tabs.find((tab) => tab.id === doc?.active_tab_id)?.id || tabs[0]?.id || "";
  const revision = Number(doc?.document_revision);
  return {
    name: String(doc?.name || "").trim() || "Untitled",
    tabs,
    blocks,
    tables,
    active_tab_id: active,
    ...(Number.isFinite(revision) && revision > 0 ? { revision } : {}),
  };
}

export { hashPublishPassword, verifyPublishPassword } from "@/lib/publishPassword";

export function unlockCookieName(publicationId) {
  return `lychee_pub_${String(publicationId)}`;
}

/** Changing the password changes the token, so earlier unlocks stop working. */
export function unlockToken(publicationId, passwordHash) {
  const secret = process.env.TOKEN_SECRET || "lychee-publish";
  return crypto.createHmac("sha256", secret).update(`${publicationId}:${String(passwordHash || "").slice(-24)}`).digest("hex");
}

export function unlockMatches(publicationId, passwordHash, cookieValue) {
  const want = Buffer.from(unlockToken(publicationId, passwordHash));
  const given = Buffer.from(String(cookieValue || ""));
  return want.length === given.length && crypto.timingSafeEqual(want, given);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The account behind a handle. Exact match first; handles are typed in any case. */
export async function userByHandle(handle) {
  const name = String(handle || "").trim();
  if (!name || name.length > 64) return null;
  await dbConnect();
  const fields = "_id user_name profile_pic";
  return (
    (await User.findOne({ user_name: name }).select(fields).lean()) ||
    (await User.findOne({ user_name: new RegExp(`^${escapeRegex(name)}$`, "i") }).select(fields).lean())
  );
}

/**
 * The published project at `/<handle>/<slug>`, or null. `select` adds private fields
 * (`+password_hash`, `+snapshot`, an image) for the routes that need them.
 */
export async function resolvePublication(handle, slug, { select = "" } = {}) {
  const user = await userByHandle(handle);
  if (!user?._id) return null;
  const query = WorkspacePublication.findOne({ user_id: String(user._id), slug: String(slug || "").toLowerCase(), published: true }).select(
    `${PUBLICATION_PUBLIC_FIELDS}${select ? ` ${select}` : ""}`,
  );
  const publication = await query.lean();
  if (!publication) return null;
  return { user, publication };
}

function projectDocument(row) {
  if (!row) return null;
  return {
    name: row.name,
    document_revision: row.document_revision,
    active_tab_id: row.active_tab_id,
    tabs: row.tabs,
    blocks: row.blocks,
    tables: row.tables,
  };
}

function snapshotIsComplete(snapshot) {
  return Boolean(snapshot && Array.isArray(snapshot.tabs) && snapshot.blocks && typeof snapshot.blocks === "object");
}

function approvedTabIds(publication, content) {
  const listed = Array.isArray(publication?.tabs) ? publication.tabs.map(String).filter(Boolean) : [];
  if (listed.length) return listed;
  return (content?.tabs || []).map((tab) => String(tab?.id || "")).filter(Boolean);
}

function pinApproved(content, publication) {
  if (!content) return null;
  const wanted = new Set(approvedTabIds(publication, content));
  const tabs = (content.tabs || []).filter((tab) => wanted.has(String(tab?.id)));
  const blocks = {};
  for (const tab of tabs) blocks[tab.id] = Array.isArray(content.blocks?.[tab.id]) ? content.blocks[tab.id] : [];
  const used = new Set();
  for (const list of Object.values(blocks)) {
    for (const block of list) {
      if (block?.id) used.add(String(block.id));
      if (block?.tableId) used.add(String(block.tableId));
    }
  }
  const tables = (content.tables || []).filter((table) => table?.id && used.has(String(table.id)));
  const active = tabs.find((tab) => tab.id === content.active_tab_id)?.id || tabs[0]?.id || "";
  return { ...content, tabs, blocks, tables, active_tab_id: active };
}

function textId(value) {
  return String(value || "").trim();
}

function stableValue(value) {
  if (value == null || typeof value !== "object") return value ?? null;
  if (Array.isArray(value)) return value.map((item) => stableValue(item));
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (key === "rows" || key === "records" || key === "cells" || key === "rowCount") continue;
    out[key] = stableValue(value[key]);
  }
  return out;
}

/** Approved source, feed, dataset, and query. Row payloads are not identity. */
export function approvedFeedIdentity(block, table) {
  const query = block?.query || table?.query || null;
  const pull = block?.pull || query?.pull || null;
  return {
    source: textId(block?.source),
    datasetId: textId(block?.datasetId || table?.datasetId),
    integrationId: textId(
      block?.integrationId ||
        block?.provenance?.integrationId ||
        table?.integrationId ||
        table?.provenance?.integrationId ||
        query?.integrationId,
    ),
    lake: textId(pull?.lake || block?.provenance?.lake || query?.athena?.lake),
    table: textId(block?.table || pull?.table || block?.provenance?.table || query?.tableId || query?.table),
    ticker: textId(pull?.ticker || query?.pull?.ticker),
    query: stableValue(block?.query || null),
    tableQuery: stableValue(table?.query || null),
  };
}

function isApprovedLiveFeed(identity) {
  return Boolean(
    identity?.integrationId ||
      identity?.datasetId ||
      identity?.ticker ||
      identity?.source === "integration" ||
      identity?.source === "integration-run",
  );
}

function sameApprovedFeed(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function blockForTable(content, tableId) {
  const wanted = String(tableId || "");
  if (!wanted) return null;
  for (const list of Object.values(content?.blocks || {})) {
    const sheets = (list || []).filter((block) => block?.type === "sheet" || !block?.type);
    const found =
      sheets.find((block) => String(block?.tableId || "") === wanted || String(block?.id || "") === wanted) ||
      (list || []).find((block) => String(block?.tableId || "") === wanted);
    if (found) return found;
  }
  return null;
}

function projectRevisionBehindPin(pinned, project) {
  const pin = Number(pinned?.revision);
  const live = Number(project?.document_revision);
  return Number.isFinite(pin) && pin > 0 && Number.isFinite(live) && live > 0 && live < pin;
}

/**
 * Live pages keep the approved layout and refresh only the same approved feed.
 * A rebound dataset, query, or source keeps the pinned rows. Local cells stay pinned.
 */
export function overlayLiveFeeds(pinned, project, publication) {
  if (!pinned || !project) return pinned;
  if (projectRevisionBehindPin(pinned, project)) return pinned;
  const live = publishedContent(projectDocument(project), approvedTabIds(publication, pinned));
  const liveTables = new Map((live.tables || []).map((table) => [String(table.id), table]));
  const pinnedTables = new Map((pinned.tables || []).map((table) => [String(table.id), table]));
  const liveTablesByBlock = live;
  const tables = (pinned.tables || []).map((table) => {
    const fresh = liveTables.get(String(table.id));
    if (!fresh) return table;
    const pinnedBlock = blockForTable(pinned, table.id);
    const freshBlock = blockForTable(liveTablesByBlock, table.id);
    const approved = approvedFeedIdentity(pinnedBlock, table);
    const current = approvedFeedIdentity(freshBlock, fresh);
    if (!isApprovedLiveFeed(approved) || !sameApprovedFeed(approved, current)) return table;
    const next = { ...table };
    if (Array.isArray(fresh.rows)) next.rows = fresh.rows;
    if (Array.isArray(fresh.records)) next.records = fresh.records;
    return next;
  });
  const blocks = {};
  for (const [tabId, list] of Object.entries(pinned.blocks || {})) {
    const liveList = Array.isArray(live.blocks?.[tabId]) ? live.blocks[tabId] : [];
    blocks[tabId] = (list || []).map((block) => {
      const fresh = liveList.find((item) => item?.id === block?.id);
      if (!fresh) return block;
      const table = pinnedTables.get(String(block?.tableId || ""));
      const freshTable = liveTables.get(String(block?.tableId || fresh?.tableId || ""));
      const approved = approvedFeedIdentity(block, table);
      const current = approvedFeedIdentity(fresh, freshTable);
      if (!isApprovedLiveFeed(approved) || !sameApprovedFeed(approved, current)) return block;
      const next = { ...block };
      if (Array.isArray(fresh.records)) next.records = fresh.records;
      if (fresh.rowCount != null) next.rowCount = fresh.rowCount;
      return next;
    });
  }
  return { ...pinned, tables, blocks };
}

/**
 * Snapshot pages return the pinned copy. Live pages keep that pin for layout,
 * tabs, and bindings, then refresh approved live feeds. Legacy live rows with
 * no snapshot still resolve from the approved tab list so old links keep working.
 */
export function resolvePublicationView({ publication, snapshot, project }) {
  const mode = publication?.mode === "snapshot" ? "snapshot" : "live";
  const pinned = snapshotIsComplete(snapshot) ? pinApproved(snapshot, publication) : null;
  if (mode === "snapshot") {
    if (!pinned) return null;
    return { ...pinned, updatedAt: publication.snapshot_at || publication.published_at };
  }
  if (pinned) {
    const refreshed = overlayLiveFeeds(pinned, project, publication);
    return { ...refreshed, updatedAt: project?.updatedAt || publication.snapshot_at || publication.published_at };
  }
  if (!project) return null;
  const legacy = pinApproved(publishedContent(projectDocument(project), publication.tabs || []), publication);
  if (!legacy?.tabs?.length) return null;
  return { ...legacy, updatedAt: project.updatedAt || publication.published_at };
}

/** What the page shows. Snapshot stays frozen. Live keeps the approved pin and refreshes approved feeds. */
export async function publicationContent(publication) {
  const row = publication.snapshot !== undefined
    ? publication
    : await WorkspacePublication.findById(publication._id).select("+snapshot").lean();
  if (!row) return null;
  const needsProject = row.mode !== "snapshot" || !snapshotIsComplete(row.snapshot);
  let project = null;
  if (needsProject && row.project_id) {
    try {
      await dbConnect();
      project = await WorkspaceDashboard.findOne({ _id: row.project_id, user_id: row.user_id }).lean();
    } catch {
      project = null;
    }
  }
  return resolvePublicationView({ publication: row, snapshot: row.snapshot, project });
}

/** A stored image data URL as `{ type, body }`, or null. */
export function imageFromDataUrl(dataUrl) {
  const match = PUBLISH_IMAGE_DATA_URL.exec(String(dataUrl || ""));
  return match ? { type: `image/${match[1]}`, body: Buffer.from(match[2], "base64") } : null;
}
