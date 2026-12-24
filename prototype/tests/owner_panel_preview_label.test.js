"use strict";
/* Regression (22/12 round, issue #2): the panel link "Ver como o cliente vê" implied the customer sees the same thing,
   but sold-out marks live only in this browser. Only the label changed; the destination is still the store page. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../src/screen_merchant_panel.js"), "utf8");

test("the panel link says it is a preview in this browser and still opens the store page", () => {
  assert.doesNotMatch(source, /Ver como o cliente vê/);
  assert.match(source, /href="#\/loja\/' \+ escapeHtmlText\(business\.businessSlug\) \+ '">Ver prévia neste navegador<\/a>/);
});
