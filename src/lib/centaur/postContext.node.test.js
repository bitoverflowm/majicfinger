import assert from "node:assert/strict";
import {
  normalizeFeedItem,
  postTextSegments,
  quoteContext,
  replyLabel,
  shouldHideMediaUrl,
  sourceImageUrls,
  validatedMediaUrl,
} from "./postContext.js";

const tonyImage =
  "https://centaur-telegram-assets-prod.s3.eu-west-1.amazonaws.com/attachments/x/2134932636061573484/2134914675682738176.jpg";
const heisenbergImages = [
  "https://centaur-telegram-assets-prod.s3.eu-west-1.amazonaws.com/attachments/x/2134833715767603595/2134833428218753024.png",
  "https://centaur-telegram-assets-prod.s3.eu-west-1.amazonaws.com/attachments/x/2134833715767603595/2134833496476827648.jpg",
  "https://centaur-telegram-assets-prod.s3.eu-west-1.amazonaws.com/attachments/x/2134833715767603595/2134833496489426944.jpg",
];

const tony = normalizeFeedItem({
  id: "d97ac9c7-6c4b-41f5-ba94-c570694d1025",
  source: {
    platform: "X",
    url: "https://x.com/CryptoTony__/status/2134932636061573484",
    text: "$ETH - Update \n\nWe are now below the range high again, so while below $1540, i am looking for moves down to $1410. https://t.co/8RAaqosBDr",
    attachments: [{ type: "image", url: tonyImage }],
    x: {
      urls: [
        {
          url: "https://t.co/8RAaqosBDr",
          displayUrl: "pic.x.com/8RAaqosBDr",
          attachmentUrls: [tonyImage],
        },
      ],
      replyTo: null,
      quote: null,
    },
  },
});

const heisenberg = normalizeFeedItem({
  id: "096bde9f-ed6f-412e-ba59-a949653d89de",
  source: {
    platform: "X",
    url: "https://x.com/Mr_Derivatives/status/2134833715767603595",
    text: "$PLTR Giving me $PANW vibes here...\n\nWatch for a similar breakout towards new ATH's.  \n\nDid some similar charting of PANW to DELL and COST to LLY in the past. Worked out at the end. https://t.co/hhXsazMCYJ",
    attachments: heisenbergImages.map((url) => ({ type: "image", url })),
    x: {
      urls: [
        {
          url: "https://t.co/hhXsazMCYJ",
          displayUrl: "pic.x.com/hhXsazMCYJ",
          attachmentUrls: heisenbergImages,
        },
      ],
      replyTo: null,
      quote: null,
    },
  },
});

assert.equal(tony.source.x.quote, null);
assert.equal(tony.source.x.replyTo, null);
assert.equal(tony.source.x.urls[0].displayUrl, "pic.x.com/8RAaqosBDr");
assert.deepEqual(tony.source.x.urls[0].attachmentUrls, [tonyImage]);
assert.deepEqual(sourceImageUrls(tony.source), [tonyImage]);
assert.equal(heisenberg.source.x.quote, null);
assert.equal(heisenberg.source.x.replyTo, null);
assert.equal(heisenberg.source.attachments.length, 3);
assert.deepEqual(sourceImageUrls(heisenberg.source), heisenbergImages);

const tonyBefore = postTextSegments(tony.source);
assert.equal(tonyBefore.some((segment) => segment.type === "link" && segment.label === "pic.x.com/8RAaqosBDr" && segment.href === "https://t.co/8RAaqosBDr"), true);
const tonyLoaded = postTextSegments(tony.source, { loaded: [tonyImage] });
assert.equal(tonyLoaded.some((segment) => segment.type === "link"), false);
assert.equal(tonyLoaded.some((segment) => segment.type === "hidden" && segment.url === "https://t.co/8RAaqosBDr"), true);

const heisenbergPartial = postTextSegments(heisenberg.source, { loaded: heisenbergImages.slice(0, 2) });
assert.equal(heisenbergPartial.some((segment) => segment.type === "link" && segment.url === "https://t.co/hhXsazMCYJ"), true);
const heisenbergFailed = postTextSegments(heisenberg.source, { loaded: heisenbergImages, failed: [heisenbergImages[2]] });
assert.equal(heisenbergFailed.some((segment) => segment.type === "link" && segment.label === "pic.x.com/hhXsazMCYJ"), true);
assert.equal(shouldHideMediaUrl(heisenberg.source.x.urls[0], heisenbergImages, []), true);

const plain = normalizeFeedItem({
  source: {
    text: "Agree with Brian https://t.co/gnctthnkrA",
    x: {
      urls: [{ url: "https://t.co/gnctthnkrA", displayUrl: "x.com/brian_armstron…", attachmentUrls: [] }],
      quote: null,
      replyTo: null,
    },
  },
});
const plainSegments = postTextSegments(plain.source, { loaded: ["https://example.com/x.jpg"] });
assert.deepEqual(
  plainSegments.filter((segment) => segment.type === "link"),
  [{ type: "link", href: "https://t.co/gnctthnkrA", label: "x.com/brian_armstron…", url: "https://t.co/gnctthnkrA" }],
);

const bare = postTextSegments({ text: "Read https://example.com/note" });
assert.equal(bare.some((segment) => segment.type === "link" && segment.label === "https://example.com/note" && segment.href === "https://example.com/note"), true);

assert.equal(validatedMediaUrl("https://evil.example/chart.png"), "");
assert.equal(validatedMediaUrl("http://centaur-telegram-assets-prod.s3.eu-west-1.amazonaws.com/a.jpg"), "");

const quoted = normalizeFeedItem({
  source: {
    text: "Have to agree",
    x: {
      urls: [],
      replyTo: null,
      quote: {
        status: "available",
        post: {
          url: "https://x.com/i/status/2134862061821899155",
          text: "Looks like the consensus on X is that everyone is shorting $ANT.",
          identity: { displayName: "CK Capital", handle: "CKCapitalxx" },
        },
      },
    },
  },
});
assert.deepEqual(quoteContext(quoted.source), {
  available: true,
  author: "CK Capital",
  handle: "CKCapitalxx",
  excerpt: "Looks like the consensus on X is that everyone is shorting $ANT.",
  permalink: "https://x.com/i/status/2134862061821899155",
});

const missing = normalizeFeedItem({
  source: {
    text: "Agree https://t.co/z9UaVqA1tG",
    x: {
      urls: [],
      replyTo: null,
      quote: {
        status: "unavailable",
        tweetId: "2133989696456040864",
        url: "https://x.com/i/status/2133989696456040864",
      },
    },
  },
});
assert.equal(quoteContext(missing.source).available, false);
assert.equal(quoteContext(missing.source).permalink, "https://x.com/i/status/2133989696456040864");
assert.equal(JSON.stringify(quoteContext(missing.source)).toLowerCase().includes("repost"), false);

assert.equal(replyLabel({ x: { replyTo: { handle: "Nesquickie89" } } }), "Replying to @Nesquickie89");
assert.equal(replyLabel({ x: { replyTo: { handle: null, tweetId: "1" } } }), "Replying to a post");
assert.equal(replyLabel({ x: { replyTo: null } }), "");

const dropped = normalizeFeedItem({
  source: {
    text: "keep",
    attachments: [{ type: "image", url: tonyImage }],
    x: { urls: [{ url: "https://t.co/8RAaqosBDr", displayUrl: "pic.x.com/8RAaqosBDr", attachmentUrls: [tonyImage] }], quote: null, replyTo: null },
  },
});
assert.equal(dropped.source.attachments[0].url, tonyImage);
assert.equal(dropped.source.x.urls[0].attachmentUrls[0], tonyImage);

console.log("centaur/postContext.node.test.js: ok");
