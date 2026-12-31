import { createHash, randomBytes } from "node:crypto";
import dbConnect from "@/lib/dbConnect";
import { randomToken } from "@/lib/mcp/crypto";
import McpHistoricalCursor from "@/models/McpHistoricalCursor";
import JarvisDatasetRef from "@/models/JarvisDatasetRef";
import JarvisExportArtifact from "@/models/JarvisExportArtifact";
import { blobBackend, clearJarvisBlobs, deleteBlob, getBlob, putBlob } from "./blobStore.js";
import { schemaFromRows } from "./missing.js";

export const ROW_CHUNK_SIZE = 500;
const CURSOR_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function storedQuery(value) {
  if (value == null || value === "") return "";
  if (typeof value === "string") return value.slice(0, 4000);
  try {
    return JSON.stringify(value).slice(0, 4000);
  } catch {
    return "";
  }
}

function publicRef(doc) {
  if (!doc) return null;
  const record = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete record._id;
  delete record.__v;
  delete record.rows;
  return record;
}

function chunkKey(datasetId, revision, index) {
  return `jarvis-data/${datasetId}/r${revision}/chunk-${index}.json`;
}

function exportKey(exportId) {
  return `jarvis-data/exports/${exportId}`;
}

export function createDatasetStore() {
  return getSharedDatasetStore();
}

let sharedStore = null;

export function getSharedDatasetStore() {
  if (!sharedStore) sharedStore = buildStore();
  return sharedStore;
}

export function resetSharedDatasetStore() {
  sharedStore = buildStore();
}

function buildStore() {
  return {
    async put(record) {
      await dbConnect();
      const rows = Array.isArray(record.rows) ? record.rows : null;
      const requestedId = record.datasetId ? String(record.datasetId) : "";
      const existing = requestedId
        ? await JarvisDatasetRef.findOne({ datasetId: requestedId }).lean()
        : null;
      if (existing && String(existing.userId) !== String(record.userId)) {
        const err = new Error("Dataset belongs to another account.");
        err.code = "DATASET_DENIED";
        throw err;
      }
      if (
        existing &&
        record.expectedRevision != null &&
        Number(existing.revision) !== Number(record.expectedRevision)
      ) {
        const err = new Error("Dataset revision conflict.");
        err.code = "REVISION_CONFLICT";
        throw err;
      }
      const datasetId = existing ? existing.datasetId : requestedId || newDatasetId();
      const revision = record.revision ?? (existing ? existing.revision : 1);
      let storage = record.storage || { backend: blobBackend(), chunks: [] };
      let rowCount = record.rowCount ?? 0;
      let hash = record.hash || "";
      let schema = record.schema || [];

      if (!existing) {
        try {
          await JarvisDatasetRef.findOneAndUpdate(
            { datasetId, userId: String(record.userId) },
            {
              $setOnInsert: {
                datasetId,
                userId: String(record.userId),
                catalogId: record.catalogId || "",
                revision,
                schema,
                rowCount,
                hash,
                storage,
              },
            },
            { upsert: true, new: true, setDefaultsOnInsert: true },
          );
        } catch (err) {
          if (err?.code === 11000) {
            const denied = new Error("Dataset belongs to another account.");
            denied.code = "DATASET_DENIED";
            throw denied;
          }
          throw err;
        }
      }

      if (rows) {
        const written = await writeRowChunks(datasetId, revision, rows, record.storage);
        storage = written.storage;
        rowCount = written.rowCount;
        hash = written.hash;
        schema = record.schema || schemaFromRows(rows);
      }

      const payload = {
        datasetId,
        userId: String(record.userId),
        catalogId: record.catalogId || existing?.catalogId || "",
        revision,
        schema,
        rowCount,
        hash,
        query: storedQuery(record.query || existing?.query || ""),
        range: record.range ?? existing?.range ?? null,
        complete: Boolean(record.complete),
        incomplete: Boolean(record.incomplete),
        warnings: record.warnings || [],
        sources: record.sources || existing?.sources || [],
        markets: record.markets || existing?.markets || [],
        nextCursor: record.nextCursor || null,
        lastCursor: record.lastCursor || null,
        consumedCursors: record.consumedCursors || existing?.consumedCursors || [],
        cursorReplays: record.cursorReplays || existing?.cursorReplays || {},
        charge: record.charge || existing?.charge || null,
        storage,
        live: Boolean(record.live ?? existing?.live),
        liveStopped: Boolean(record.liveStopped ?? existing?.liveStopped),
        liveSource: record.liveSource ?? existing?.liveSource ?? null,
        sourceIdentity: record.sourceIdentity || existing?.sourceIdentity || "",
        provenance: record.provenance || existing?.provenance || null,
      };

      const saved = await JarvisDatasetRef.findOneAndUpdate(
        { datasetId, userId: String(record.userId) },
        { $set: payload },
        { new: true },
      ).lean();
      if (!saved || String(saved.userId) !== String(record.userId)) {
        const err = new Error("Dataset belongs to another account.");
        err.code = "DATASET_DENIED";
        throw err;
      }
      return publicRef(saved);
    },

    async get(datasetId) {
      await dbConnect();
      return publicRef(await JarvisDatasetRef.findOne({ datasetId: String(datasetId || "") }).lean());
    },

    async requireOwned(actor, datasetId) {
      const record = await this.get(datasetId);
      if (!record) return { ok: false, reason: "missing" };
      if (String(record.userId) !== String(actor?.userId || "")) return { ok: false, reason: "denied" };
      return { ok: true, record };
    },

    async findByCursor(actor, cursor) {
      await dbConnect();
      const token = String(cursor || "");
      if (!token) return null;
      return publicRef(
        await JarvisDatasetRef.findOne({
          userId: String(actor?.userId || ""),
          $or: [{ nextCursor: token }, { consumedCursors: token }],
        }).lean(),
      );
    },

    async appendRows(datasetId, incoming, actor) {
      const record = await this.get(datasetId);
      if (!record) throw new Error("Dataset not found.");
      if (actor && String(record.userId) !== String(actor.userId || "")) {
        const err = new Error("Dataset belongs to another account.");
        err.code = "DATASET_DENIED";
        throw err;
      }
      const identities = new Set();
      for await (const chunk of this.iterateRows(datasetId)) {
        for (const row of chunk) {
          const id = rowIdentity(row);
          if (id) identities.add(id);
        }
      }
      const fresh = [];
      for (const row of Array.isArray(incoming) ? incoming : []) {
        const id = rowIdentity(row);
        if (id && identities.has(id)) continue;
        if (id) identities.add(id);
        fresh.push(row);
      }
      if (!fresh.length) {
        return record;
      }

      const revision = (record.revision || 1) + 1;
      const storage = {
        backend: record.storage?.backend || blobBackend(),
        chunks: [...(record.storage?.chunks || [])],
      };
      let index = storage.chunks.length;
      for (let offset = 0; offset < fresh.length; offset += ROW_CHUNK_SIZE) {
        const slice = fresh.slice(offset, offset + ROW_CHUNK_SIZE);
        const key = chunkKey(datasetId, revision, index);
        const pointer = await putBlob(key, JSON.stringify({ rows: slice }));
        storage.chunks.push({ ...pointer, rowCount: slice.length });
        index += 1;
      }

      const schema = mergeSchema(record.schema, schemaFromRows(fresh));
      const rowCount = (record.rowCount || 0) + fresh.length;
      const hash = hashAppend(record.hash, fresh);
      return this.put({
        ...record,
        revision,
        storage,
        schema,
        rowCount,
        hash,
      });
    },

    async *iterateRows(datasetId) {
      const record = await this.get(datasetId);
      for (const chunk of record?.storage?.chunks || []) {
        const raw = await getBlob(chunk);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        yield Array.isArray(parsed.rows) ? parsed.rows : [];
      }
    },

    async readRows(datasetId, { limit = null, offset = 0 } = {}) {
      const rows = [];
      let skipped = 0;
      for await (const chunk of this.iterateRows(datasetId)) {
        for (const row of chunk) {
          if (skipped < offset) {
            skipped += 1;
            continue;
          }
          rows.push(row);
          if (limit != null && rows.length >= limit) return rows;
        }
      }
      return rows;
    },

    async readPreview(datasetId, limit = 25) {
      return this.readRows(datasetId, { limit });
    },

    async saveHistoricalCursor(userId, state) {
      await dbConnect();
      const token = `hist_${randomToken(18)}`;
      await McpHistoricalCursor.create({
        token,
        user_id: String(userId),
        state: JSON.parse(JSON.stringify(state)),
        expires_at: new Date(Date.now() + CURSOR_TTL_MS),
      });
      return token;
    },

    async loadHistoricalCursor(userId, token) {
      await dbConnect();
      const doc = await McpHistoricalCursor.findOne({
        token: String(token || ""),
        user_id: String(userId),
      }).lean();
      if (!doc || new Date(doc.expires_at).getTime() < Date.now()) return null;
      return structuredClone(doc.state);
    },

    async rememberCursor(datasetId, cursor, snapshot) {
      await dbConnect();
      await JarvisDatasetRef.updateOne(
        { datasetId: String(datasetId) },
        {
          $addToSet: { consumedCursors: String(cursor) },
          $set: { [`cursorReplays.${String(cursor)}`]: snapshot },
        },
      );
    },

    async readCursor(datasetId, cursor) {
      const record = await this.get(datasetId);
      return record?.cursorReplays?.[String(cursor)] || null;
    },

    async putExport(artifact, body) {
      await dbConnect();
      const exportId = artifact.exportId || newExportId();
      const pointer = await putBlob(exportKey(exportId), body, artifact.contentType || "text/plain");
      const saved = await JarvisExportArtifact.findOneAndUpdate(
        { exportId },
        {
          $set: {
            exportId,
            userId: String(artifact.userId),
            datasetId: artifact.datasetId,
            revision: artifact.revision || 1,
            format: artifact.format,
            rowCount: artifact.rowCount || 0,
            hash: artifact.hash || "",
            complete: Boolean(artifact.complete),
            incomplete: Boolean(artifact.incomplete),
            sheetPreviewCap: artifact.sheetPreviewCap || 5000,
            exceededSheetPreviewCap: Boolean(artifact.exceededSheetPreviewCap),
            contentType: artifact.contentType,
            storage: pointer,
            charged: Boolean(artifact.charged),
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();
      const meta = publicRef(saved);
      return { ...meta, body };
    },

    async getExport(exportId) {
      await dbConnect();
      const doc = await JarvisExportArtifact.findOne({ exportId: String(exportId || "") }).lean();
      if (!doc) return null;
      const body = await getBlob(doc.storage);
      return { ...publicRef(doc), body };
    },

    async list() {
      await dbConnect();
      const rows = await JarvisDatasetRef.find({}).lean();
      return rows.map(publicRef);
    },

    async clear() {
      await dbConnect();
      const refs = await JarvisDatasetRef.find({}).lean();
      for (const ref of refs) {
        for (const chunk of ref.storage?.chunks || []) await deleteBlob(chunk);
      }
      const exports = await JarvisExportArtifact.find({}).lean();
      for (const artifact of exports) await deleteBlob(artifact.storage);
      await JarvisDatasetRef.deleteMany({});
      await JarvisExportArtifact.deleteMany({});
      await McpHistoricalCursor.deleteMany({ token: { $regex: "^hist_" } });
      await clearJarvisBlobs();
    },
  };
}

async function writeRowChunks(datasetId, revision, rows, previousStorage) {
  if (previousStorage?.chunks?.length) {
    for (const chunk of previousStorage.chunks) await deleteBlob(chunk);
  }
  const storage = { backend: blobBackend(), chunks: [] };
  for (let offset = 0, index = 0; offset < rows.length; offset += ROW_CHUNK_SIZE, index += 1) {
    const slice = rows.slice(offset, offset + ROW_CHUNK_SIZE);
    const key = chunkKey(datasetId, revision, index);
    const pointer = await putBlob(key, JSON.stringify({ rows: slice }));
    storage.chunks.push({ ...pointer, rowCount: slice.length });
  }
  return { storage, rowCount: rows.length, hash: hashRows(rows) };
}

function mergeSchema(existing, incoming) {
  const out = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(out.map((col) => col.id));
  for (const col of incoming || []) {
    if (!col?.id || seen.has(col.id)) continue;
    seen.add(col.id);
    out.push(col);
  }
  return out;
}

function hashAppend(previousHash, rows) {
  const hash = createHash("sha256");
  if (previousHash) hash.update(previousHash);
  for (const row of Array.isArray(rows) ? rows : []) {
    hash.update(rowIdentity(row) || JSON.stringify(row));
    hash.update("\n");
  }
  return hash.digest("hex");
}

export function newDatasetId() {
  return `ds_${randomBytes(8).toString("hex")}`;
}

export function newExportId() {
  return `ex_${randomBytes(8).toString("hex")}`;
}

export function rowIdentity(row) {
  if (!row || typeof row !== "object") return null;
  if (row.venue === "kalshi" && row.trade_id) return `kalshi:${row.trade_id}`;
  if (row.trade_id) return `trade:${row.trade_id}`;
  const parts = [
    row.venue || "",
    row.condition_id || row.ticker || "",
    row.timestamp || row.t || "",
    row.token_id || "",
    row.price ?? row.p ?? "",
    row.size ?? "",
    row.proxy_wallet || "",
    row.transaction_hash || "",
    row.side || "",
    row.outcome || "",
  ];
  if (parts.every((part) => part === "" || part == null)) return null;
  return parts.join("|");
}

export function mergeRows(existing, incoming) {
  const out = Array.isArray(existing) ? [...existing] : [];
  const seen = new Set(out.map(rowIdentity).filter(Boolean));
  for (const row of Array.isArray(incoming) ? incoming : []) {
    const id = rowIdentity(row);
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    out.push(row);
  }
  return out;
}

export function hashRows(rows) {
  const hash = createHash("sha256");
  for (const row of Array.isArray(rows) ? rows : []) {
    hash.update(rowIdentity(row) || JSON.stringify(row));
    hash.update("\n");
  }
  return hash.digest("hex");
}

export function datasetRef(record) {
  return {
    kind: "dataset",
    datasetId: record.datasetId,
    revision: record.revision,
    ...(record.catalogId ? { catalogId: record.catalogId } : {}),
  };
}
