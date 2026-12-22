"use strict";
/* Bug 22/12 (revisão do Dot): ao voltar de um resultado a busca perdia a posição e o foco; e, na 2ª rodada, uma busca
   NOVA com o mesmo termo pulava para o resultado anterior. A marca vale só para a mesma entrada do histórico. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildSearchReturnMark, planSearchReturn } = require("../src/search_return_logic.js");

test("Voltar brings back the same spot and the result that was opened, found by its link", () => {
  const built = buildSearchReturnMark("  Bolo ", 612.4, "#/loja/doces-da-dona-cida-demo");
  assert.deepEqual(built, { code: "SUCCESS_MARK_BUILT", mark: { queryText: "bolo", scrollTopPx: 612, resultHref: "#/loja/doces-da-dona-cida-demo" } });
  const listInAnotherOrder = ["#/loja/sushi-hana-demo", "#/loja/doces-da-dona-cida-demo"];
  assert.deepEqual(planSearchReturn(built.mark, "bolo", listInAnotherOrder),
    { code: "SUCCESS_RETURN_PLANNED", scrollTopPx: 612, resultHref: "#/loja/doces-da-dona-cida-demo" });
});

test("a new search (no mark on its entry), other words, or a result gone from the list start at the top", () => {
  const mark = buildSearchReturnMark("bolo", 300, "#/loja/a").mark;
  assert.equal(planSearchReturn(undefined, "bolo", ["#/loja/a"]).code, "ERROR_NO_MATCHING_MARK", "new history entry, same words");
  assert.equal(planSearchReturn(mark, "lanche", ["#/loja/a"]).code, "ERROR_NO_MATCHING_MARK");
  assert.equal(planSearchReturn(mark, "bolo", ["#/loja/b"]).code, "ERROR_NO_MATCHING_MARK");
  assert.equal(buildSearchReturnMark("", 10, "#/loja/a").code, "ERROR_INVALID_MARK");
  assert.equal(buildSearchReturnMark("bolo", 10, "").code, "ERROR_INVALID_MARK");
});

test("wiring: the mark lives in history.state (not sessionStorage), typing drops it, restore runs after the router", () => {
  const screen = fs.readFileSync(path.join(__dirname, "..", "src", "screen_category_and_search.js"), "utf8");
  assert.match(screen, /buildSearchReturnMark\(/);
  assert.match(screen, /planSearchReturn\(/);
  assert.match(screen, /window\.history\.state && window\.history\.state\.searchReturn/);
  assert.doesNotMatch(screen, /sessionStorage/);
  assert.match(screen, /delete entryState\.searchReturn; \/\* new words/);
  assert.match(screen, /registerRouteCleanup\(/);
  const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.ok(index.indexOf("src/search_return_logic.js") > 0 && index.indexOf("src/search_return_logic.js") < index.indexOf("src/screen_category_and_search.js"));
});
