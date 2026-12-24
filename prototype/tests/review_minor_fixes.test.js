"use strict";
/* Acertos menores da revisão com skills (23/12). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("o nome acessível de “Tirar da lista” e “Esgotou” começa pelo texto do botão", () => {
  assert.match(read("src/screen_my_stores.js"), /aria-label="Tirar da lista: '/);
  assert.match(read("src/screen_own_store_editor.js"), /button\("soldout", product\.soldOut \? "Voltou" : "Esgotou"/);
});

test("cadastro: o campo com erro aponta para a mensagem", () => {
  const source = read("src/screen_store_signup.js");
  assert.match(source, /setAttribute\("aria-describedby", "signup-error"\)/);
  assert.match(source, /removeAttribute\("aria-describedby"\)/);
});

test("mesa: esgotado não usa transparência no texto (contraste)", () => {
  assert.doesNotMatch(read("styles/styles_table_orders.css"), /\.table-product\.is-soldout \{ opacity/);
});

test("etiqueta do gestor pode quebrar linha em tela estreita", () => {
  assert.match(read("styles/styles_trust_daily.css"), /\.manager-chip \{ flex: 0 1 auto; min-width: 0;/);
});

test("computador: título do Início na mesma coluna e blocos finais na grade", () => {
  const css = read("styles/styles_desktop.css");
  assert.match(css, /\.home-city-name \{ grid-column: 1;/);
  assert.match(css, /\.city-leftover-list, \.suggest-store-link \{ margin-left: 0; margin-right: 0; \}/);
  assert.match(css, /\.home-resident-links \{ padding: 0; \}/);
});

test("texto alternativo da prévia descreve o toldo azul", () => {
  assert.match(JSON.parse(read("link_preview_config.json")).imageAlt, /^Toldo azul e branco/);
});
