"use strict";
/* Bug 22/12 (revisão do Dot): ao voltar de um resultado, a busca guardava o termo mas perdia a posição e o foco. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildSearchReturnMark, planSearchReturn } = require("../src/search_return_logic.js");

test("the mark left for a search brings back the same spot and the result that was opened", () => {
  const built = buildSearchReturnMark("  Bolo ", 612.4, 3);
  assert.deepEqual(built, { code: "SUCCESS_MARK_BUILT", mark: { queryText: "bolo", scrollTopPx: 612, resultIndex: 3 } });
  assert.deepEqual(planSearchReturn(built.mark, "bolo"), { code: "SUCCESS_RETURN_PLANNED", scrollTopPx: 612, resultIndex: 3 });
});

test("another search, an empty query or a broken mark start at the top", () => {
  const mark = buildSearchReturnMark("bolo", 300, 1).mark;
  assert.equal(planSearchReturn(mark, "lanche").code, "ERROR_NO_MATCHING_MARK");
  assert.equal(planSearchReturn(null, "bolo").code, "ERROR_NO_MATCHING_MARK");
  assert.equal(planSearchReturn({ queryText: "bolo", scrollTopPx: "x", resultIndex: 1 }, "bolo").code, "ERROR_NO_MATCHING_MARK");
  assert.equal(buildSearchReturnMark("", 10, 0).code, "ERROR_INVALID_MARK");
  assert.equal(buildSearchReturnMark("bolo", 10, -1).code, "ERROR_INVALID_MARK");
});

test("wiring: the search screen saves the mark on a result tap and restores it after the router scrolls to the top", () => {
  const screen = fs.readFileSync(path.join(__dirname, "..", "src", "screen_category_and_search.js"), "utf8");
  assert.match(screen, /buildSearchReturnMark\(/);
  assert.match(screen, /planSearchReturn\(/);
  assert.match(screen, /sessionStorage/);
  assert.match(screen, /registerRouteCleanup\(/);
  const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.ok(index.indexOf("src/search_return_logic.js") > 0 && index.indexOf("src/search_return_logic.js") < index.indexOf("src/screen_category_and_search.js"));
});
