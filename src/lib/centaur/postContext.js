/**
 * Preserve Centaur post context from the existing feed payload.
 * Media, quotes, and replies come only from source fields, never from link text.
 */

import { sourceText } from "./sourceText.js";

const MEDIA_HOST = "centaur-telegram-assets-prod.s3.eu-west-1.amazonaws.com";
const BARE_URL = /https?:\/\/[^\s<>"']+/gi;

function clean(value) {
  return String(value || "").trim();
}

/** @param {unknown} url */
export function safeHttpUrl(url) {
  const value = clean(url);
  if (!/^https?:\/\//i.test(value)) return "";
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/** @param {unknown} url */
export function validatedMediaUrl(url) {
  const value = clean(url);
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return "";
    if (parsed.hostname !== MEDIA_HOST) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function normalizeAttachment(row) {
  if (!row || typeof row !== "object") return null;
  const type = clean(row.type).toLowerCase();
  const url = clean(row.url);
  if (!type && !url) return null;
  return { type: type || null, url: url || null };
}

function normalizeUrlEntry(row) {
  if (!row || typeof row !== "object") return null;
  const url = clean(row.url);
  if (!url) return null;
  const attachmentUrls = Array.isArray(row.attachmentUrls)
    ? row.attachmentUrls.map((value) => clean(value)).filter(Boolean)
    : [];
  return {
    url,
    displayUrl: clean(row.displayUrl) || null,
    attachmentUrls,
  };
}

function normalizeIdentity(identity) {
  if (!identity || typeof identity !== "object") return null;
  return {
    platform: clean(identity.platform) || null,
    sourceIdentityId: clean(identity.sourceIdentityId) || null,
    displayName: clean(identity.displayName) || null,
    handle: clean(identity.handle) || null,
    avatarUrl: clean(identity.avatarUrl) || null,
    profileUrl: clean(identity.profileUrl) || null,
    audienceCount: identity.audienceCount ?? null,
  };
}

function normalizeQuote(quote) {
  if (!quote || typeof quote !== "object") return null;
  const status = clean(quote.status).toLowerCase() || null;
  const post = quote.post && typeof quote.post === "object" ? quote.post : null;
  return {
    status,
    tweetId: clean(quote.tweetId || post?.tweetId) || null,
    url: clean(quote.url || post?.url) || null,
    post: post
      ? {
          tweetId: clean(post.tweetId) || null,
          url: clean(post.url) || null,
          writtenAt: clean(post.writtenAt) || null,
          text: post.text == null ? null : String(post.text),
          identity: normalizeIdentity(post.identity),
          attachments: Array.isArray(post.attachments)
            ? post.attachments.map(normalizeAttachment).filter(Boolean)
            : [],
          urls: Array.isArray(post.urls) ? post.urls.map(normalizeUrlEntry).filter(Boolean) : [],
        }
      : null,
  };
}

function normalizeReplyTo(replyTo) {
  if (!replyTo || typeof replyTo !== "object") return null;
  return {
    tweetId: clean(replyTo.tweetId) || null,
    userId: clean(replyTo.userId) || null,
    handle: clean(replyTo.handle) || null,
  };
}

/** @param {Record<string, unknown> | null | undefined} source */
export function normalizeFeedSource(source) {
  if (!source || typeof source !== "object") return source ?? null;
  const x = source.x && typeof source.x === "object" ? source.x : null;
  return {
    ...source,
    attachments: Array.isArray(source.attachments)
      ? source.attachments.map(normalizeAttachment).filter(Boolean)
      : [],
    x: x
      ? {
          ...x,
          urls: Array.isArray(x.urls) ? x.urls.map(normalizeUrlEntry).filter(Boolean) : [],
          quote: normalizeQuote(x.quote),
          replyTo: normalizeReplyTo(x.replyTo),
        }
      : source.x ?? null,
  };
}

/** @param {Record<string, unknown> | null | undefined} item */
export function normalizeFeedItem(item) {
  if (!item || typeof item !== "object") return item;
  return {
    ...item,
    source: normalizeFeedSource(item.source),
  };
}

/** @param {unknown} results */
export function normalizeFeedResults(results) {
  return (Array.isArray(results) ? results : []).map((item) => normalizeFeedItem(item));
}

function imageAttachments(source) {
  const rows = Array.isArray(source?.attachments) ? source.attachments : [];
  return rows
    .filter((row) => clean(row?.type).toLowerCase() === "image")
    .map((row) => validatedMediaUrl(row?.url))
    .filter(Boolean);
}

/** @param {Record<string, unknown> | null | undefined} source */
export function sourceImageUrls(source) {
  const seen = new Set();
  const urls = [];
  for (const url of imageAttachments(source)) {
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  const entries = Array.isArray(source?.x?.urls) ? source.x.urls : [];
  for (const entry of entries) {
    for (const raw of entry?.attachmentUrls || []) {
      const url = validatedMediaUrl(raw);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

function supportedAttachmentUrls(entry) {
  const raw = Array.isArray(entry?.attachmentUrls) ? entry.attachmentUrls : [];
  if (!raw.length) return [];
  const supported = raw.map((url) => validatedMediaUrl(url)).filter(Boolean);
  if (supported.length !== raw.length) return [];
  return supported;
}

/**
 * Hide a terminal media URL only after every image for that URL has loaded.
 * @param {{ attachmentUrls?: string[] } | null | undefined} entry
 * @param {Set<string> | string[]} loaded
 * @param {Set<string> | string[]} failed
 */
export function shouldHideMediaUrl(entry, loaded, failed) {
  const urls = supportedAttachmentUrls(entry);
  if (!urls.length) return false;
  const loadedSet = loaded instanceof Set ? loaded : new Set(loaded || []);
  const failedSet = failed instanceof Set ? failed : new Set(failed || []);
  if (urls.some((url) => failedSet.has(url))) return false;
  return urls.every((url) => loadedSet.has(url));
}

function metadataUrls(source) {
  return Array.isArray(source?.x?.urls) ? source.x.urls.filter((row) => clean(row?.url)) : [];
}

/**
 * @param {Record<string, unknown> | null | undefined} source
 * @param {{ loaded?: Set<string> | string[], failed?: Set<string> | string[] }} [media]
 */
export function postTextSegments(source, media = {}) {
  const text = sourceText(source?.text);
  if (!text) return [];
  const loaded = media.loaded || [];
  const failed = media.failed || [];
  const entries = metadataUrls(source);
  const byUrl = new Map(entries.map((entry) => [entry.url, entry]));
  const matches = [];

  for (const entry of entries) {
    let from = 0;
    while (from < text.length) {
      const index = text.indexOf(entry.url, from);
      if (index < 0) break;
      matches.push({ index, length: entry.url.length, entry, raw: entry.url });
      from = index + entry.url.length;
    }
  }

  BARE_URL.lastIndex = 0;
  let bare;
  while ((bare = BARE_URL.exec(text))) {
    const raw = bare[0].replace(/[),.;!?]+$/, "");
    const index = bare.index;
    const covered = matches.some((match) => index >= match.index && index < match.index + match.length);
    if (covered || byUrl.has(raw)) continue;
    matches.push({ index, length: raw.length, entry: null, raw });
  }

  matches.sort((a, b) => a.index - b.index || b.length - a.length);
  const segments = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.index < cursor) continue;
    if (match.index > cursor) segments.push({ type: "text", text: text.slice(cursor, match.index) });
    const entry = match.entry;
    if (entry && shouldHideMediaUrl(entry, loaded, failed)) {
      segments.push({ type: "hidden", url: entry.url });
    } else if (entry) {
      const href = safeHttpUrl(entry.url);
      segments.push({
        type: "link",
        href: href || "",
        label: clean(entry.displayUrl) || entry.url,
        url: entry.url,
      });
    } else {
      const href = safeHttpUrl(match.raw);
      segments.push({
        type: "link",
        href: href || "",
        label: match.raw,
        url: match.raw,
      });
    }
    cursor = match.index + match.length;
  }
  if (cursor < text.length) segments.push({ type: "text", text: text.slice(cursor) });
  return segments;
}

/** @param {Record<string, unknown> | null | undefined} source */
export function replyLabel(source) {
  const replyTo = source?.x?.replyTo;
  if (!replyTo || typeof replyTo !== "object") return "";
  const handle = clean(replyTo.handle).replace(/^@/, "");
  return handle ? `Replying to @${handle}` : "Replying to a post";
}

/** @param {Record<string, unknown> | null | undefined} source */
export function quoteContext(source) {
  const quote = source?.x?.quote;
  if (!quote || typeof quote !== "object") return null;
  const status = clean(quote.status).toLowerCase();
  const permalink = safeHttpUrl(quote.post?.url || quote.url);
  if (status === "available" && quote.post) {
    const identity = quote.post.identity || {};
    return {
      available: true,
      author: clean(identity.displayName) || clean(identity.handle) || "Quoted post",
      handle: clean(identity.handle).replace(/^@/, ""),
      excerpt: sourceText(quote.post.text),
      permalink,
    };
  }
  return {
    available: false,
    author: "",
    handle: "",
    excerpt: "",
    permalink,
  };
}
