"use strict";
/* Regression (22/12 round, issue #2): the own-store banner and the "Aparência" screen said "como o cliente vê", but what the owner
   sees (own store, effects) lives only in this browser; another browser shows nothing of it. Only the labels changed; destinations are
   still the store page. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("no screen of the owner area promises the customer's view", () => {
  ["src/screen_own_store_editor.js", "src/screen_store_look.js", "src/screen_merchant_panel.js"].forEach((file) => {
    assert.doesNotMatch(read(file), /como o cliente vê/, file);
  });
});

test("the three links say preview in this browser and keep their destination", () => {
  assert.match(read("src/screen_own_store_editor.js"), /href="#\/loja\/' \+ escapeHtmlText\(store\.businessSlug\) \+ '">Ver prévia neste navegador<\/a>/);
  assert.match(read("src/screen_store_look.js"), /class="primary-button" href="#\/loja\/' \+ escapeHtmlText\(business\.businessSlug\) \+ '">Ver prévia neste navegador<\/a>/);
  assert.match(read("src/screen_merchant_panel.js"), /Ver prévia neste navegador<\/a>/);
});
