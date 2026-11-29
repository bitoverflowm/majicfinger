import { rejectIfAnonymousRateLimited } from "@/lib/kalshiLive/anonymousIpRateLimit";
import { normalizeCategory, normalizeExploreFeed } from "@/lib/markets/exploreCategories";
import { deskAndMarketFromQuery } from "@/lib/warRoom/href";
import { getWarRoomSnapshot, snapshotCacheControl } from "@/lib/warRoom/serving";

/**
 * GET /api/war-room/snapshot?desk=&market=&category=&exploreFeed=&cursor=&mobile=1
 */
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (
    rejectIfAnonymousRateLimited(req, res, {
      keyPrefix: "war-room-snapshot",
      max: 60,
      windowMs: 60_000,
    })
  ) {
    return;
  }

  const { desk, market, fixture } = deskAndMarketFromQuery(req.query);
  const cursor = String(Array.isArray(req.query.cursor) ? req.query.cursor[0] : req.query.cursor || "").trim();
  const mobile = ["1", "true"].includes(String(req.query.mobile || "").toLowerCase());
  const category = normalizeCategory(
    Array.isArray(req.query.category) ? req.query.category[0] : req.query.category,
  );
  const exploreFeed = normalizeExploreFeed(
    Array.isArray(req.query.exploreFeed) ? req.query.exploreFeed[0] : req.query.exploreFeed,
  );
  const shell = ["1", "true"].includes(String(req.query.shell || "").toLowerCase());
  const boostLimitRaw = Number(
    Array.isArray(req.query.boostLimit) ? req.query.boostLimit[0] : req.query.boostLimit,
  );
  const boostLimit =
    !shell && Number.isFinite(boostLimitRaw) && boostLimitRaw > 0
      ? Math.min(220, Math.floor(boostLimitRaw))
      : undefined;

  try {
    const snapshot = await getWarRoomSnapshot({
      desk,
      market,
      category,
      exploreFeed,
      cursor,
      mobile,
      forceFixture: fixture,
      shell,
      boostLimit,
    });
    const featureCount = Array.isArray(snapshot?.features?.features)
      ? snapshot.features.features.length
      : 0;
    const empty =
      snapshot?.status === "empty" ||
      (!featureCount && !(Array.isArray(snapshot?.feed) && snapshot.feed.length));
    res.setHeader(
      "Cache-Control",
      snapshot.fixture
        ? "private, no-store"
        : snapshotCacheControl({ empty, shell }),
    );
    return res.status(200).json(snapshot);
  } catch (err) {
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(502).json({
      error: err instanceof Error ? err.message : "Failed to load War Room snapshot",
      status: "empty",
      feed: [],
      features: { type: "FeatureCollection", features: [] },
    });
  }
}
