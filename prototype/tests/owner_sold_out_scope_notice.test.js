"use strict";
/* Regression (22/12 round, issue #2): the panel toast said "os clientes já veem como esgotado" although the mark lives only in this
   browser. The screen must say plainly that it is local and not synced to customers or other devices. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../src/screen_merchant_panel.js"), "utf8");

test("the panel never promises that customers already see the sold-out mark", () => {
  assert.doesNotMatch(source, /clientes já veem/);
  assert.doesNotMatch(source, /Marque e pronto/);
});

test("a visible note near the switches says it is only this browser and not synced", () => {
  assert.match(source, /sold-out-scope-note/);
  assert.match(source, /Vale só neste navegador/);
  assert.match(source, /nem a outros aparelhos/);
  assert.match(source, /Os clientes ainda não veem/);
});
