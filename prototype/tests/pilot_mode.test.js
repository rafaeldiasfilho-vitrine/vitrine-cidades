"use strict";
/* Piloto P1 (22/12): sem pedido. Regras puras; o caminho do usuário é coberto por tools/pilot_flow.js. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const pilot = require("../src/pilot_mode_logic.js");

test("piloto ligado por constante, sem leitura de endereço ou armazenamento", () => {
  assert.equal(pilot.PILOT_MODE, true);
  const code = fs.readFileSync(path.join(__dirname, "..", "src/pilot_mode_logic.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(code, /localStorage|sessionStorage|location|document\.cookie|URLSearchParams/);
});

test("rotas de pedido, mesa, garçom e carteira ficam bloqueadas; descoberta não", () => {
  ["carrinho", "cart", "enviar", "pedido-gerado", "pedido", "meus-pedidos", "mesa", "garcom", "cartoes"].forEach((route) => assert.ok(pilot.isPilotBlockedRoute(route), route));
  ["", "loja", "categoria", "buscar", "farmacias", "divulgar", "ajuda", "privacidade"].forEach((route) => assert.ok(!pilot.isPilotBlockedRoute(route), route));
  assert.equal(pilot.describePilotUnavailable({ businessSlug: "a" }).actionHref, "#/loja/a");
  assert.equal(pilot.describePilotUnavailable(null).actionHref, "#/");
});

test("status nunca afirma aberto agora; recesso e plantão informados continuam", () => {
  ["confirmed_open", "usual_unconfirmed", "closed_by_hours", "no_info"].forEach((stateKind) => {
    const shown = pilot.presentPilotOpenStatus({ isOpenNow: true, operating: { stateKind, chipText: "Aberto", noticeText: "x" } });
    assert.equal(shown.operating.chipText, "Horário informado", stateKind);
  });
  ["closed_exceptional", "on_duty"].forEach((stateKind) => {
    const status = { operating: { stateKind, chipText: "c" } };
    assert.equal(pilot.presentPilotOpenStatus(status), status);
  });
});

test("contato: só número autorizado pela própria loja; fictício não vira destino", () => {
  assert.equal(pilot.resolvePilotShopWhatsappLink({ whatsappNumber: "5517990000021" }), "");
  assert.equal(pilot.resolvePilotShopWhatsappLink({ realWhatsappAuthorized: true, whatsappNumber: "123" }), "");
  assert.equal(pilot.resolvePilotShopWhatsappLink({ realWhatsappAuthorized: true, whatsappNumber: "5517997211208" }), "https://wa.me/5517997211208");
});

test("saídas do app são reconhecidas para avisar antes", () => {
  assert.equal(pilot.describePilotExit("tel:+551799", "https://a.io"), "o telefone");
  assert.equal(pilot.describePilotExit("https://wa.me/?text=x", "https://a.io"), "o WhatsApp");
  assert.equal(pilot.describePilotExit("https://www.google.com/maps/search/?q=1", "https://a.io"), "o Google Maps");
  assert.equal(pilot.describePilotExit("https://a.io/x#/loja/y", "https://a.io"), "");
  assert.equal(pilot.describePilotExit("#/farmacias", "https://a.io"), "");
});
