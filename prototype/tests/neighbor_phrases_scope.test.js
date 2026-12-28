"use strict";
/* Regression (22/12 round, issue #2): "Sua loja está na vitrine" and "O que você ligar aqui aparece na página da loja" promised more than the
   prototype does: the own store and the effects exist only in this browser (effects only until reload); another browser shows nothing. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("the own-store banner says the store is on the showcase only in this browser", () => {
  const source = read("src/screen_own_store_editor.js");
  assert.doesNotMatch(source, /Sua loja está na vitrine\./);
  assert.match(source, /Sua loja aparece na vitrine só neste navegador \(demonstração\)\./);
});

test("the appearance screen says effects show only in this browser and only until reload, and not to customers", () => {
  const source = read("src/screen_store_look.js");
  assert.match(source, /aparece na página da loja só neste navegador e só até recarregar/);
  assert.match(source, /aparece na loja, só neste navegador\./);
  assert.match(source, /não chegam aos clientes\./);
});
