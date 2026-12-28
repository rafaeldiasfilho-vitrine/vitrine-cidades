"use strict";
/* Turning an effect off only lasts in this browser and until reload (issue #2 round, 22/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("look off toast scope", () => {
  assert.match(read("src/screen_store_look.js"), /saiu da loja, só neste navegador e só até recarregar\./);
  assert.doesNotMatch(read("src/screen_store_look.js"), /saiu da loja\./);
});
