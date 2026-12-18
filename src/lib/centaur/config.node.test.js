import assert from "node:assert/strict";
import {
  centaurRestKeyEnvName,
  centaurRestNotConfiguredMessage,
  isCentaurAssetClass,
  resolveCentaurRestConfig,
} from "./config.js";

const prev = {
  NODE_ENV: process.env.NODE_ENV,
  CENTAUR_REST_DEV: process.env.CENTAUR_REST_DEV,
  CENTAUR_REST_PROD: process.env.CENTAUR_REST_PROD,
  CENTAUR_REST: process.env.CENTAUR_REST,
  CENTAUR_API_KEY: process.env.CENTAUR_API_KEY,
  CENTAUR_REST_BASE: process.env.CENTAUR_REST_BASE,
};

function clear() {
  delete process.env.CENTAUR_REST_DEV;
  delete process.env.CENTAUR_REST_PROD;
  delete process.env.CENTAUR_REST;
  delete process.env.CENTAUR_API_KEY;
  delete process.env.CENTAUR_REST_BASE;
}

try {
  assert.equal(isCentaurAssetClass("crypto"), true);
  assert.equal(isCentaurAssetClass("FX"), true);
  assert.equal(isCentaurAssetClass("equities"), false);

  clear();
  process.env.NODE_ENV = "development";
  process.env.CENTAUR_REST_DEV = "dev-key-1";
  process.env.CENTAUR_REST_PROD = "prod-ignored-in-dev";
  let cfg = resolveCentaurRestConfig();
  assert.equal(cfg.apiKey, "dev-key-1");
  assert.equal(cfg.baseUrl, "https://api.centaur.io");
  assert.equal(cfg.configured, true);
  assert.equal(centaurRestKeyEnvName(), "CENTAUR_REST_DEV");

  clear();
  process.env.NODE_ENV = "development";
  process.env.CENTAUR_REST_DEV = "https://api.example.test/v2";
  process.env.CENTAUR_API_KEY = "url-mode-key";
  cfg = resolveCentaurRestConfig();
  assert.equal(cfg.baseUrl, "https://api.example.test");
  assert.equal(cfg.apiKey, "url-mode-key");

  clear();
  process.env.NODE_ENV = "production";
  process.env.CENTAUR_REST_PROD = "prod-key";
  process.env.CENTAUR_REST_DEV = "dev-ignored-when-prod-set";
  cfg = resolveCentaurRestConfig();
  assert.equal(cfg.apiKey, "prod-key");
  assert.equal(centaurRestKeyEnvName(), "CENTAUR_REST_PROD");
  assert.match(centaurRestNotConfiguredMessage(), /CENTAUR_REST_PROD/);

  clear();
  process.env.NODE_ENV = "production";
  process.env.CENTAUR_REST = "legacy-prod-key";
  process.env.CENTAUR_REST_DEV = "dev-ignored";
  cfg = resolveCentaurRestConfig();
  assert.equal(cfg.apiKey, "legacy-prod-key");

  clear();
  process.env.NODE_ENV = "development";
  cfg = resolveCentaurRestConfig();
  assert.equal(cfg.configured, false);
  assert.match(centaurRestNotConfiguredMessage(), /CENTAUR_REST_DEV/);

  console.log("centaur/config.node.test.js: ok");
} finally {
  for (const [key, value] of Object.entries(prev)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
