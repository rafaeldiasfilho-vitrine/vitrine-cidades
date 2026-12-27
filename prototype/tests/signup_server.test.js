"use strict";
var test = require("node:test");
var assert = require("node:assert");
var fs = require("node:fs");
var path = require("node:path");
var L = require("../src/signup_server_logic.js");

var DRAFT = { n: 2, person: " Ana ", kind: "Autônomo", store: "Linha", bio: "Projetos", city: "Ibirá", area: "Centro", channel: "Telefone", contact: "(17) 99999-1234",
  weeklyHours: {}, pickup: true, address: "Rua X", items: [[], [], [{ title: "Obra", group: "G", area: "Ibirá", docs: "Planta", project: "", detail: "x",
    price: "35", priceType: "Fixo", photos: ["data:image/jpeg;base64,AA"], available: true }], [], []] };

test("envio leva só os campos do nicho, sem foto, preço de outro módulo ou endereço que a tela não mostra", function () {
  var payload = L.buildSignupPayload(DRAFT);
  assert.deepStrictEqual(Object.keys(payload).sort(), ["area", "bio", "channel", "city", "contact", "items", "kind", "n", "person", "store", "weeklyHours"]);
  assert.deepStrictEqual(payload.items[2][0], { title: "Obra", group: "G", available: true, area: "Ibirá", docs: "Planta" });
  assert.strictEqual(payload.person, "Ana");
});

test("salão sem a opção de produtos não envia a lista guardada; comida comum não leva dia nem limite", function () {
  var salon = Object.assign({}, DRAFT, { n: 1, retail: false, items: [[], [], [], [{ title: "Xampu" }], []] });
  assert.deepStrictEqual(L.buildSignupPayload(salon).items[3], []);
  var food = Object.assign({}, DRAFT, { n: 0, items: [[{ title: "P", group: "G", price: "10", daily: false, day: "Hoje", limit: 3, extra: "" }], [], [], [], []] });
  var payload = L.buildSignupPayload(food);
  assert.deepStrictEqual(payload.items[0][0], { title: "P", group: "G", price: "10", daily: false });
  assert.strictEqual(payload.address, "Rua X");
});

test("situação e falhas: pendente, aprovado, devolvido; revisão velha e acesso perdido", function () {
  var response = { rascunhos: [{ nicho: 0, enviado: true, revisao: "r2" }], envios: [{ nicho: 0, origem: "r1", estado: "pendente" }] };
  assert.strictEqual(L.readSignupSituation(response, 0, "r1"), "Pendente");
  assert.strictEqual(L.readSignupSituation({ rascunhos: [{ nicho: 0, enviado: false, devolvido: true }] }, 0, undefined), "Devolvido");
  assert.strictEqual(L.readSignupSituation({ rascunhos: [] }, 0, undefined), "Rascunho");
  assert.match(L.describeSignupFailure({ status: 400, data: { message: "REVISAO_DESATUALIZADA" } }), /versão diferente/);
  assert.strictEqual(L.isSignupAccessLost({ status: 403 }), true);
  assert.strictEqual(L.isSignupAccessLost({ status: 400 }), false);
});

test("cadastro.html só abre a simulação na apresentação e usa a sessão da loja, nunca a do cliente", function () {
  var page = fs.readFileSync(path.join(__dirname, "..", "cadastro.html"), "utf8");
  assert.match(page, /src\/app_profile_logic\.js/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "src", "local_profile_gate.js"), "utf8"), /isPresentationEnvironment/);
  var server = fs.readFileSync(path.join(__dirname, "..", "src", "signup_server.js"), "utf8");
  assert.doesNotMatch(server, /SERVER_CUSTOMER_SESSION_KEY|localStorage/);
});

test("regressão: Apagar tudo leva o rascunho do cadastro (simulação e servidor) e o nome do responsável não fica no aparelho", function () {
  var P = require("../src/privacy_data_logic.js");
  var fake = function (data) {
    return { get length() { return Object.keys(data).length; }, key: function (i) { return Object.keys(data)[i]; },
      getItem: function (k) { return k in data ? data[k] : null; }, removeItem: function (k) { delete data[k]; } };
  };
  var seed = function () { return { "vitrine-profile-demo-1": '{"bank":{"0":{"person":"Ana"}}}', "vitrine-cadastro-servidor:conta:loja": '{"bank":{"0":{"person":"Bia"}}}',
    "vitrine-cadastro-servidor:outra:loja": "{}", "de-outro-site": "fica" }; };
  var all = seed();
  var summary = P.summarizeDeviceData(fake(all), fake({}));
  assert.deepStrictEqual(summary.groups.filter(function (g) { return g.hasData; }).map(function (g) { return g.groupKey; }), ["merchant", "serverTest"]);
  assert.strictEqual(P.eraseDeviceData(fake(all), fake({}), "all").code, "SUCCESS_DATA_ERASED");
  assert.deepStrictEqual(Object.keys(all), ["de-outro-site"]);
  var one = seed();
  P.eraseDeviceData(fake(one), fake({}), "serverTest");
  assert.deepStrictEqual(Object.keys(one), ["vitrine-profile-demo-1", "de-outro-site"]);
  P.eraseDeviceData(fake(one), fake({}), "merchant");
  assert.deepStrictEqual(Object.keys(one), ["de-outro-site"]);
  var stuck = fake(seed()); stuck.removeItem = function () {};
  assert.strictEqual(P.eraseDeviceData(stuck, fake({}), "serverTest").code, "ERROR_DATA_NOT_ERASED");
  var blind = fake(seed()); blind.key = function () { throw new Error("bloqueado"); };
  assert.strictEqual(P.eraseDeviceData(blind, fake({}), "serverTest").code, "ERROR_DATA_NOT_ERASED");
});

test("regressão: a tela recusa antes do envio o que o banco recusaria", function () {
  var base = { person: "Ana Souza", store: "Casa & Flor", city: "Ibirá", area: "Centro", bio: "Doces da casa", items: [[], [], [], [], []] };
  var with_ = function (change) { return Object.assign({}, base, change); };
  assert.strictEqual(L.signupServerProblem(base), "");
  assert.match(L.signupServerProblem(with_({ bio: "A" })), /Descrição/);
  assert.match(L.signupServerProblem(with_({ area: "Jardim 2" })), /números/);
  var project = { title: "Planta", group: "Projetos", area: "Elétrica", docs: "ART, planta 1" };
  assert.match(L.signupServerProblem(with_({ items: [[], [], [project], [], []] })), /Documentos/);
  project.docs = "ART, planta";
  assert.strictEqual(L.signupServerProblem(with_({ items: [[], [], [project], [], []] })), "");
});

test("regressão: resposta perdida no envio não vira segunda gravação nem falso conflito", function () {
  var payload = { n: 0, store: "A", items: [[{ title: "x", price: "1" }]] };
  var back = { items: [[{ price: "1", title: "x" }]], store: "A", n: 0 };
  assert.strictEqual(L.planSignupSubmit({ dados: back, enviado: true, revisao: "r2" }, payload, undefined), "already");
  assert.strictEqual(L.planSignupSubmit({ dados: back, enviado: false, revisao: "r1" }, payload, undefined), "send");
  assert.strictEqual(L.planSignupSubmit({ dados: { n: 0 }, enviado: false, revisao: "r1" }, payload, "r1"), "save");
  assert.strictEqual(L.planSignupSubmit({ dados: { n: 0 }, enviado: false, revisao: "r9" }, payload, "r1"), "conflict");
  assert.strictEqual(L.planSignupSubmit(undefined, payload, "r1"), "save");
});

test("regressão: a decisão vem do registro do envio, não do nicho nem da página pública", function () {
  var payload = { n: 2, store: "A" };
  var approved = { categoria: "orcamento", perfil: payload };
  var response = function (estado, rows) { return { rascunhos: rows || [], aprovado: approved, envios: estado ? [{ nicho: 2, origem: "r1", estado: estado }] : [] }; };
  assert.strictEqual(L.readSignupSituation(response("aprovado"), 2, "r1"), "Aprovado");
  assert.strictEqual(L.readSignupSituation(response("devolvido"), 2, "r1"), "Devolvido");
  assert.strictEqual(L.readSignupSituation(response("substituido", [{ nicho: 2, enviado: true, revisao: "r9" }]), 2, "r1"), "Substituido");
  /* página pública igual não prova nada sobre um envio que o banco não registrou */
  assert.strictEqual(L.readSignupSituation(response(null), 2, "r1"), "Conferir");
  assert.strictEqual(L.readSignupSituation(response(null, [{ nicho: 2, enviado: false, revisao: "r1" }]), 2, "r1"), "Rascunho");
  assert.strictEqual(L.readSignupRecovery(response("aprovado"), 2, payload, "r1"), "decided");
  assert.strictEqual(L.readSignupRecovery(response(null, [{ nicho: 2, enviado: false, revisao: "r1", dados: payload }]), 2, payload, "r1"), "saved");
  assert.strictEqual(L.readSignupRecovery(response(null), 2, payload, null), "none");
  /* referência A sem registro: B igual em análise não a conclui, e sem rascunho nenhum nada é dado como não enviado */
  var other = response(null, [{ nicho: 2, enviado: true, revisao: "r9", dados: payload }]);
  assert.strictEqual(L.readSignupSituation(other, 2, "r1"), "Conferir");
  assert.strictEqual(L.readSignupRecovery(other, 2, payload, "r1"), "check");
  assert.strictEqual(L.readSignupRecovery(response(null), 2, payload, "r1"), "check");
  assert.strictEqual(L.readSignupRecovery(response(null, [{ nicho: 2, enviado: true, dados: { n: 0 } }]), 2, payload, "r1"), "check");
});

test("regressão: Redefinir v4 é só da demonstração e não zera o rastreio de envio no servidor", function () {
  var page = fs.readFileSync(path.join(__dirname, "..", "cadastro.html"), "utf8");
  assert.match(page, /function resetAll\(\)\{if\(serverOn\)return;/);
  assert.match(page, /n===0&&!serverOn\)h\+=btn\('Redefinir v4'/);
});
