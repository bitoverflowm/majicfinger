import assert from "node:assert/strict";
import { sourceText } from "./sourceText.js";

assert.equal(sourceText(null), "");
assert.equal(sourceText(""), "");
assert.equal(sourceText("<b>ETH</b> &amp; BTC"), "ETH & BTC");
assert.equal(sourceText("A &lt; B &gt; C"), "A < B > C");
assert.equal(sourceText("plain"), "plain");

console.log("centaur/sourceText.node.test.js: ok");
