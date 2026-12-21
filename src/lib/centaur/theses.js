/**
 * Normalize Centaur thesis reads. Thesis text is derived from untrusted social
 * posts: strip tags and decode entities, never treat it as markup.
 */

import { sourceText } from "@/lib/centaur/sourceText";

function cleanText(value) {
  const text = sourceText(value).replace(/\r\n/g, "\n").trim();
  return text || null;
}

function paragraphs(value) {
  const text = cleanText(value);
  if (!text) return [];
  return text
    .split(/\n{2,}/)
    .map((part) => part.replace(/\n/g, " ").replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function isoOrNull(value) {
  const text = String(value || "").trim();
  return text || null;
}

/**
 * @param {unknown} row
 * @param {number | null} [assetId]
 */
export function normalizeThesisSummary(row, assetId = null) {
  if (!row || typeof row !== "object") return null;
  const rec = /** @type {Record<string, unknown>} */ (row);
  const id = positiveId(rec.id);
  if (!id) return null;
  const rowAssetId = positiveId(rec.assetId) || assetId;
  return {
    id,
    assetId: rowAssetId,
    kind: rec.kind == null ? null : String(rec.kind),
    side: rec.side == null ? null : String(rec.side),
    title: cleanText(rec.title),
    statement: cleanText(rec.statement),
    statementParagraphs: paragraphs(rec.statement),
    category: rec.category == null ? null : String(rec.category),
    horizon: rec.horizon == null ? null : String(rec.horizon),
    mustBeTrue: cleanText(rec.mustBeTrue),
    mustBeTrueParagraphs: paragraphs(rec.mustBeTrue),
    wrongIf: cleanText(rec.wrongIf),
    wrongIfParagraphs: paragraphs(rec.wrongIf),
    status: rec.status == null ? null : String(rec.status),
    backerCount: Number.isFinite(Number(rec.backerCount)) ? Number(rec.backerCount) : null,
    firstVoicedAt: isoOrNull(rec.firstVoicedAt),
    lastSupportAt: isoOrNull(rec.lastSupportAt),
  };
}

/**
 * @param {unknown} generation
 */
export function normalizeThesisGeneration(generation) {
  if (!generation || typeof generation !== "object") return null;
  const rec = /** @type {Record<string, unknown>} */ (generation);
  return {
    id: positiveId(rec.id),
    asOfDay: rec.asOfDay == null || rec.asOfDay === "" ? null : String(rec.asOfDay),
    activatedAt: isoOrNull(rec.activatedAt),
    finalizedAt: isoOrNull(rec.finalizedAt),
    dirty: rec.dirty === true,
    state: rec.state == null ? null : String(rec.state),
  };
}

/**
 * @param {unknown} backer
 */
function normalizeBacker(backer) {
  if (!backer || typeof backer !== "object") return null;
  const rec = /** @type {Record<string, unknown>} */ (backer);
  const traderId = positiveId(rec.traderId);
  const traderName = cleanText(rec.traderName);
  if (!traderId && !traderName) return null;
  return {
    traderId,
    traderName,
    lastSupportAt: isoOrNull(rec.lastSupportAt),
  };
}

/**
 * Keep a thesis only when it belongs to the requested Centaur asset.
 * @param {ReturnType<typeof normalizeThesisSummary>} thesis
 * @param {number} assetId
 */
export function thesisMatchesAsset(thesis, assetId) {
  if (!thesis) return false;
  if (thesis.assetId == null) return true;
  return thesis.assetId === assetId;
}

/**
 * @param {unknown} data
 * @param {number} assetId
 */
export function normalizeAssetTheses(data, assetId) {
  const rec = data && typeof data === "object" ? /** @type {Record<string, unknown>} */ (data) : {};
  const returnedAssetId = positiveId(rec.assetId);
  if (returnedAssetId && returnedAssetId !== assetId) {
    return {
      assetId,
      mismatch: true,
      generation: null,
      theses: [],
    };
  }
  const theses = (Array.isArray(rec.theses) ? rec.theses : [])
    .map((row) => normalizeThesisSummary(row, assetId))
    .filter((row) => thesisMatchesAsset(row, assetId));
  return {
    assetId,
    mismatch: false,
    generation: normalizeThesisGeneration(rec.generation),
    theses,
  };
}

/**
 * First page of GET /v2/theses/{thesisId}. Later pages omit thesis and backers.
 * @param {unknown} data
 * @param {number} assetId
 */
export function normalizeThesisDetail(data, assetId) {
  const rec = data && typeof data === "object" ? /** @type {Record<string, unknown>} */ (data) : {};
  const thesis = normalizeThesisSummary(rec.thesis, assetId);
  if (!thesisMatchesAsset(thesis, assetId)) {
    return {
      thesis: null,
      generation: normalizeThesisGeneration(rec.generation),
      backers: [],
      contextNote: null,
      mismatch: true,
    };
  }
  const backerBlock = rec.backers && typeof rec.backers === "object" ? rec.backers : {};
  const items = Array.isArray(backerBlock.items) ? backerBlock.items : [];
  const note = rec.contextNote && typeof rec.contextNote === "object" ? rec.contextNote : null;
  const citations = Array.isArray(note?.citations)
    ? note.citations
        .map((row) => {
          if (!row || typeof row !== "object") return null;
          const title = cleanText(row.title);
          const url = String(row.url || "").trim();
          if (!title && !url) return null;
          return {
            title,
            url: /^https?:\/\//i.test(url) ? url : null,
            publishedOn: row.publishedOn == null ? null : String(row.publishedOn),
          };
        })
        .filter(Boolean)
    : [];
  return {
    thesis,
    generation: normalizeThesisGeneration(rec.generation),
    backers: items.map(normalizeBacker).filter(Boolean),
    contextNote: note
      ? {
          text: cleanText(note.text),
          paragraphs: paragraphs(note.text),
          checkedAt: isoOrNull(note.checkedAt),
          citations,
        }
      : null,
    mismatch: false,
  };
}

export function thesisAuthorLine(backers) {
  const names = [];
  const seen = new Set();
  for (const backer of Array.isArray(backers) ? backers : []) {
    const name = String(backer?.traderName || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length >= 3) break;
  }
  return names.join(", ") || null;
}
