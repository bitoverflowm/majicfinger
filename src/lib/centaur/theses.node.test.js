import assert from "node:assert/strict";
import {
  normalizeAssetTheses,
  normalizeThesisDetail,
  normalizeThesisSummary,
  thesisAuthorLine,
} from "./theses.js";

const dirty = normalizeThesisSummary(
  {
    id: 518,
    assetId: 10,
    title: "<b>ETH holds</b>",
    statement: "First paragraph.\n\nSecond &amp; last.",
    mustBeTrue: "Flows stay positive.",
    wrongIf: null,
  },
  10,
);
assert.equal(dirty.title, "ETH holds");
assert.deepEqual(dirty.statementParagraphs, ["First paragraph.", "Second & last."]);
assert.deepEqual(dirty.mustBeTrueParagraphs, ["Flows stay positive."]);
assert.equal(dirty.wrongIf, null);

const listed = normalizeAssetTheses(
  {
    assetId: 10,
    generation: { id: 3, asOfDay: "2026-12-20", dirty: false },
    theses: [
      { id: 1, assetId: 10, title: "Keep", statement: "On this asset." },
      { id: 2, assetId: 99, title: "Drop", statement: "Other asset." },
    ],
  },
  10,
);
assert.equal(listed.mismatch, false);
assert.equal(listed.theses.length, 1);
assert.equal(listed.theses[0].id, 1);
assert.equal(listed.generation.asOfDay, "2026-12-20");

const mismatch = normalizeAssetTheses({ assetId: 99, theses: [{ id: 1, title: "Nope" }] }, 10);
assert.equal(mismatch.mismatch, true);
assert.equal(mismatch.theses.length, 0);

const detail = normalizeThesisDetail(
  {
    thesis: { id: 1, assetId: 10, title: "Lead", statement: "Body" },
    backers: { items: [{ traderId: 7, traderName: "Ada" }, { traderId: 8, traderName: "<i>Bea</i>" }] },
    contextNote: {
      text: "Check note",
      citations: [{ title: "Source", url: "https://example.com/a" }, { title: "Bad", url: "javascript:alert(1)" }],
    },
  },
  10,
);
assert.equal(detail.mismatch, false);
assert.equal(detail.backers[1].traderName, "Bea");
assert.equal(detail.contextNote.citations[0].url, "https://example.com/a");
assert.equal(detail.contextNote.citations[1].url, null);
assert.equal(thesisAuthorLine(detail.backers), "Ada, Bea");

const wrongAsset = normalizeThesisDetail({ thesis: { id: 1, assetId: 99, title: "Other" } }, 10);
assert.equal(wrongAsset.mismatch, true);
assert.equal(wrongAsset.thesis, null);

console.log("centaur/theses.node.test.js: ok");
