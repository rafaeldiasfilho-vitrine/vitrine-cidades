"use strict";
/* A new store only ever enters the showcase of this browser (issue #2 round, 22/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("not yet listed scope", () => {
  assert.match(read("src/screen_own_store_editor.js"), /Ela entra na vitrine deste navegador \(demonstração\)/);
  assert.match(read("src/screen_store_signup_status.js"), /A loja entra na vitrine deste navegador \(demonstração\)/);
});
