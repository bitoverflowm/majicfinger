#!/usr/bin/env node
/**
 * Manually refresh the checked-in sports dictionary.
 *
 * Seeds from:
 *   - Polymarket Gamma GET /sports + paginated GET /teams
 *   - Kalshi Trade API v2 GET /series, GET /structured_targets, GET /events?with_milestones=true
 *
 * Usage:
 *   node --import ./scripts/register-alias.mjs ./scripts/refresh-sports-dictionary.mjs
 *   node --import ./scripts/register-alias.mjs ./scripts/refresh-sports-dictionary.mjs --dry-run
 *
 * Lookups at runtime use the written JSON only — zero extra API calls.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import overrides from "@/lib/sportsMatching/overrides.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_PATH = path.join(ROOT, "src/lib/sportsMatching/dictionary.json");

const POLY_BASE =
  (process.env.POLYMARKET_GAMMA_API_URL || "https://gamma-api.polymarket.com").replace(/\/$/, "");
const KALSHI_BASE =
  (process.env.KALSHI_API_BASE || "https://api.elections.kalshi.com/trade-api/v2").replace(/\/$/, "");

const KALSHI_SPORTS_TYPES = new Set([
  "football_team",
  "basketball_team",
  "baseball_team",
  "hockey_team",
  "soccer_team",
  "cricket_team",
  "volleyball_team",
  "lacrosse_team",
  "nascar_team",
  "football_player",
  "basketball_player",
  "baseball_player",
  "hockey_player",
  "soccer_player",
  "tennis_competitor",
  "tennis_doubles_competitor",
  "ufc_competitor",
  "boxing_competitor",
  "golf_competitor",
  "racing_competitor",
  "esports_competitor",
  "olympics_competitor",
  "table_tennis_competitor",
  "darts_competitor",
  "squash_competitor",
]);

const TEAM_TYPES = new Set(
  [...KALSHI_SPORTS_TYPES].filter((type) => type.endsWith("_team") || type === "nascar_team"),
);

/** Polymarket "teams" that are actually individual competitors. */
const INDIVIDUAL_POLY_SPORTS = new Set([
  "atp",
  "wta",
  "ufc",
  "pga",
  "boxing",
  "golf",
  "wbc",
  "powerslap",
]);

/**
 * Keep these competitions fully (plus any cross-venue linked rows).
 * Prevents a 50MB+ dump of every obscure league/player.
 */
const CORE_COMPETITION_IDS = new Set([
  "nfl",
  "nba",
  "mlb",
  "nhl",
  "epl",
  "ucl",
  "uel",
  "mls",
  "atp",
  "wta",
  "ufc",
  "pga",
  "wnba",
]);

/** Competitions where we keep all discoverable teams (not only cross-linked). */
const FULL_TEAM_COMPETITION_IDS = new Set(["nfl", "nba", "mlb", "nhl", "epl", "mls", "wnba"]);

const SERIES_SAMPLE = [
  "KXNFLGAME",
  "KXNBA",
  "KXNBAGAME",
  "KXMLBGAME",
  "KXNHLGAME",
  "KXEPLGAME",
  "KXUCLGAME",
  "KXATPMATCH",
  "KXWTAMATCH",
  "KXUFCMATCH",
  "KXNCAAFGAME",
  "KXNCAAMBGAME",
];

/** Map Kalshi league / palette prefixes → poly-style competition ids. */
const KALSHI_LEAGUE_TO_COMPETITION = {
  nfl: "nfl",
  nba: "nba",
  mlb: "mlb",
  nhl: "nhl",
  epl: "epl",
  ucl: "ucl",
  uel: "uel",
  mls: "mls",
  atp: "atp",
  wta: "wta",
  ufc: "ufc",
  ncaaf: "ncaaf",
  ncaafb: "ncaaf",
  ncaamb: "ncaab",
  ncaab: "ncaab",
  wnba: "wnba",
  pga: "pga",
  uefamen: "ucl",
  uefa: "ucl",
};

const dryRun = process.argv.includes("--dry-run");

/**
 * @param {unknown} value
 */
function str(value) {
  return String(value ?? "").trim();
}

/**
 * @param {unknown} value
 */
function norm(value) {
  return str(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {unknown} value
 */
function abbr(value) {
  return str(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * @param {string} url
 * @param {number} [attempt]
 */
async function fetchJson(url, attempt = 0) {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    redirect: "follow",
  });
  if (res.status === 429 && attempt < 5) {
    const wait = Number(res.headers.get("retry-after") || 2 + attempt) * 1000;
    await new Promise((resolve) => setTimeout(resolve, wait));
    return fetchJson(url, attempt + 1);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${url} ${text.slice(0, 200)}`);
  }
  return res.json();
}

/**
 * @param {string} sport
 */
function competitionIdForPolySport(sport) {
  const key = norm(sport).replace(/\s+/g, "");
  return key || "unknown";
}

/**
 * @param {string} league
 * @param {string} type
 * @param {Record<string, unknown>} [details]
 */
function competitionIdForKalshi(league, type, details = {}) {
  const fromLeague = norm(league).replace(/\s+/g, "");
  if (fromLeague && KALSHI_LEAGUE_TO_COMPETITION[fromLeague]) {
    return KALSHI_LEAGUE_TO_COMPETITION[fromLeague];
  }
  if (fromLeague) return fromLeague;

  const palette = str(details.color_palette || details.colorPalette);
  const palettePrefix = norm(palette.split("-")[0] || "").replace(/\s+/g, "");
  if (palettePrefix && KALSHI_LEAGUE_TO_COMPETITION[palettePrefix]) {
    return KALSHI_LEAGUE_TO_COMPETITION[palettePrefix];
  }

  if (type.startsWith("tennis")) return "atp";
  if (type.startsWith("ufc")) return "ufc";
  if (type.startsWith("golf")) return "pga";
  if (type.startsWith("soccer")) return "soccer";
  if (type.startsWith("football_team") || type === "football_team") return "football";
  if (type.startsWith("football_player")) return "football";
  if (type.startsWith("basketball")) return "basketball";
  if (type.startsWith("baseball")) return "baseball";
  if (type.startsWith("hockey")) return "hockey";
  return norm(type).replace(/\s+/g, "") || "unknown";
}

/**
 * @param {string} type
 */
function participantKind(type) {
  if (!type) return "team";
  if (TEAM_TYPES.has(type) || type === "team") return "team";
  return "individual";
}

async function fetchPolymarketSports() {
  const sports = await fetchJson(`${POLY_BASE}/sports`);
  return Array.isArray(sports) ? sports : [];
}

async function fetchAllPolymarketTeams() {
  /** @type {Record<string, unknown>[]} */
  const all = [];
  const seen = new Set();
  let offset = 0;
  for (;;) {
    const batch = await fetchJson(`${POLY_BASE}/teams?limit=100&offset=${offset}`);
    if (!Array.isArray(batch) || !batch.length) break;
    for (const row of batch) {
      const id = String(row?.id ?? "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      all.push(row);
    }
    offset += batch.length;
    if (batch.length < 100) break;
    if (offset > 100_000) break;
  }
  return all;
}

async function fetchKalshiSportsSeries() {
  /** @type {Record<string, unknown>[]} */
  const out = [];
  // Kalshi returns a large first page; category=Sports filters server-side.
  const body = await fetchJson(`${KALSHI_BASE}/series?limit=1000&category=Sports`);
  const series = Array.isArray(body?.series) ? body.series : [];
  for (const row of series) out.push(row);
  return out;
}

/**
 * @param {string} type
 */
async function fetchStructuredTargetsByType(type) {
  /** @type {Record<string, unknown>[]} */
  const out = [];
  let cursor = "";
  for (let page = 0; page < 200; page += 1) {
    const url = new URL(`${KALSHI_BASE}/structured_targets`);
    url.searchParams.set("limit", "200");
    url.searchParams.set("type", type);
    if (cursor) url.searchParams.set("cursor", cursor);
    const body = await fetchJson(url.toString());
    const batch = Array.isArray(body?.structured_targets) ? body.structured_targets : [];
    out.push(...batch);
    cursor = str(body?.cursor);
    if (!cursor || !batch.length) break;
  }
  return out;
}

async function fetchKalshiSportsTargets() {
  /** @type {Record<string, unknown>[]} */
  const out = [];
  for (const type of [...KALSHI_SPORTS_TYPES].sort()) {
    process.stdout.write(`  structured_targets type=${type}…`);
    const batch = await fetchStructuredTargetsByType(type);
    console.log(` ${batch.length}`);
    out.push(...batch);
  }
  return out;
}

/**
 * @param {string[]} seriesTickers
 */
async function fetchMilestoneSamples(seriesTickers) {
  /** @type {Record<string, unknown>[]} */
  const milestones = [];
  /** @type {Map<string, Set<string>>} */
  const seriesByLeague = new Map();

  for (const seriesTicker of seriesTickers) {
    try {
      const url = new URL(`${KALSHI_BASE}/events`);
      url.searchParams.set("series_ticker", seriesTicker);
      url.searchParams.set("with_milestones", "true");
      url.searchParams.set("limit", "25");
      url.searchParams.set("status", "open");
      const body = await fetchJson(url.toString());
      const batch = Array.isArray(body?.milestones) ? body.milestones : [];
      for (const row of batch) {
        milestones.push(row);
        const league = str(row?.details?.league || row?.details?.League);
        if (!league) continue;
        if (!seriesByLeague.has(league)) seriesByLeague.set(league, new Set());
        seriesByLeague.get(league).add(seriesTicker);
      }
      // Also map series ticker itself when milestones missing.
      if (!batch.length) {
        const inferred = seriesTicker.replace(/^KX/, "").replace(/GAME|MATCH|SPREAD|TOTAL/g, "");
        if (inferred) {
          if (!seriesByLeague.has(inferred)) seriesByLeague.set(inferred, new Set());
          seriesByLeague.get(inferred).add(seriesTicker);
        }
      }
    } catch (err) {
      console.warn(`  milestones ${seriesTicker}:`, err instanceof Error ? err.message : err);
    }
  }
  return { milestones, seriesByLeague };
}

/**
 * @param {Record<string, unknown>[]} polySports
 * @param {Record<string, unknown>[]} kalshiSeries
 * @param {Map<string, Set<string>>} seriesByLeague
 */
function buildCompetitions(polySports, kalshiSeries, seriesByLeague) {
  /** @type {Map<string, any>} */
  const byId = new Map();

  for (const sport of polySports) {
    const sportCode = str(sport.sport || sport.name).toLowerCase();
    if (!sportCode) continue;
    const id = competitionIdForPolySport(sportCode);
    const existing = byId.get(id) || {
      id,
      sport: sportCode,
      displayName: str(sport.name) || sportCode.toUpperCase(),
      aliases: [],
      venues: { polymarket: {}, kalshi: { leagues: [], seriesTickers: [] } },
    };
    existing.venues.polymarket = {
      sport: sportCode,
      seriesIds: str(sport.series) ? [str(sport.series)] : [],
      tagIds: str(sport.tags)
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
      primaryTagId: sport.primaryTagId ?? null,
    };
    existing.aliases = unique([
      ...(existing.aliases || []),
      sportCode,
      str(sport.name),
    ]);
    byId.set(id, existing);
  }

  for (const [league, seriesSet] of seriesByLeague) {
    const id = competitionIdForKalshi(league, "team");
    const existing = byId.get(id) || {
      id,
      sport: id,
      displayName: league,
      aliases: [],
      venues: { polymarket: {}, kalshi: { leagues: [], seriesTickers: [] } },
    };
    const leagues = new Set([...(existing.venues.kalshi?.leagues || []), league]);
    const seriesTickers = new Set([
      ...(existing.venues.kalshi?.seriesTickers || []),
      ...seriesSet,
    ]);
    existing.venues.kalshi = {
      leagues: [...leagues],
      seriesTickers: [...seriesTickers],
    };
    existing.aliases = unique([...(existing.aliases || []), league, id]);
    byId.set(id, existing);
  }

  // Attach sports series tickers by title/tag heuristics.
  for (const row of kalshiSeries) {
    const ticker = str(row.ticker).toUpperCase();
    if (!ticker) continue;
    const hay = norm(`${row.title || ""} ${(row.tags || []).join(" ")}`);
    for (const competition of byId.values()) {
      const keys = [competition.id, competition.displayName, ...(competition.aliases || [])].map(norm);
      if (keys.some((key) => key && hay.includes(key))) {
        const seriesTickers = new Set([...(competition.venues.kalshi?.seriesTickers || []), ticker]);
        competition.venues.kalshi = {
          leagues: [...(competition.venues.kalshi?.leagues || [])],
          seriesTickers: [...seriesTickers],
        };
      }
    }
  }

  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * @param {string[]} values
 */
function unique(values) {
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const value of values) {
    const text = str(value);
    if (!text) continue;
    const key = norm(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

/**
 * @param {Record<string, unknown>} polyTeam
 */
function polyParticipantId(polyTeam) {
  const league = competitionIdForPolySport(polyTeam.league || "unknown");
  const code = abbr(polyTeam.abbreviation) || norm(polyTeam.name).replace(/\s+/g, "-").slice(0, 32);
  return `${league}:${code.toLowerCase()}`;
}

/**
 * @param {Record<string, unknown>} target
 * @param {string} competitionId
 */
function kalshiParticipantId(target, competitionId) {
  const details = target.details && typeof target.details === "object" ? target.details : {};
  const code =
    abbr(details.abbreviation) ||
    norm(details.short_name || target.name).replace(/\s+/g, "-").slice(0, 32) ||
    str(target.id).slice(0, 8);
  return `${competitionId}:${code.toLowerCase()}`;
}

/**
 * Prefer linking Kalshi soccer clubs onto a single poly competition when the
 * exact display name is unique among core soccer leagues.
 * @param {Map<string, string[]>} polyNameToIds
 * @param {string} nameKey
 * @param {string} fallbackCompetitionId
 */
function pickSoccerLinkId(polyNameToIds, nameKey, fallbackCompetitionId) {
  const hits = polyNameToIds.get(nameKey) || [];
  if (!hits.length) return null;
  const preferredOrder = ["epl", "ucl", "uel", "mls", "nwsl", "wsl"];
  for (const competitionId of preferredOrder) {
    const match = hits.find((id) => id.startsWith(`${competitionId}:`));
    if (match) return match;
  }
  const sameComp = hits.find((id) => id.startsWith(`${fallbackCompetitionId}:`));
  return sameComp || (hits.length === 1 ? hits[0] : null);
}

/**
 * @param {any[]} competitions
 * @param {Record<string, unknown>[]} polyTeams
 * @param {Record<string, unknown>[]} kalshiTargets
 * @param {Record<string, unknown>[]} milestones
 */
function buildParticipants(competitions, polyTeams, kalshiTargets, milestones) {
  /** @type {Map<string, any>} */
  const byId = new Map();
  const competitionIds = new Set(competitions.map((row) => row.id));

  /** Ensure competition exists for participant league. */
  const ensureCompetition = (id, displayName, venuePatch) => {
    if (competitionIds.has(id)) return;
    competitions.push({
      id,
      sport: id,
      displayName: displayName || id.toUpperCase(),
      aliases: unique([id, displayName]),
      venues: venuePatch || { polymarket: {}, kalshi: { leagues: [], seriesTickers: [] } },
    });
    competitionIds.add(id);
  };

  for (const team of polyTeams) {
    const competitionId = competitionIdForPolySport(team.league || "unknown");
    const kind = INDIVIDUAL_POLY_SPORTS.has(competitionId) ? "individual" : "team";
    ensureCompetition(competitionId, str(team.league).toUpperCase(), {
      polymarket: { sport: str(team.league).toLowerCase() },
      kalshi: { leagues: [], seriesTickers: [] },
    });
    const id = polyParticipantId(team);
    const existing = byId.get(id) || {
      id,
      competitionId,
      kind,
      displayName: str(team.name) || id,
      abbreviations: [],
      aliases: [],
      venues: {},
    };
    existing.displayName = str(team.name) || existing.displayName;
    existing.kind = kind;
    existing.abbreviations = unique([
      ...existing.abbreviations,
      str(team.abbreviation).toUpperCase(),
    ]);
    existing.aliases = unique([...existing.aliases, str(team.alias), str(team.name)]);
    existing.venues.polymarket = {
      teamId: team.id,
      name: str(team.name),
      abbreviation: str(team.abbreviation).toLowerCase(),
      alias: str(team.alias) || undefined,
      providerId: team.providerId ?? null,
    };
    byId.set(id, existing);
  }

  /** Index poly by competition+abbr and competition+name for linking. */
  /** @type {Map<string, string>} */
  const polyByCompAbbr = new Map();
  /** @type {Map<string, string>} */
  const polyByCompName = new Map();
  /** @type {Map<string, string[]>} */
  const polyNameToIds = new Map();
  for (const row of byId.values()) {
    const polyAbbr = abbr(row.venues?.polymarket?.abbreviation);
    if (polyAbbr) polyByCompAbbr.set(`${row.competitionId}::${polyAbbr}`, row.id);
    const nameKey = norm(row.venues?.polymarket?.name || row.displayName);
    if (nameKey) {
      polyByCompName.set(`${row.competitionId}::${nameKey}`, row.id);
      if (!polyNameToIds.has(nameKey)) polyNameToIds.set(nameKey, []);
      polyNameToIds.get(nameKey).push(row.id);
    }
  }

  for (const target of kalshiTargets) {
    const details = target.details && typeof target.details === "object" ? target.details : {};
    const competitionId = competitionIdForKalshi(str(details.league), str(target.type), details);
    ensureCompetition(competitionId, str(details.league) || competitionId.toUpperCase(), {
      polymarket: {},
      kalshi: { leagues: str(details.league) ? [str(details.league)] : [], seriesTickers: [] },
    });

    const kind = participantKind(str(target.type));
    const kalshiAbbr = abbr(details.abbreviation);
    const nameKey = norm(target.name);
    const shortKey = norm(details.short_name);

    let id =
      (kalshiAbbr && polyByCompAbbr.get(`${competitionId}::${kalshiAbbr}`)) ||
      (nameKey && polyByCompName.get(`${competitionId}::${nameKey}`)) ||
      null;

    // Soccer clubs often omit league on Kalshi — link by exact name onto preferred poly competition.
    if (!id && str(target.type) === "soccer_team" && nameKey) {
      id = pickSoccerLinkId(polyNameToIds, nameKey, competitionId);
    }

    // Exact-name link within the same competition only (never cross-league abbr).
    if (!id && nameKey && polyByCompName.has(`${competitionId}::${nameKey}`)) {
      id = polyByCompName.get(`${competitionId}::${nameKey}`);
    }
    if (!id && shortKey && polyByCompName.has(`${competitionId}::${shortKey}`)) {
      id = polyByCompName.get(`${competitionId}::${shortKey}`);
    }

    if (!id) id = kalshiParticipantId(target, competitionId);

    const existing = byId.get(id) || {
      id,
      competitionId: id.includes(":") ? id.split(":")[0] : competitionId,
      kind,
      displayName: str(target.name) || id,
      abbreviations: [],
      aliases: [],
      venues: {},
    };
    if (!existing.venues.polymarket) {
      existing.kind = kind;
      existing.displayName = str(target.name) || existing.displayName;
    }
    existing.abbreviations = unique([...existing.abbreviations, kalshiAbbr]);
    /** Prefer nickname/short_name; city-only market labels stay as aliases for ambiguity handling. */
    existing.aliases = unique([
      ...existing.aliases,
      str(target.name),
      str(details.short_name),
      str(details.market),
      [details.first_name, details.last_name].filter(Boolean).join(" "),
    ]);
    existing.venues.kalshi = {
      structuredTargetId: str(target.id),
      name: str(target.name),
      abbreviation: kalshiAbbr || undefined,
      market: str(details.market) || undefined,
      type: str(target.type) || undefined,
    };
    byId.set(id, existing);
  }

  const milestoneTeamIds = new Set();
  for (const milestone of milestones) {
    const home = str(milestone?.details?.home_team_id);
    const away = str(milestone?.details?.away_team_id);
    if (home) milestoneTeamIds.add(home);
    if (away) milestoneTeamIds.add(away);
  }

  return { participants: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)), milestoneTeamIds };
}

/**
 * Keep a shippable core dictionary: major competitions + capped cross-linked individuals.
 * Full exchange dumps stay available by widening CORE_COMPETITION_IDS later.
 * @param {any[]} competitions
 * @param {any[]} participants
 */
function slimDictionary(competitions, participants) {
  /** @type {Map<string, number>} */
  const individualCounts = new Map();
  const INDIVIDUAL_CAP = 200;

  const keptParticipants = participants.filter((row) => {
    if (!CORE_COMPETITION_IDS.has(row.competitionId)) return false;
    const hasPoly = row.venues?.polymarket?.teamId != null;
    const hasKalshi = Boolean(row.venues?.kalshi?.structuredTargetId);
    if (!hasPoly && !hasKalshi) return false;
    if (row.kind === "individual") {
      if (!(hasPoly && hasKalshi)) return false;
      const count = individualCounts.get(row.competitionId) || 0;
      if (count >= INDIVIDUAL_CAP) return false;
      individualCounts.set(row.competitionId, count + 1);
      return true;
    }
    if (hasPoly && hasKalshi) return true;
    if (FULL_TEAM_COMPETITION_IDS.has(row.competitionId)) return true;
    // UCL/UEL: keep cross-linked clubs only (poly catalogs are huge).
    return false;
  });

  const keptCompetitionIds = new Set([
    ...CORE_COMPETITION_IDS,
    ...keptParticipants.map((row) => row.competitionId),
  ]);
  const keptCompetitions = competitions.filter((row) => keptCompetitionIds.has(row.id));

  return { competitions: keptCompetitions, participants: keptParticipants };
}

/**
 * @param {any[]} participants
 */
function collectReports(participants) {
  /** @type {string[]} */
  const missingMappings = [];
  /** @type {string[]} */
  const aliasCollisions = [];

  /** @type {Map<string, Set<string>>} */
  const aliasToParticipants = new Map();

  for (const participant of participants) {
    const hasPoly = participant.venues?.polymarket?.teamId != null;
    const hasKalshi = Boolean(participant.venues?.kalshi?.structuredTargetId);
    if (hasPoly && !hasKalshi) {
      missingMappings.push(`missing_kalshi:${participant.id}:${participant.displayName}`);
    } else if (hasKalshi && !hasPoly) {
      missingMappings.push(`missing_polymarket:${participant.id}:${participant.displayName}`);
    }

    const aliases = unique([
      participant.displayName,
      ...(participant.aliases || []),
      participant.venues?.polymarket?.alias,
      participant.venues?.kalshi?.market,
    ]);
    for (const alias of aliases) {
      const key = `${participant.competitionId}::${norm(alias)}`;
      if (!aliasToParticipants.has(key)) aliasToParticipants.set(key, new Set());
      aliasToParticipants.get(key).add(participant.id);
    }
  }

  const ambiguousOverride = new Set(
    (overrides.ambiguousExactAliases || []).map((row) => `${row.competitionId}::${norm(row.alias)}`),
  );

  for (const [key, ids] of aliasToParticipants) {
    if (ids.size <= 1) continue;
    if (ambiguousOverride.has(key)) continue;
    aliasCollisions.push(`${key} -> ${[...ids].sort().join(",")}`);
  }

  return {
    missingMappings: missingMappings.sort(),
    aliasCollisions: aliasCollisions.sort(),
  };
}

/**
 * Apply override participant aliases / force links before write.
 * @param {any[]} participants
 */
function applyOverridePins(participants) {
  const byId = new Map(participants.map((row) => [row.id, row]));
  for (const link of overrides.forceLink || []) {
    const id = str(link.participantId);
    if (!id) continue;
    let participant = byId.get(id);
    if (!participant) {
      const abbrCode = id.split(":")[1]?.toUpperCase() || "";
      participant = {
        id,
        competitionId: str(link.competitionId) || id.split(":")[0],
        kind: str(link.kind) || (["atp", "wta", "ufc", "pga"].includes(str(link.competitionId)) ? "individual" : "team"),
        displayName: str(link.displayName) || id,
        abbreviations: unique([abbrCode]),
        aliases: [],
        venues: {},
      };
      byId.set(id, participant);
    }
    if (str(link.displayName)) participant.displayName = str(link.displayName);
    if (str(link.kind)) participant.kind = str(link.kind);
    if (link.polymarketTeamId != null) {
      participant.venues.polymarket = {
        ...(participant.venues.polymarket || {}),
        teamId: link.polymarketTeamId,
        name: participant.venues.polymarket?.name || str(link.displayName) || undefined,
      };
    }
    if (link.kalshiStructuredTargetId) {
      participant.venues.kalshi = {
        ...(participant.venues.kalshi || {}),
        structuredTargetId: link.kalshiStructuredTargetId,
        name: participant.venues.kalshi?.name || str(link.displayName) || undefined,
      };
    }
  }
  // Aliases after forceLink so newly pinned participants receive them.
  for (const row of overrides.participantAliases || []) {
    const participant = byId.get(row.participantId);
    if (!participant) continue;
    participant.aliases = unique([...(participant.aliases || []), ...(row.aliases || [])]);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

async function main() {
  console.log("Refreshing sports dictionary…");
  console.log(`Polymarket: ${POLY_BASE}`);
  console.log(`Kalshi:     ${KALSHI_BASE}`);

  console.log("Fetching Polymarket /sports…");
  const polySports = await fetchPolymarketSports();
  console.log(`  sports=${polySports.length}`);

  console.log("Fetching Polymarket /teams…");
  const polyTeams = await fetchAllPolymarketTeams();
  console.log(`  teams=${polyTeams.length}`);

  console.log("Fetching Kalshi /series (Sports)…");
  const kalshiSeries = await fetchKalshiSportsSeries();
  console.log(`  series=${kalshiSeries.length}`);

  console.log("Fetching Kalshi structured_targets (sports types)…");
  const kalshiTargets = await fetchKalshiSportsTargets();
  console.log(`  targets=${kalshiTargets.length}`);

  const seriesTickers = unique([
    ...SERIES_SAMPLE,
    ...kalshiSeries
      .map((row) => str(row.ticker).toUpperCase())
      .filter((ticker) => /GAME|MATCH|NFL|NBA|MLB|NHL|EPL|UCL|ATP|WTA|UFC|NCAAF|NCAAMB/.test(ticker))
      .slice(0, 40),
  ]);
  console.log(`Fetching sample events+milestones (${seriesTickers.length} series)…`);
  const { milestones, seriesByLeague } = await fetchMilestoneSamples(seriesTickers);
  console.log(`  milestones=${milestones.length}, leagues=${seriesByLeague.size}`);

  const competitionsFull = buildCompetitions(polySports, kalshiSeries, seriesByLeague);
  const { participants: rawParticipants, milestoneTeamIds } = buildParticipants(
    competitionsFull,
    polyTeams,
    kalshiTargets,
    milestones,
  );
  const slimmed = slimDictionary(competitionsFull, rawParticipants);
  const competitions = slimmed.competitions;
  const participants = applyOverridePins(slimmed.participants);
  const reports = collectReports(participants);
  console.log(
    `Slimmed participants ${rawParticipants.length} → ${participants.length}; competitions ${competitionsFull.length} → ${competitions.length}`,
  );

  const coveredMilestones = [...milestoneTeamIds].filter((id) =>
    participants.some((row) => row.venues?.kalshi?.structuredTargetId === id),
  ).length;

  const dictionary = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: {
      polymarketSports: polySports.length,
      polymarketTeams: polyTeams.length,
      kalshiSeries: kalshiSeries.length,
      kalshiStructuredTargets: kalshiTargets.length,
      milestonesSampled: milestones.length,
      milestoneTeamIds: milestoneTeamIds.size,
      milestoneTeamIdsLinked: coveredMilestones,
    },
    competitions,
    participants,
    reports: {
      missingMappingsCount: reports.missingMappings.length,
      aliasCollisionsCount: reports.aliasCollisions.length,
      // Keep a short sample in-repo; full lists print to stdout during refresh.
      missingMappingsSample: reports.missingMappings.slice(0, 40),
      aliasCollisionsSample: reports.aliasCollisions.slice(0, 40),
    },
  };

  console.log("\nSummary");
  console.log(`  competitions: ${competitions.length}`);
  console.log(`  participants: ${participants.length}`);
  console.log(`  missing mappings: ${reports.missingMappings.length} (showing up to 200 in file)`);
  console.log(`  alias collisions: ${reports.aliasCollisions.length} (showing up to 200 in file)`);
  for (const line of reports.aliasCollisions.slice(0, 15)) console.log(`    ! ${line}`);
  for (const line of reports.missingMappings.slice(0, 10)) console.log(`    ? ${line}`);

  if (dryRun) {
    console.log("\nDry run — dictionary not written.");
    return;
  }

  // Minified JSON keeps the checked-in artifact smaller for Next/client imports.
  await fs.writeFile(OUT_PATH, `${JSON.stringify(dictionary)}\n`, "utf8");
  console.log(`\nWrote ${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
