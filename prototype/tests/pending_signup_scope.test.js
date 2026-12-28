"use strict";
/* A signup is kept only in this browser; nothing reaches another one (issue #2 round, 22/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("pending signup scope", () => {
  const source = read("src/screen_store_signup_status.js");
  assert.doesNotMatch(source, /Recebemos o cadastro/);
  assert.match(source, /neste navegador/);
  assert.match(source, /nada (é|foi) enviado/);
});
