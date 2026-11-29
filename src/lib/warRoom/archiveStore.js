import dbConnect from "@/lib/dbConnect";
import WarRoomDeskArchive from "@/models/WarRoomDeskArchive";
import { readDurableMemo, writeDurableMemo } from "./durableMemo";

export const DESK_LATEST_KEY = "desk:latest";
const MEMO_KEY = "war-room-desk-latest";
/** Serve archive as fresh for this long before a background refresh is preferred. */
export const ARCHIVE_FRESH_MS = 15 * 60_000;
/** Still usable as a non-empty shell / cold fallback. */
export const ARCHIVE_STALE_OK_MS = 24 * 60 * 60_000;

function dayKey(date = new Date()) {
  return `desk:${date.toISOString().slice(0, 10)}`;
}

/**
 * @param {Record<string, unknown>} doc
 */
function toBundle(doc) {
  if (!doc || !Array.isArray(doc.markets) || !doc.markets.length) return null;
  const asOf =
    doc.asOf instanceof Date
      ? doc.asOf.toISOString()
      : String(doc.asOf || new Date().toISOString());
  return {
    asOf,
    fixture: false,
    stale: false,
    markets: doc.markets,
    signals: Array.isArray(doc.signals) ? doc.signals : [],
    links: Array.isArray(doc.links) ? doc.links : [],
    activity: Array.isArray(doc.activity) ? doc.activity : [],
    featuredMarketId: doc.featuredMarketId || doc.markets[0]?.id || null,
    freshness: doc.freshness || {},
    pollIntervalMs: undefined,
    transport: "poll",
    archiveKey: doc.key,
    archiveRevision: doc.revision,
  };
}

/**
 * Read the latest non-empty desk archive (memory → /tmp → Mongo).
 * @param {{ maxAgeMs?: number }} [opts]
 */
export async function readLatestDeskArchive(opts = {}) {
  const maxAgeMs = opts.maxAgeMs ?? ARCHIVE_STALE_OK_MS;
  const memo = readDurableMemo(MEMO_KEY, maxAgeMs);
  if (memo && Array.isArray(memo.markets) && memo.markets.length) {
    return toBundle(memo);
  }

  try {
    await dbConnect();
    const doc = await WarRoomDeskArchive.findOne({ key: DESK_LATEST_KEY }).lean();
    if (!doc?.markets?.length) return null;
    const at = doc.asOf ? new Date(doc.asOf).getTime() : 0;
    if (maxAgeMs > 0 && at && Date.now() - at > maxAgeMs) {
      // Still return it — caller decides stale vs empty — but mark via age.
      const bundle = toBundle(doc);
      if (bundle) bundle.stale = true;
      writeDurableMemo(MEMO_KEY, {
        ...doc,
        asOf: doc.asOf,
      });
      return bundle;
    }
    writeDurableMemo(MEMO_KEY, doc);
    return toBundle(doc);
  } catch (err) {
    console.warn("[war-room/archive] read failed", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Persist a full desk bundle to latest + today’s daily key.
 * Never writes empty markets (would poison shells).
 *
 * @param {{
 *   markets: Array<Record<string, unknown>>;
 *   signals?: Array<Record<string, unknown>>;
 *   links?: Array<Record<string, unknown>>;
 *   activity?: Array<Record<string, unknown>>;
 *   freshness?: Record<string, unknown>;
 *   featuredMarketId?: string | null;
 *   asOf?: string;
 *   mode?: "full" | "delta" | "seed";
 *   source?: string;
 *   previousIds?: string[];
 * }} payload
 */
export async function writeDeskArchive(payload) {
  const markets = Array.isArray(payload.markets) ? payload.markets : [];
  if (!markets.length) {
    return { ok: false, reason: "empty" };
  }

  const marketIds = markets.map((m) => String(m.id || "")).filter(Boolean);
  const prev = new Set(payload.previousIds || []);
  const addedIds = marketIds.filter((id) => !prev.has(id));
  const asOf = payload.asOf ? new Date(payload.asOf) : new Date();
  const base = {
    asOf,
    marketCount: markets.length,
    featuredMarketId: payload.featuredMarketId || markets[0]?.id || null,
    markets,
    signals: payload.signals || [],
    links: payload.links || [],
    activity: payload.activity || [],
    freshness: payload.freshness || {},
    marketIds,
    addedIds,
    source: payload.source || "cron",
    mode: payload.mode || "full",
  };

  writeDurableMemo(MEMO_KEY, { key: DESK_LATEST_KEY, ...base });

  try {
    await dbConnect();
    const latest = await WarRoomDeskArchive.findOneAndUpdate(
      { key: DESK_LATEST_KEY },
      {
        $set: { key: DESK_LATEST_KEY, ...base },
        $inc: { revision: 1 },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();

    await WarRoomDeskArchive.findOneAndUpdate(
      { key: dayKey(asOf) },
      {
        $set: { key: dayKey(asOf), ...base, revision: latest?.revision || 1 },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    return {
      ok: true,
      marketCount: markets.length,
      addedCount: addedIds.length,
      revision: latest?.revision || 1,
      asOf: asOf.toISOString(),
    };
  } catch (err) {
    console.warn("[war-room/archive] write failed", err instanceof Error ? err.message : err);
    // Memory/tmp still updated — useful within the warm isolate.
    return {
      ok: true,
      memoryOnly: true,
      marketCount: markets.length,
      addedCount: addedIds.length,
      asOf: asOf.toISOString(),
    };
  }
}

export async function readArchiveMeta() {
  try {
    await dbConnect();
    const doc = await WarRoomDeskArchive.findOne({ key: DESK_LATEST_KEY })
      .select("asOf revision marketCount mode source addedIds updatedAt")
      .lean();
    return doc || null;
  } catch {
    return null;
  }
}
