import { CentaurApiError, fetchCentaurPartnerFeed } from "@/lib/centaur/client";
import { normalizeFeedResults } from "@/lib/centaur/postContext";
import {
  centaurRestNotConfiguredMessage,
  isCentaurAssetClass,
  resolveCentaurRestConfig,
} from "@/lib/centaur/config";
import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";

const MULTI_CURSOR_PREFIX = "m1.";

function feedItemKey(item) {
  const id = String(item?.id || "").trim();
  if (id) return id;
  return `${item?.writtenAt || ""}|${item?.trader?.id || ""}`;
}

function writtenAtMs(item) {
  const value = Date.parse(String(item?.writtenAt || ""));
  return Number.isFinite(value) ? value : 0;
}

function encodeMultiCursor(cursorsByClass) {
  return MULTI_CURSOR_PREFIX + Buffer.from(JSON.stringify(cursorsByClass), "utf8").toString("base64url");
}

function decodeMultiCursor(cursor, classes) {
  if (!cursor) return Object.fromEntries(classes.map((assetClass) => [assetClass, null]));
  if (!String(cursor).startsWith(MULTI_CURSOR_PREFIX)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(String(cursor).slice(MULTI_CURSOR_PREFIX.length), "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") return null;
    const out = {};
    for (const assetClass of classes) {
      const value = parsed[assetClass];
      out[assetClass] = value == null || value === "" ? null : String(value);
    }
    return out;
  } catch {
    return null;
  }
}

async function fetchUnionFeed({ assetClasses, assetIds, traderIds, kinds, limit, cursor }) {
  const classCursors = decodeMultiCursor(cursor, assetClasses);
  if (!classCursors) {
    throw new CentaurApiError(400, "INVALID_CURSOR", "cursor is not valid for a multi-class feed.");
  }
  const pages = await Promise.all(
    assetClasses.map(async (assetClass) => {
      if (cursor && !classCursors[assetClass]) {
        return { assetClass, results: [], meta: {}, requestId: null };
      }
      const page = await fetchCentaurPartnerFeed({
        assetClass,
        assetIds,
        traderIds,
        kinds,
        limit,
        cursor: classCursors[assetClass],
      });
      return { assetClass, ...page };
    }),
  );
  const seen = new Set();
  const results = [];
  for (const page of pages) {
    for (const item of page.results || []) {
      const key = feedItemKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(item);
    }
  }
  results.sort((a, b) => writtenAtMs(b) - writtenAtMs(a));
  const nextCursors = {};
  let hasMore = false;
  for (const page of pages) {
    const next = page.meta?.nextCursor ? String(page.meta.nextCursor) : null;
    nextCursors[page.assetClass] = next;
    if (next) hasMore = true;
  }
  return {
    results,
    meta: { nextCursor: hasMore ? encodeMultiCursor(nextCursors) : null },
    requestId: pages.map((page) => page.requestId).find(Boolean) || null,
  };
}

/**
 * GET /api/centaur/feed
 *
 * Proxies Centaur curated partner feed (`GET /v2/feed`) using CENTAUR_REST_DEV
 * (dev) or CENTAUR_REST_PROD (production).
 * Query:
 * - assetClass — crypto | stocks | indices | commodities | fx, or a comma-separated
 *   union of those classes (omit for all)
 * - assetIds — comma-separated Centaur numeric asset IDs
 * - limit — 1..100 (default 40)
 * - cursor — scroll-back cursor
 * - traderIds — comma-separated Centaur trader IDs
 * - kinds — trade, view, or trade,view (default trade,view)
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ success: false, error: { code: "METHOD_NOT_ALLOWED", message: "Use GET" } });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "centaur-feed",
      max: 45,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const assetClassRaw = Array.isArray(req.query.assetClass)
    ? req.query.assetClass.join(",")
    : req.query.assetClass;
  const assetClasses = [
    ...new Set(
      String(assetClassRaw || "")
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (assetClasses.some((value) => !isCentaurAssetClass(value))) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_ASSET_CLASS",
        message: "assetClass must be crypto, stocks, indices, commodities, or fx.",
      },
    });
  }
  const assetClass = assetClasses.length === 1 ? assetClasses[0] : assetClasses.length ? assetClasses.join(",") : "";

  const { configured } = resolveCentaurRestConfig();
  if (!configured) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(503).json({
      success: false,
      error: {
        code: "NOT_CONFIGURED",
        message: centaurRestNotConfiguredMessage(),
      },
    });
  }

  const limitRaw = Number(Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit);
  const cursor = String(Array.isArray(req.query.cursor) ? req.query.cursor[0] : req.query.cursor || "").trim();
  const assetIdsRaw = Array.isArray(req.query.assetIds) ? req.query.assetIds.join(",") : req.query.assetIds;
  const assetIds = String(assetIdsRaw || "")
    .split(",")
    .map((value) => Number(String(value).trim()))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  if (String(assetIdsRaw || "").trim() && !assetIds.length) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_ASSET_IDS",
        message: "assetIds must be positive Centaur asset IDs.",
      },
    });
  }

  const traderIdsRaw = Array.isArray(req.query.traderIds) ? req.query.traderIds.join(",") : req.query.traderIds;
  const traderIds = String(traderIdsRaw || "")
    .split(",")
    .map((value) => Number(String(value).trim()))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  if (String(traderIdsRaw || "").trim() && !traderIds.length) {
    return res.status(400).json({
      success: false,
      error: {
        code: "INVALID_TRADER_IDS",
        message: "traderIds must be positive Centaur trader IDs.",
      },
    });
  }

  const kindsRaw = String(Array.isArray(req.query.kinds) ? req.query.kinds.join(",") : req.query.kinds || "")
    .trim()
    .toLowerCase();
  const kinds = kindsRaw
    ? [...new Set(kindsRaw.split(",").map((value) => value.trim()).filter(Boolean))]
    : [];
  if (kinds.some((kind) => kind !== "trade" && kind !== "view")) {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_KINDS", message: "kinds must be trade, view, or trade,view." },
    });
  }

  try {
    const limit = Number.isFinite(limitRaw) ? limitRaw : 40;
    const kindsValue = kinds.length ? kinds.join(",") : undefined;
    const data =
      assetClasses.length > 1
        ? await fetchUnionFeed({
            assetClasses,
            assetIds,
            traderIds,
            kinds: kindsValue,
            limit,
            cursor: cursor || null,
          })
        : await fetchCentaurPartnerFeed({
            assetClass: assetClass || null,
            assetIds,
            traderIds,
            kinds: kindsValue,
            limit,
            cursor: cursor || null,
          });
    res.setHeader("Cache-Control", "private, max-age=15, stale-while-revalidate=30");
    return res.status(200).json({
      success: true,
      data: {
        results: normalizeFeedResults(data.results),
        meta: data.meta,
        filter: { assetClass: assetClass || null, assetIds },
      },
      requestId: data.requestId,
    });
  } catch (error) {
    res.setHeader("Cache-Control", "no-store");
    if (error instanceof CentaurApiError) {
      const status = error.status >= 400 && error.status < 600 ? error.status : 502;
      return res.status(status).json({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          requestId: error.requestId || undefined,
        },
      });
    }
    console.error("[centaur/feed]", error);
    return res.status(502).json({
      success: false,
      error: { code: "UPSTREAM_ERROR", message: "Could not reach Centaur feed." },
    });
  }
}
