"use strict";
/* Nenhum robô abre navegador sem o bloqueio de rede. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { isExternal } = require("../tools/offline_browser.js");

test("todo robô que abre navegador usa o lançador sem rede", () => {
  const folder = path.join(__dirname, "..", "tools");
  fs.readdirSync(folder).filter((file) => file.endsWith(".js") && file !== "offline_browser.js").forEach((file) => {
    assert.doesNotMatch(fs.readFileSync(path.join(folder, file), "utf8"), /chromium\.(launch|connect)/, file);
  });
});

test("só o laço local passa", () => {
  ["https://oasdzhpifogcohphkvyv.supabase.co/rest/v1/x", "wss://exemplo.test/a", "http://wa.me/1"].forEach((url) => assert.equal(isExternal(new URL(url)), true, url));
  ["https://127.0.0.1:1/a", "http://localhost/a", "file:///tmp/a", "data:text/plain,a"].forEach((url) => assert.equal(isExternal(new URL(url)), false, url));
});
