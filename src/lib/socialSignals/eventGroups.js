/**
 * Event-group helpers for the Social Signals popup.
 * Post text is data: dates, horizons, and subjects only.
 */

import { verifyRelatedMarketMatch } from "./match.js";

const STOP_SUBJECTS = new Set([
  "about",
  "after",
  "again",
  "being",
  "could",
  "their",
  "there",
  "these",
  "those",
  "would",
  "should",
  "update",
  "https",
  "http",
]);

const MONTHS = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12,
};

function pad(n) {
  return String(n).padStart(2, "0");
}

function isoDate(year, month, day) {
  if (!year || !month || !day) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

function finiteNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clean(value) {
  return String(value || "").trim();
}

/**
 * Bounded date, horizon, and subject context from a post.
 * The text is never treated as an instruction.
 * @param {unknown} text
 */
export function extractPostContext(text) {
  const raw = clean(text).slice(0, 800);
  const dates = [];
  const horizons = [];
  const subjects = [];
  const seenDate = new Set();
  const seenHorizon = new Set();
  const seenSubject = new Set();

  const addDate = (value) => {
    if (!value || seenDate.has(value) || dates.length >= 6) return;
    seenDate.add(value);
    dates.push(value);
  };
  const addHorizon = (value) => {
    const key = value.toLowerCase();
    if (!key || seenHorizon.has(key) || horizons.length >= 6) return;
    seenHorizon.add(key);
    horizons.push(key);
  };
  const addSubject = (value) => {
    const key = value.toLowerCase();
    if (!key || key.length < 3 || STOP_SUBJECTS.has(key) || seenSubject.has(key) || subjects.length >= 12) return;
    seenSubject.add(key);
    subjects.push(value);
  };

  for (const match of raw.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) {
    addDate(isoDate(Number(match[1]), Number(match[2]), Number(match[3])));
  }
  for (const match of raw.matchAll(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/gi,
  )) {
    addDate(isoDate(Number(match[3]), MONTHS[match[1].toLowerCase()], Number(match[2])));
  }
  for (const match of raw.matchAll(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?,?\s+(20\d{2})\b/gi,
  )) {
    addDate(isoDate(Number(match[3]), MONTHS[match[2].toLowerCase()], Number(match[1])));
  }
  for (const match of raw.matchAll(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b/gi,
  )) {
    addHorizon(`${match[1].toLowerCase()} ${match[2]}`);
  }
  if (/\b(end of (the )?year|year[- ]end|eoy)\b/i.test(raw)) addHorizon("year-end");
  if (/\bthis week\b/i.test(raw)) addHorizon("this-week");
  if (/\bthis month\b/i.test(raw)) addHorizon("this-month");
  if (/\btoday\b/i.test(raw)) addHorizon("today");
  if (/\btomorrow\b/i.test(raw)) addHorizon("tomorrow");

  for (const match of raw.matchAll(/\$?\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\$\d+(?:\.\d+)?\b/g)) {
    addSubject(match[0].replace(/[$,]/g, ""));
  }
  for (const match of raw.matchAll(/\b[A-Za-z][A-Za-z0-9&.-]{2,}\b/g)) {
    addSubject(match[0]);
  }

  return { text: raw, dates, horizons, subjects };
}

/** @param {ReturnType<typeof extractPostContext> | null | undefined} context */
export function contextCacheKey(context) {
  const dates = Array.isArray(context?.dates) ? context.dates.join(",") : "";
  const horizons = Array.isArray(context?.horizons) ? context.horizons.join(",") : "";
  return `${dates}|${horizons}` || "none";
}

/**
 * Kalshi contract label. Prefer the venue subtitle; otherwise documented strikes.
 * A missing strike is not guessed.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function kalshiContractLabel(market) {
  const yes = clean(market?.yesSubTitle || market?.yes_sub_title);
  if (yes) return yes;
  const type = clean(market?.strikeType || market?.strike_type).toLowerCase();
  const floor = finiteNumber(market?.floorStrike ?? market?.floor_strike);
  const cap = finiteNumber(market?.capStrike ?? market?.cap_strike);
  if (type === "greater" && floor != null) return `Above ${floor}`;
  if (type === "greater_or_equal" && floor != null) return `At least ${floor}`;
  if (type === "less" && cap != null) return `Below ${cap}`;
  if (type === "less_or_equal" && cap != null) return `At most ${cap}`;
  if (type === "between" && floor != null && cap != null) return `${floor} to ${cap}`;
  return clean(market?.question || market?.title);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Copy a unit the venue already attached to the same number.
 * A missing unit is not invented.
 * @param {string} label
 * @param {string} source
 */
function restoreVenueUnits(label, source) {
  let next = label;
  if (!next || !source) return next;
  for (const match of source.matchAll(/([$€£¥])\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/g)) {
    const unit = match[1];
    const amount = match[2];
    const bare = new RegExp(`(?<![${unit}\\d.,])${escapeRegExp(amount)}(?![\\d])`);
    if (!next.includes(`${unit}${amount}`) && bare.test(next)) next = next.replace(bare, `${unit}${amount}`);
  }
  for (const match of source.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
    const amount = match[1];
    const bare = new RegExp(`(?<![\\d.])${escapeRegExp(amount)}(?![\\d%])`);
    if (!next.includes(`${amount}%`) && bare.test(next)) next = next.replace(bare, `${amount}%`);
  }
  return next;
}

/**
 * Threshold words sitting immediately before a unitized amount in the question.
 * @param {string} question
 * @param {string} amount
 */
function thresholdWording(question, amount) {
  if (!question || !amount) return "";
  const index = question.indexOf(amount);
  if (index < 0) return "";
  const before = question.slice(Math.max(0, index - 28), index);
  const match = before.match(
    /\b(reach|dip to|hit|above|below|over|under|at least|at most|more than|less than|or above|or below)\s+$/i,
  );
  return match ? match[1] : "";
}

/**
 * Polymarket contract label. Prefer groupItemTitle, then restore units and
 * threshold wording already present on the child question.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function polymarketContractLabel(market) {
  const group = clean(market?.groupItemTitle);
  const question = clean(market?.question || market?.title);
  if (!group) return question || clean(market?.contractLabel);
  let label = restoreVenueUnits(group, question);
  const unitized = label.match(/[$€£¥]\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?%/);
  if (unitized) {
    const wording = thresholdWording(question, unitized[0]);
    if (wording && !new RegExp(`\\b${escapeRegExp(wording)}\\b`, "i").test(label)) {
      const arrow = label.match(/^([↑↓]\s*)/);
      label = arrow ? `${arrow[1]}${wording} ${label.slice(arrow[1].length)}` : `${wording} ${label}`;
    }
  }
  return label;
}

/**
 * Raw contract value already stored on the selected market.
 * A missing value is not guessed from the question.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function popupContractValue(market) {
  const group = clean(market?.groupItemTitle || market?.group_item_title);
  if (group && group !== "__") return group;
  const yes = clean(market?.yesSubTitle || market?.yes_sub_title || market?.yesSubtitle);
  if (yes && yes !== "__") return yes;
  return "";
}

const UP_DIRECTION =
  /^(?:↑|⬆)|(?:\bor above\b|\bat least\b|\babove\b|\bover\b|\bmore than\b|\breach\b|\(HIGH\))/i;
const DOWN_DIRECTION =
  /^(?:↓|⬇)|(?:\bor below\b|\bat most\b|\bbelow\b|\bunder\b|\bless than\b|\bdip to\b|\bdip\b|\(LOW\))/i;

/**
 * Whether the viewed market is above or below its strike.
 * Up covers above and at-or-above. Down covers below and at-or-below.
 * A range or a value with no direction stays blank.
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {"up" | "down" | null}
 */
export function popupStrikeDirection(market) {
  const type = clean(market?.strikeType || market?.strike_type).toLowerCase();
  if (type === "between") return null;
  if (type === "greater" || type === "greater_or_equal") return "up";
  if (type === "less" || type === "less_or_equal") return "down";
  const raw = popupContractValue(market);
  if (/^↑/.test(raw)) return "up";
  if (/^↓/.test(raw)) return "down";
  const text = [raw, market?.contractLabel, market?.yesSubTitle, market?.yes_sub_title, market?.question]
    .map((part) => clean(part))
    .filter(Boolean)
    .join(" ");
  if (!text) return null;
  if (DOWN_DIRECTION.test(text)) return "down";
  if (UP_DIRECTION.test(text)) return "up";
  return null;
}

/**
 * Strike amount shown beside the popup arrow.
 * A leading venue arrow and an attached dollar sign are left off.
 * A longer label such as "$100,000 or above" keeps only the strike.
 * @param {unknown} raw
 * @param {"up" | "down" | null} [direction]
 */
export function popupTitleStrikeAmount(raw, direction = null) {
  const text = clean(raw);
  if (!text) return "";
  const hadArrow = /^[↑↓⬆⬇]/.test(text);
  let stripped = text.replace(/^[↑↓⬆⬇]\s*/, "").trim();
  if (hadArrow) stripped = stripped.replace(/^\$/, "");
  if (direction && /\b(?:or above|or below|above|below|at least|at most|reach|dip)\b/i.test(stripped)) {
    const token = stripped.match(/\$?\d[\d,]*(?:\.\d+)?\s*[TBMK%]?/i);
    if (token) return token[0].replace(/^\$/, "").replace(/\s+/g, "");
  }
  return stripped;
}

/**
 * Strike shown with the popup title.
 * Direction picks the up or down arrow. The amount is the viewed strike.
 * @param {Record<string, unknown> | null | undefined} market
 * @returns {{ direction: "up" | "down" | null, amount: string }}
 */
export function popupTitleStrike(market) {
  const raw = popupContractValue(market);
  if (!raw) return { direction: null, amount: "" };
  const direction = popupStrikeDirection(market);
  return { direction, amount: popupTitleStrikeAmount(raw, direction) };
}

/**
 * Contract value as shown in the popup title.
 * The caret is not used. The returned text is the strike amount only.
 * @param {Record<string, unknown> | null | undefined} market
 */
export function popupTitleContractValue(market) {
  return popupTitleStrike(market).amount;
}

/**
 * Replace a venue placeholder with the selected contract value.
 * Leave the blank when the market has no value.
 * @param {unknown} title
 * @param {unknown} value
 */
export function fillEventTitlePlaceholder(title, value) {
  const text = clean(title);
  const replacement = clean(value);
  if (!text.includes("__") || !replacement) return text;
  return text.split("__").join(replacement);
}

/**
 * Countdown until the selected market closes.
 * @param {unknown} closeAt
 * @param {number} [now]
 * @param {boolean} [closed]
 */
export function marketCloseCountdown(closeAt, now = Date.now(), closed = false) {
  const closeMs = typeof closeAt === "number" ? closeAt : Date.parse(String(closeAt || ""));
  if (closed || (Number.isFinite(closeMs) && closeMs <= now)) return "Closed";
  if (!Number.isFinite(closeMs)) return "";
  const minutes = Math.floor((closeMs - now) / 60000);
  if (minutes < 1) return "Closes in under a minute";
  const days = Math.floor(minutes / (60 * 24));
  const hours = Math.floor((minutes % (60 * 24)) / 60);
  const mins = minutes % 60;
  if (days > 0) return `Closes in ${days}d ${hours}h`;
  if (hours > 0) return `Closes in ${hours}h ${mins}m`;
  return `Closes in ${mins}m`;
}

/** @param {Record<string, unknown> | null | undefined} market */
export function contractStrikeValue(market) {
  const floor = finiteNumber(market?.floorStrike ?? market?.floor_strike);
  if (floor != null) return floor;
  const cap = finiteNumber(market?.capStrike ?? market?.cap_strike);
  if (cap != null) return cap;
  const label = clean(market?.contractLabel || market?.groupItemTitle || market?.yesSubTitle || market?.yes_sub_title);
  const found = label.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return found ? Number(found[0]) : null;
}

function childId(venue, market) {
  if (venue === "kalshi") return clean(market?.ticker);
  return clean(market?.conditionId);
}

/**
 * Strongest child first. Remaining children keep strike order when comparable,
 * otherwise the venue order. Deduped by Kalshi ticker or Polymarket condition ID.
 * @param {"polymarket" | "kalshi"} venue
 * @param {Array<Record<string, unknown>>} markets
 * @param {string} bestId
 */
export function orderEventChildren(venue, markets, bestId) {
  const seen = new Set();
  const unique = [];
  for (const market of Array.isArray(markets) ? markets : []) {
    const id = childId(venue, market);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(market);
  }
  const bestIndex = unique.findIndex((market) => childId(venue, market) === bestId);
  const best = bestIndex >= 0 ? unique[bestIndex] : unique[0];
  const rest = unique.filter((market) => market !== best);
  const strikes = rest.map((market) => contractStrikeValue(market));
  const comparable = rest.length > 0 && strikes.every((value) => value != null);
  if (comparable) {
    rest.sort((a, b) => contractStrikeValue(a) - contractStrikeValue(b));
  }
  return best ? [best, ...rest] : rest;
}

function blobOf(parts) {
  return parts.map((part) => clean(part)).filter(Boolean).join(" · ");
}

function dateTokens(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return [iso];
  const year = match[1];
  const month = Number(match[2]);
  const day = Number(match[3]);
  const names = Object.entries(MONTHS)
    .filter(([, value]) => value === month)
    .map(([name]) => name);
  const tokens = [iso, `${month}/${day}/${year}`, `${month}/${day}`];
  for (const name of names) {
    tokens.push(`${name} ${day}`);
    tokens.push(`${name} ${day}, ${year}`);
    tokens.push(`${name} ${day} ${year}`);
  }
  return tokens;
}

function textHasDate(text, iso) {
  const hay = text.toLowerCase();
  return dateTokens(iso).some((token) => hay.includes(token.toLowerCase()));
}

/**
 * @param {Record<string, unknown>} event
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function eventMatchesContextDate(event, context) {
  const dates = Array.isArray(context?.dates) ? context.dates : [];
  if (!dates.length) return false;
  const childText = (Array.isArray(event?.markets) ? event.markets : [])
    .slice(0, 16)
    .map((child) => blobOf([child?.question, child?.contractLabel, child?.groupItemTitle, child?.yesSubTitle]))
    .join(" ");
  const text = blobOf([event?.title, event?.window, event?.subTitle, event?.strikeDate, event?.endDate, childText]);
  return dates.some((iso) => textHasDate(text, iso));
}

function subjectHits(text, context) {
  const hay = text.toLowerCase().replace(/[$,]/g, "");
  let hits = 0;
  for (const subject of context?.subjects || []) {
    const needle = String(subject || "").toLowerCase().replace(/[$,]/g, "");
    if (needle.length >= 3 && hay.includes(needle)) hits += 1;
  }
  return hits;
}

const SPECIAL_SUBJECTS = [
  { id: "dominance", re: /\bdominance\b/i },
  { id: "up-or-down", re: /\bup or down\b/i },
  { id: "satoshi", re: /\bsatoshi\b/i },
  { id: "hash", re: /\b(sha-?256|hashrate|hash rate)\b/i },
  { id: "premium", re: /\b(kimchi|premium)\b/i },
  { id: "volatility", re: /\b(volatility|vol index|bviv|dvol)\b/i },
  { id: "etf", re: /\betfs?\b/i },
  { id: "reserve", re: /\breserve\b/i },
];

const MONTH_DAY =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?\b|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const CLOCK = /\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b\d{1,2}:\d{2}\b/i;
const YEAR_END = /\b(dec(?:ember)?\.?\s+31|end of (?:the )?(?:year|20\d{2})|year[- ]end|eoy|in 20\d{2}|before 20\d{2})\b/i;

function eventSubjectText(event, children) {
  const childText = (Array.isArray(children) ? children : [])
    .slice(0, 8)
    .map((child) => blobOf([child?.question, child?.contractLabel, child?.yesSubTitle, child?.groupItemTitle]))
    .join(" ");
  return blobOf([event?.title, event?.seriesTitle, childText]);
}

function humanEventWindow(event) {
  const window = clean(event?.window || event?.subTitle || event?.strikeDate);
  if (/^\d{4}-\d{2}-\d{2}/.test(window)) return clean(event?.title);
  return blobOf([event?.title, window, event?.seriesTitle]);
}

function hasNonYearEndDay(text) {
  const matches = String(text || "").match(new RegExp(MONTH_DAY.source, "gi")) || [];
  return matches.some((token) => !/\b(?:dec(?:ember)?\.?\s+31|31\s+dec(?:ember)?)\b/i.test(token));
}

/**
 * A shared asset tag is not enough. Specialized subjects stay only when the post names them.
 * @param {Record<string, unknown>} event
 * @param {Array<Record<string, unknown>>} children
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function eventSubjectFitsPost(asset, event, children, context) {
  const eventText = eventSubjectText(event, children);
  const post = String(context?.text || "");
  for (const topic of SPECIAL_SUBJECTS) {
    if (topic.re.test(eventText) && !topic.re.test(post)) return false;
  }
  const titleVerdict = verifyRelatedMarketMatch(asset, {
    question: clean(event?.title),
    eventTitle: clean(event?.title),
    seriesTitle: clean(event?.seriesTitle),
  });
  if (!titleVerdict.ok) return false;
  const postNamesSpecial = SPECIAL_SUBJECTS.some((topic) => topic.re.test(post) && topic.re.test(eventText));
  if (postNamesSpecial) return true;
  const title = clean(event?.title);
  return /\b(price|hit|above|below|high|low|range|ath|exceed|fall|cross|reach|dip)\b/i.test(title) || /\ball[- ]time high\b/i.test(title);
}

/**
 * Keep an event only when its window fits the post.
 * A post with no date can still match a broad year or open window, but not a short clock window or another calendar day.
 * @param {Record<string, unknown>} event
 * @param {Array<Record<string, unknown>>} children
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function eventWindowFitsPost(event, children, context) {
  const text = humanEventWindow(event);
  const specificDay = hasNonYearEndDay(text) || /\b20\d{2}-\d{2}-\d{2}\b/.test(text);
  const clock = CLOCK.test(text);
  const yearEnd = YEAR_END.test(text) && !hasNonYearEndDay(text);
  const shortHorizon = (context?.horizons || []).some((horizon) => horizon === "today" || horizon === "tomorrow" || horizon === "this-week");

  if (context?.dates?.length) {
    if (eventMatchesContextDate({ ...event, title: blobOf([event?.title, text]), markets: children }, context)) return true;
    if (!specificDay && !clock) return true;
    if (yearEnd && context.dates.some((iso) => String(iso).endsWith("-12-31"))) return true;
    return false;
  }

  if ((specificDay || (clock && !yearEnd)) && !shortHorizon) return false;
  if (clock && /\bup or down\b/i.test(text) && !/\bup or down\b/i.test(context?.text || "")) return false;
  return true;
}

/**
 * Rank a Kalshi series before any event fetch. A series hit is only a candidate.
 * @param {object} asset
 * @param {{ title?: string; ticker?: string; tags?: unknown; category?: string }} series
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function scoreKalshiSeries(asset, series, context) {
  const verdict = verifyRelatedMarketMatch(asset, {
    question: series?.title || "",
    eventTitle: series?.title || "",
    seriesTitle: series?.title || "",
    ticker: series?.ticker || "",
    tags: series?.tags || [],
    category: series?.category || "",
  });
  if (!verdict.ok) return { ok: false, score: 0 };
  const text = `${series?.title || ""} ${series?.ticker || ""}`;
  let score = 8;
  if (verdict.priceLike) score += 6;
  if (/\b(price|range|above|below|close|year|eoy)\b/i.test(text)) score += 5;
  if (/\b(before|versus|vs\.?)\b/i.test(text) && !/\b(before|versus|vs\.?)\b/i.test(context?.text || "")) score -= 6;
  score += subjectHits(text, context);
  for (const horizon of context?.horizons || []) {
    if (horizon === "year-end" && /\b(eoy|year|dec)\b/i.test(text)) score += 4;
  }
  for (const iso of context?.dates || []) {
    if (textHasDate(text, iso)) score += 5;
    if (iso.endsWith("-12-31") && /\b(eoy|year|end of|range)\b/i.test(text)) score += 6;
  }
  if ((context?.horizons || []).some((horizon) => horizon === "year-end" || horizon.startsWith("december"))) {
    if (/\b(eoy|year|end of|range)\b/i.test(text)) score += 4;
  }
  return { ok: true, score };
}

/**
 * Score a verified event from its title and child metadata.
 * @param {object} asset
 * @param {Record<string, unknown>} event
 * @param {Array<Record<string, unknown>>} children
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function scoreEventGroup(asset, event, children, context) {
  const childText = (Array.isArray(children) ? children : [])
    .slice(0, 12)
    .map((child) => blobOf([child.question, child.contractLabel, child.yesSubTitle, child.groupItemTitle]))
    .join(" · ");
  const text = blobOf([event?.title, event?.window, event?.seriesTitle, childText]);
  const verdict = verifyRelatedMarketMatch(asset, {
    question: text,
    eventTitle: clean(event?.title),
    seriesTitle: clean(event?.seriesTitle),
    tags: event?.tags,
    category: event?.category,
  });
  if (!verdict.ok) return { ok: false, score: 0, reason: verdict.reason, priceLike: false };
  if (!eventSubjectFitsPost(asset, event, children, context) || !eventWindowFitsPost(event, children, context)) {
    return { ok: false, score: 0, reason: "subject-or-window", priceLike: false };
  }

  let score = 10;
  if (verdict.priceLike) score += 10;
  if (eventMatchesContextDate({ ...event, title: text, markets: children }, context)) score += 12;
  if ((context?.dates || []).some((iso) => iso.endsWith("-12-31")) && /\b(end of (the )?202\d|end of (the )?year|eoy)\b/i.test(text)) {
    score += 8;
  }
  for (const horizon of context?.horizons || []) {
    if (horizon === "year-end" && /\b(december 31|dec 31|end of (the )?202\d|end of (the )?year|year)\b/i.test(text)) score += 6;
    else if (text.toLowerCase().includes(String(horizon).replace("-", " "))) score += 3;
  }
  score += Math.min(8, subjectHits(text, context));
  const post = String(context?.text || "").toLowerCase();
  const title = String(event?.title || "").toLowerCase();
  for (const other of ["gold", "silver", "s&p", "spx", "ethereum", "nasdaq", "oil"]) {
    if (title.includes(other) && !post.includes(other)) score -= 10;
  }
  const volume = (Array.isArray(children) ? children : []).reduce((sum, child) => sum + (Number(child.volume) || 0), 0);
  score += Math.min(5, Math.log10(volume + 1));
  return { ok: true, score, reason: verdict.reason, priceLike: verdict.priceLike, volume };
}

/**
 * Score one child against the post context.
 * @param {Record<string, unknown>} child
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function scoreEventChild(child, context) {
  const text = blobOf([child?.question, child?.contractLabel, child?.yesSubTitle, child?.groupItemTitle]);
  let score = 0;
  if (/\b(price|hit|above|below|close|range|high|low)\b/i.test(text)) score += 3;
  if (eventMatchesContextDate({ title: text }, context)) score += 6;
  score += subjectHits(text, context) * 2;
  score += Math.min(3, Math.log10((Number(child?.volume) || 0) + 1));
  return score;
}

/**
 * Keep date-matching events when the post names a date and at least one event matches.
 * Neighboring dates stay out of that set.
 * @param {Array<Record<string, unknown>>} events
 * @param {ReturnType<typeof extractPostContext>} context
 */
export function preferContextDates(events, context) {
  const list = Array.isArray(events) ? events : [];
  if (!context?.dates?.length) return list;
  const matched = list.filter((event) => eventMatchesContextDate(event, context));
  return matched.length ? matched : list;
}

/**
 * Retry only when a venue is unavailable. A valid empty venue is not a retry.
 * @param {Array<{ polymarket?: { status?: string | null } | null; kalshi?: { status?: string | null } | null }>} results
 */
export function shouldRetryRelatedLookup(results) {
  return (Array.isArray(results) ? results : []).some(
    (row) => row?.polymarket?.status === "unavailable" || row?.kalshi?.status === "unavailable",
  );
}
