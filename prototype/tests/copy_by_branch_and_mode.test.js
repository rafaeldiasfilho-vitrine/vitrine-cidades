"use strict";
/* Textos coerentes com o ramo, o modo e a exceção real (RD). Privacidade 03. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const S = require("../src/demo_share_logic.js");
const M = require("../src/page_meta_logic.js");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const OLD = /comércios, preços e telefones (são )?fictícios[.<]/i;

test("Início, Ajuda e rodapé não dizem que tudo é fictício: a RD é real", () => {
  ["src/screen_home.js", "src/screen_help.js", "index.html"].forEach((file) => {
    assert.doesNotMatch(read(file), OLD, file);
    assert.match(read(file), /menos os da RD Engenharia, que é real/, file);
  });
  assert.doesNotMatch(read("data/help_topics_data.js"), /são fictícios, e tudo/);
  assert.doesNotMatch(read("index.html"), /pedido pelo WhatsApp dos comércios/);
});

test("compartilhar e descrição da loja não prometem um canal de pedido", () => {
  const link = "https://x.github.io/v/#/loja/x";
  assert.equal(S.buildStoreShareMessage("Loja", link, {}), "Loja: cardápio e pedido\n" + link);
  assert.equal(S.describeStoreShareOffer({ catalogSections: [] }), "produtos e contato");
  const food = M.buildPageMeta("loja", { cityName: "Ibirá", business: { businessName: "Trevo", shortDescription: "Lanches" } });
  assert.doesNotMatch(food.description, /WhatsApp/);
});

test("Ajuda no modo servidor não diz que tudo fica só no aparelho", () => {
  const context = { escapeHtmlText: (text) => String(text), readAppProfile: () => "server" };
  vm.runInNewContext(read("data/help_topics_data.js") + read("src/screen_help.js"), context);
  const html = context.buildHelpTopicsHtml();
  assert.doesNotMatch(html, /Só o que fica neste aparelho/);
  assert.match(html, /gravado num banco de teste/);
  context.readAppProfile = () => "buyer";
  assert.match(context.buildHelpTopicsHtml(), /Só o que fica neste aparelho/);
});

test("o aviso de contato real vem no topo da loja, antes do endereço e dos botões", () => {
  const source = read("src/screen_business_page.js");
  const head = source.slice(source.indexOf("function buildBusinessHeadHtml"), source.indexOf("function buildStoreAboutHtml"));
  assert.ok(head.indexOf("buildRealShopIdentityHtml(business)") !== -1);
  assert.ok(head.indexOf("buildRealShopIdentityHtml(business)") < head.indexOf("store-save-row"));
  assert.ok(head.indexOf("buildRealShopIdentityHtml(business)") < head.indexOf("store-facts"));
  assert.doesNotMatch(read("src/screen_service_page.js"), /return buildRealShopIdentityHtml\(business\) \+/);
});

test("o app carrega a configuração do canal de contato", () => {
  assert.match(read("index.html"), /src="data\/release_contact_config\.js/);
});
