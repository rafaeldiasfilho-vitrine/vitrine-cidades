"use strict";
/* Decisão do Rafael (23/12): a Vitrine tem responsável e canal de contato; o contato real da RD vem identificado. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const L = require("../src/service_request_logic.js");
const { DEMO_SERVICE_BUSINESSES } = require("../data/demo_service_businesses_data.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const shop = (slug) => DEMO_SERVICE_BUSINESSES.find((business) => business.businessSlug === slug);
function loadServiceScreen() {
  const context = { resolveServiceWhatsappNumber: L.resolveServiceWhatsappNumber, escapeHtmlText: (text) => String(text) };
  vm.runInNewContext(read("src/screen_service_page.js"), context);
  return context;
}

test("privacidade diz quem responde e não deixa o contato como pendência vaga", () => {
  const screen = read("src/screen_privacy.js");
  assert.match(screen, /Responsável pela Vitrine Cidades e pelos dados: Rafael\./);
  assert.doesNotMatch(screen, /ainda a definir/);
  assert.match(read("styles/styles_my_data.css"), /\.privacy-text a \{[^}]*underline/);
});

test("privacidade não promete conformidade com a LGPD", () => {
  assert.doesNotMatch(read("src/screen_privacy.js").replace(/\/\*[\s\S]*?\*\//g, ""), /LGPD/);
});

test("página de loja real avisa que o contato é de verdade; loja fictícia não", () => {
  const screen = loadServiceScreen();
  const notice = screen.buildRealShopIdentityHtml(shop("rd-engenharia"));
  assert.match(notice, /Contato real/);
  assert.match(notice, /RD Engenharia é uma empresa de verdade/);
  assert.equal(screen.buildRealShopIdentityHtml(shop("mecanica-do-toninho-demo")), "");
});

test("loja real: os links externos da página dizem, ali mesmo, que são canais de verdade", () => {
  const screen = loadServiceScreen();
  assert.match(screen.buildRealLinksNoteHtml(shop("rd-engenharia")), /canais de verdade da RD Engenharia/);
  assert.equal(screen.buildRealLinksNoteHtml(shop("mecanica-do-toninho-demo")), "");
  const trust = read("src/screen_store_trust.js");
  assert.equal(trust.split("buildRealLinksNoteHtml(business)").length - 1, 2, "avaliações do Google e redes e site");
  assert.match(read("src/screen_store_profile.js"), /buildRealLinksNoteHtml\(business\)/);
});
