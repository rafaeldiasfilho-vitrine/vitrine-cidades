"use strict";
/* Isolamento das demos (2026-12-19): carteira, mesa e garçom só abrem num endereço de apresentação aprovado.
   A lista nasce vazia, então as demos ficam desligadas em todo lugar (piloto, prévias da Vercel, cópias locais). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const D = require("../src/demo_mode_logic.js");

const read = (relativePath) => fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8").replace(/\?v=[0-9a-f]+"/g, '"');

test("a lista de endereços aprovados sai vazia: nenhuma demo ligada em lugar nenhum", () => {
  assert.deepEqual(D.DEMO_APPROVED_ORIGINS, []);
  [
    "https://rafaeldiasfilho-vitrine.github.io", "https://vitrine-cidades-previa.vercel.app", "https://vitrine-cidades-previa-git-develop-rafaeldias20s-projects.vercel.app",
    "https://localhost", "http://localhost:8080", "https://127.0.0.1:9443", "null", "", undefined, null, 42
  ].forEach((origin) => assert.equal(D.isDemoEnvironment(origin, D.DEMO_APPROVED_ORIGINS), false, String(origin)));
});

test("só a origem EXATA da lista liga a demo (https, endereço e porta iguais)", () => {
  const approved = ["https://apresentacao.exemplo.test"];
  assert.equal(D.isDemoEnvironment("https://apresentacao.exemplo.test", approved), true);
  [
    "http://apresentacao.exemplo.test", "https://apresentacao.exemplo.test:8443", "https://apresentacao.exemplo.test.mal.test", "https://mal.apresentacao.exemplo.test",
    "https://apresentacao.exemplo.test/", "https://apresentacao.exemplo.test/x", "https://APRESENTACAO.exemplo.test", "https://apresentacao.exemplo.test#/mesa/a/1", "https://apresentacao.exemplo.test?demo=1", " https://apresentacao.exemplo.test"
  ].forEach((origin) => assert.equal(D.isDemoEnvironment(origin, approved), false, origin));
  [null, undefined, "https://apresentacao.exemplo.test", {}, 7].forEach((badList) => assert.equal(D.isDemoEnvironment("https://apresentacao.exemplo.test", badList), false));
});

test("rotas de demo: só carteira, mesa e garçom", () => {
  assert.deepEqual(D.DEMO_ROUTE_NAMES, ["cartoes", "mesa", "garcom"]);
  ["cartoes", "mesa", "garcom"].forEach((routeName) => assert.equal(D.isDemoRouteName(routeName), true));
  ["", "loja", "carrinho", "enviar", "pedido-gerado", "pedido", "dono", "apresentacao", "Mesa", "mesa/"].forEach((routeName) => assert.equal(D.isDemoRouteName(routeName), false, routeName));
});

test("mesa indisponível: frase de saída; 'Ver o cardápio da loja' só se a loja existe, senão 'Ver comércios'", () => {
  const withStore = D.describeDemoUnavailable("mesa", { businessSlug: "lanchonete-do-trevo-demo" });
  assert.match(withStore.messageHtml, /Este QR ainda não faz pedidos\.<br>Chame o garçom ou peça no balcão\./);
  assert.equal(withStore.actionLabel, "Ver o cardápio da loja");
  assert.equal(withStore.actionHref, "#/loja/lanchonete-do-trevo-demo", "fachada normal, nunca a comanda da mesa");
  assert.doesNotMatch(withStore.actionHref, /mesa|garcom/);
  const noStore = D.describeDemoUnavailable("mesa", null);
  assert.equal(noStore.actionLabel, "Ver comércios");
  assert.equal(noStore.actionHref, "#/");
  [withStore, noStore].forEach((copy) => assert.doesNotMatch(copy.messageHtml + copy.actionLabel, /Recebido|avisado|Pedir para a mesa|Chamar|conta/i));
});

test("carteira e garçom indisponíveis: aviso simples e volta aos comércios", () => {
  ["cartoes", "garcom"].forEach((routeName) => {
    const copy = D.describeDemoUnavailable(routeName, null);
    assert.match(copy.messageHtml, /não está disponível neste endereço/);
    assert.equal(copy.actionHref, "#/");
  });
});

test("o QR da mesa na apresentação usa a base da própria página, nunca o site público do piloto", () => {
  assert.equal(D.buildDemoPageBaseUrl("https://apresentacao.exemplo.test/#/dono/trevo"), "https://apresentacao.exemplo.test/");
  assert.equal(D.buildDemoPageBaseUrl("https://apresentacao.exemplo.test/prototype/index.html?x=1#/dono"), "https://apresentacao.exemplo.test/prototype/");
  assert.equal(D.buildDemoPageBaseUrl("http://apresentacao.exemplo.test/"), "");
  assert.equal(D.buildDemoPageBaseUrl("file:///c/prototype/index.html"), "");
  const ownerTables = read("src/screen_owner_tables.js");
  assert.match(ownerTables, /buildTableLinkUrl\(buildDemoPageBaseUrl\(window\.location\.href\)/);
  assert.doesNotMatch(ownerTables, /PUBLIC_STORE_BASE_URL/);
  assert.match(ownerTables, /QR de demonstração\. Não imprima para uso no comércio\./);
});

test("fiação: guarda no ponto comum das rotas, sem liberar por hash, parâmetro, armazenamento ou cookie", () => {
  const router = read("src/app_router.js");
  const routeFunction = router.slice(router.indexOf("function renderRouteScreen"));
  assert.match(routeFunction, /^function renderRouteScreen\([^)]*\) \{\n[^\n]*\n\s*if \(isDemoRouteName\(routeName\) && !isDemoEnvironmentHere\(\)\) \{ renderDemoUnavailableScreen\(screenRootElement, routeName, routeParam\);/);
  const logic = read("src/demo_mode_logic.js");
  const code = logic.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(code, /localStorage|sessionStorage|cookie|location\.hash|location\.search|URLSearchParams|apresentacao/);
  assert.match(logic, /var DEMO_APPROVED_ORIGINS = \[\];/);
  assert.equal(fs.existsSync(path.join(__dirname, "..", "src", "demo_mode_state.js")), false);
});

test("fiação: atalhos só na apresentação (Início, rodapé), cartão do dono e cache novo", () => {
  assert.match(read("src/screen_home.js"), /isDemoEnvironmentHere\(\) \? '<a href="#\/cartoes">Cartões na wallet<\/a> · ' : ""/);
  assert.match(read("index.html"), /<li data-demo-only hidden><a href="#\/cartoes">Cartões na wallet<\/a><\/li>/);
  assert.match(read("src/app_router.js"), /\[data-demo-only\][\s\S]{0,140}hidden = !isDemoEnvironmentHere\(\)/);
  assert.match(read("src/screen_owner_tables.js"), /function buildOwnerTablesHtml\(business\) \{\n  if \(!isDemoEnvironmentHere\(\)\) \{ return ""; \}/);
  assert.match(read("sw.js"), /OFFLINE_CACHE_NAME = "vitrine-offline-v2"/);
  const html = read("index.html");
  assert.ok(html.indexOf("src/demo_mode_logic.js") < html.indexOf("src/table_order_logic.js") && html.indexOf("src/table_order_logic.js") < html.indexOf("src/screen_home.js"), "a lógica da demo carrega antes das telas");
  assert.ok(html.indexOf("src/screen_demo_unavailable.js") < html.indexOf("src/app_router.js"));
});

test("as telas de demo continuam no código, para a apresentação futura", () => {
  ["src/screen_table_menu.js", "src/screen_waiter.js", "src/screen_wallet_cards.js", "src/table_order_state.js"].forEach((file) => assert.equal(fs.existsSync(path.join(__dirname, "..", file)), true, file));
  assert.match(read("src/app_router.js"), /renderTableMenuScreen\(screenRootElement, routeParam, routeExtra\)/);
});
