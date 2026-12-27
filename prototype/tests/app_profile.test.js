"use strict";
/* Separação comprador / lojista / gestor / apresentação (handoff #4, P0). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../src/app_profile_logic.js");
const S = require("../src/demo_share_logic.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const BLOCKED = ["gestor", "painel", "dono", "admin", "administrador", "aparencia", "divulgar", "editar-loja", "cadastrar-loja",
  "meu-cadastro", "entrar", "planos", "cartoes", "sugerir"];

test("comprador: nenhuma tela de loja, gestor ou demonstração abre pelo endereço", () => {
  BLOCKED.forEach((route) => assert.equal(P.resolveRouteAccess("buyer", route), "unavailable", route));
  ["mesa", "garcom"].forEach((route) => assert.equal(P.resolveRouteAccess("buyer", route), "table", route));
});

test("comprador: descoberta, pedido e páginas públicas continuam abertas", () => {
  ["", "categoria", "loja", "buscar", "farmacias", "carrinho", "enviar", "pedido-gerado", "pedido", "meus-pedidos", "minhas-lojas",
    "ajuda", "privacidade", "o-que-voce-paga", "seu-comercio"].forEach((route) => assert.equal(P.resolveRouteAccess("buyer", route), "open", route));
});

test("modo real vence a apresentação: lojista só tem a caixa do servidor e gestor não existe", () => {
  assert.equal(P.resolveAppProfile(true, true), "server");
  assert.equal(P.resolveAppProfile(false, false), "buyer");
  P.STORE_OWNER_ROUTE_NAMES.forEach((route) => assert.equal(P.resolveRouteAccess("server", route), "server-inbox", route));
  P.PRESENTATION_ROUTE_NAMES.forEach((route) => assert.equal(P.resolveRouteAccess("server", route), "unavailable", route));
});

test("apresentação abre tudo", () => {
  BLOCKED.concat("mesa", "garcom").forEach((route) => assert.equal(P.resolveRouteAccess("presentation", route), "open", route));
});

test("o app do repositório vem fechado: nenhum host liberado", () => {
  assert.deepEqual(require("../data/environment_config.js").VITRINE_ENVIRONMENT.presentationHosts, []);
});

test("apresentação só em host listado, por nome exato", () => {
  const env = { presentationHosts: ["demo.exemplo.test"] };
  const at = (hostname, protocol) => P.isPresentationEnvironment({ hostname, protocol: protocol || "https:" }, env);
  assert.equal(at("demo.exemplo.test"), true);
  assert.equal(at("DEMO.exemplo.test"), true);
  ["exemplo.test", "x.demo.exemplo.test", "demo.exemplo.test.outro.test", "localhost", "127.0.0.1", ""].forEach((host) => assert.equal(at(host), false, host));
  assert.equal(at("", "file:"), false);
  [null, undefined, {}, { presentationHosts: "demo.exemplo.test" }].forEach((bad) =>
    assert.equal(P.isPresentationEnvironment({ hostname: "demo.exemplo.test", protocol: "https:" }, bad), false));
});

test("endereço e armazenamento não são consultados para decidir a apresentação", () => {
  const source = read("src/app_profile_logic.js");
  assert.doesNotMatch(source, /sessionStorage|localStorage|location\.search|location\.hash/);
});

test("toda rota do roteador está classificada num perfil (rota nova não fica aberta sem querer)", () => {
  const router = read("src/app_router.js");
  const routed = Array.from(router.matchAll(/routeName === "([a-z-]*)"/g), (match) => match[1])
    .concat(require("node:vm").runInNewContext(read("src/screen_owner_dashboard.js").match(/var OWNER_DASHBOARD_ROUTE_NAMES = (\[[^\]]*\])/)[1]));
  const known = P.BUYER_ROUTE_NAMES.concat(P.STORE_OWNER_ROUTE_NAMES, P.TABLE_ROUTE_NAMES, P.PRESENTATION_ROUTE_NAMES);
  assert.deepEqual(routed.filter((route) => known.indexOf(route) === -1), []);
});

test("o roteador decide o acesso antes de montar qualquer tela", () => {
  const body = read("src/app_router.js").split("function renderRouteScreen")[1];
  assert.ok(body.indexOf("resolveRouteAccess(readAppProfile()") < body.indexOf("renderHomeScreen"));
});

test("compartilhar fala a língua do ramo: só comida tem cardápio e pedido", () => {
  const link = "https://exemplo.test/#/loja/x";
  assert.match(S.buildStoreShareMessage("Loja", link), /cardápio e pedido/);
  assert.match(S.buildStoreShareMessage("Farmácia", link, { categorySlug: "farmacias" }), /horário, telefone e plantão/);
  assert.match(S.buildStoreShareMessage("Oficina", link, { serviceSections: [] }), /serviços e contato/);
  assert.match(S.buildStoreShareMessage("Loja", link, { catalogSections: [] }), /produtos e contato/);
  [{ categorySlug: "farmacias" }, { serviceSections: [] }, { catalogSections: [] }]
    .forEach((shop) => assert.doesNotMatch(S.buildStoreShareMessage("Loja", link, shop), /cardápio/));
});

test("as telas de sacola e envio que o bloqueio embrulha continuam existindo com esses nomes (rodada do servidor)", () => {
  const sources = fs.readdirSync(path.join(__dirname, "..", "src")).map((file) => read("src/" + file)).join("\n");
  ["beginSendStepByApp", "buildPendingStepHtml", "renderOrderSendScreen", "renderCartScreen", "buildOrderPrivacyNoticeText", "describeAppOrderForCustomer",
    "buildTrackBarHtml", "buildTrackTimelineHtml", "renderMyOrdersScreen", "renderAppOrderTrackScreen", "isSendWaitingForServer"]
    .forEach((name) => assert.match(sources, new RegExp("^function " + name + "\\(", "m"), name));
});

test("o banco só em host listado; o app do repositório vem sem nenhum", () => {
  const G = require("../src/server_environment_gate.js");
  assert.deepEqual(require("../data/environment_config.js").VITRINE_ENVIRONMENT.serverHosts, []);
  const at = (hostname, list, protocol) => G.isServerAllowedOn({ hostname, protocol: protocol || "https:" }, { serverHosts: list });
  assert.equal(at("teste.exemplo.test", ["teste.exemplo.test"]), true);
  assert.equal(at("outro.exemplo.test", ["teste.exemplo.test"]), false);
  assert.equal(at("", [], "file:"), false);
  assert.equal(G.isServerAllowedOn({ hostname: "x", protocol: "https:" }, null), false);
  const html = read("index.html");
  const order = ["data/environment_config.js", "data/server_config.js", "src/server_environment_gate.js", "src/server_orders_state.js"].map((file) => html.indexOf(file));
  assert.deepEqual(order.slice().sort((a, b) => a - b), order);
});
