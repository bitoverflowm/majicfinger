import assert from "node:assert/strict";
import {
  checkAnonymousIpRateLimit,
  isLocalOrPrivateClientIp,
} from "./anonymousIpRateLimit.js";

assert.equal(isLocalOrPrivateClientIp("127.0.0.1"), true);
assert.equal(isLocalOrPrivateClientIp("::1"), true);
assert.equal(isLocalOrPrivateClientIp("::ffff:127.0.0.1"), true);
assert.equal(isLocalOrPrivateClientIp("10.0.0.8"), true);
assert.equal(isLocalOrPrivateClientIp("192.168.1.20"), true);
assert.equal(isLocalOrPrivateClientIp("172.16.4.2"), true);
assert.equal(isLocalOrPrivateClientIp("172.31.255.1"), true);
assert.equal(isLocalOrPrivateClientIp("172.15.0.1"), false);
assert.equal(isLocalOrPrivateClientIp("8.8.8.8"), false);
assert.equal(isLocalOrPrivateClientIp(""), false);

{
  // Loopback must never soft-429 (local Next shares one IP across remounts/feeds).
  for (let i = 0; i < 80; i += 1) {
    const result = checkAnonymousIpRateLimit(
      { socket: { remoteAddress: "127.0.0.1" } },
      { keyPrefix: "test-explore-local", max: 5, windowMs: 60_000 },
    );
    assert.equal(result.ok, true, `loopback request ${i} should pass`);
  }
}

{
  const req = { headers: { "x-forwarded-for": "203.0.113.50" } };
  const opts = { keyPrefix: `test-explore-public-${Date.now()}`, max: 3, windowMs: 60_000 };
  assert.equal(checkAnonymousIpRateLimit(req, opts).ok, true);
  assert.equal(checkAnonymousIpRateLimit(req, opts).ok, true);
  assert.equal(checkAnonymousIpRateLimit(req, opts).ok, true);
  const blocked = checkAnonymousIpRateLimit(req, opts);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSec >= 1);
}

console.log("anonymousIpRateLimit.test.js: ok");
