"use strict";
/* Rafael (23/12): o app publicado tem pedido e sacola, e o Natal não aparece na página da loja. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("não sobrou modo sem pedidos escondendo sacola, Pedir ou mesa", () => {
  const files = fs.readdirSync(path.join(__dirname, "..", "src")).map((file) => "src/" + file)
    .concat(["index.html", "../index.html", "styles/styles_base.css"]);
  files.forEach((file) => { assert.doesNotMatch(read(file), /PILOT_MODE|pilot-mode|screen_pilot/, file); });
});

test("Natal fica fora da página da loja; os destaques continuam", () => {
  const screen = read("src/screen_plan_showcases.js");
  assert.match(screen, /var SEASON_GARLAND_ON_STORE_PAGE = false;/);
  assert.match(screen, /SEASON_GARLAND_ON_STORE_PAGE \? buildSeasonGarlandHtml\(business\) : ""/);
  assert.match(screen, /if \(!SEASON_GARLAND_ON_STORE_PAGE\) \{ return; \}/);
  assert.match(screen, /return showcaseHtml \+ buildShelfShowcaseHtml\(business\)/);
  assert.match(read("src/screen_store_look.js"), /o enfeite de Natal não aparece na página da loja/);
});

test("privacidade diz o que acontece com o nome e o endereço do pedido", () => {
  const screen = read("src/screen_privacy.js");
  assert.match(screen, /O pedido pede seu nome e, na entrega, o endereço/);
  assert.doesNotMatch(screen, /não faz pedidos/);
});
