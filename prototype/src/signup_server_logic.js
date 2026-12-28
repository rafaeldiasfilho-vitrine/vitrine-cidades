"use strict";
/* Cadastro no modo com servidor: o que vai para o banco e o que a resposta quer dizer. Funções puras. */

/* Os mesmos campos que private.projetar aceita em cada módulo. */
var SIGNUP_ITEM_FIELDS = {
  0: ["title", "group", "available", "price", "priceType", "extra", "daily", "day", "limit"],
  1: ["title", "group", "available", "price", "priceType", "minutes", "place"],
  2: ["title", "group", "available", "area", "docs", "project", "detail"],
  3: ["title", "group", "available", "price", "priceType", "size", "color"]
};

function signupText(value) { return typeof value === "string" ? value.trim() : value; }

function buildSignupItem(moduleIndex, row) {
  var item = {};
  SIGNUP_ITEM_FIELDS[moduleIndex].forEach(function (name) {
    var value = signupText(row[name]);
    if (value !== undefined && value !== "") { item[name] = value; }
  });
  if (moduleIndex === 0 && item.daily !== true) { delete item.day; delete item.limit; }
  if ((moduleIndex === 1 || moduleIndex === 3) && item.priceType === "Sob consulta") { delete item.price; }
  if (moduleIndex === 2 && !item.project) { delete item.detail; }
  return item;
}

/* Rascunho da tela para o banco. Fotos ficam só no aparelho: a publicação de imagens ainda não existe. */
function buildSignupPayload(draft) {
  var n = draft.n;
  var payload = { n: n };
  ["person", "kind", "store", "bio", "city", "area", "channel", "contact"].forEach(function (name) { payload[name] = signupText(draft[name]) || ""; });
  payload.weeklyHours = draft.weeklyHours;
  payload.items = draft.items.map(function (rows, moduleIndex) {
    var isShown = moduleIndex !== 4 && (moduleIndex === n || (n === 1 && moduleIndex === 3 && draft.retail === true));
    return isShown ? rows.map(function (row) { return buildSignupItem(moduleIndex, row); }) : [];
  });
  if (n === 0) { payload.pickup = draft.pickup === true; payload.delivery = draft.delivery === true; }
  if (n === 1) { payload.retail = draft.retail === true; }
  if (n === 4) { payload.duty = draft.duty === true; }
  if (n === 3 || n === 4 || (n === 0 && draft.pickup === true)) {
    var address = signupText(draft.address);
    if (address) { payload.address = address; }
  }
  return payload;
}

var SIGNUP_CATEGORIES = ["alimentacao", "beleza", "orcamento", "varejo", "farmacia"];

function findSignupSubmission(response, reference) {
  return reference ? (response.envios || []).filter(function (row) { return row.origem === reference; })[0] : undefined;
}
var SIGNUP_DECISIONS = { pendente: "Pendente", aprovado: "Aprovado", devolvido: "Devolvido", substituido: "Substituido" };

/* "Pendente" | "Aprovado" | "Devolvido" | "Substituido" | "Rascunho" | "Conferir" para o nicho aberto. "reference" é a
   revisão que esta tela mandou para análise: o banco diz o que houve com ela. A página pública não entra na conta. */
function readSignupSituation(response, n, reference) {
  var draft = (response.rascunhos || []).filter(function (row) { return row.nicho === n; })[0];
  var sent = findSignupSubmission(response, reference);
  if (sent) { return SIGNUP_DECISIONS[sent.estado] || "Conferir"; }
  if (!reference) { return draft && draft.enviado ? "Pendente" : (draft && draft.devolvido ? "Devolvido" : "Rascunho"); }
  /* Referência conhecida que o banco não registrou: o que estiver em análise é de outro envio. */
  return draft && !draft.enviado && draft.revisao === reference ? "Rascunho" : "Conferir";
}

/* As mesmas recusas de texto de private.projetar, ditas antes do envio e com o nome do campo. O banco continua sendo quem decide. */
var SIGNUP_LABELS = { person: "Responsável", store: "Nome público", city: "Cidade", area: "Bairro ou área", bio: "Descrição", address: "Endereço",
  title: "Nome do item", group: "Grupo", docs: "Documentos (só letras, vírgula, ponto e vírgula e hífen)", project: "Projeto", detail: "Detalhe do projeto",
  extra: "Adicionais", day: "Dia", size: "Tamanho", color: "Cor" };

function signupBadText(value, min, max) {
  return typeof value !== "string" || value.trim().length < min || value.trim().length > max || /[\u0000-\u001f\u007f<>]/.test(value);
}
function signupServerProblem(payload) {
  var letter = /\p{L}/u;
  var wrong = function (name) { return "Revise o campo \u201c" + (SIGNUP_LABELS[name] || name) + "\u201d. Nada foi enviado."; };
  var names = ["person", "store", "city", "area", "bio", "address"];
  for (var i = 0; i < names.length; i += 1) {
    var name = names[i];
    if (name === "address" && payload.address === undefined) { continue; }
    var value = payload[name];
    if (signupBadText(value, 2, name === "bio" ? 800 : 120) || !letter.test(value)) { return wrong(name); }
    if ((name === "area" || name === "city") && /[0-9@\/]/.test(value)) { return "Em \u201c" + SIGNUP_LABELS[name] + "\u201d não use números, @ nem barra. Nada foi enviado."; }
  }
  for (var m = 0; m < payload.items.length; m += 1) {
    for (var r = 0; r < payload.items[m].length; r += 1) {
      var row = payload.items[m][r];
      var keys = Object.keys(row);
      for (var k = 0; k < keys.length; k += 1) {
        var key = keys[k];
        var text = row[key];
        if (["available", "daily", "price", "minutes", "limit"].indexOf(key) !== -1) { continue; }
        var needsWord = ["docs", "area", "project", "detail"].indexOf(key) !== -1;
        if (signupBadText(text, needsWord ? 2 : 1, 400) || (needsWord && !letter.test(text))) { return wrong(key); }
        if (m === 2 && key === "docs" && !/^[\p{L} ,;-]+$/u.test(text)) { return wrong(key); }
        if (m === 2 && key === "area" && /[0-9@\/]/.test(text)) { return "Na área do serviço não use números, @ nem barra. Nada foi enviado."; }
      }
    }
  }
  return "";
}

/* Mesmo conteúdo, sem depender da ordem das chaves (o banco devolve jsonb reordenado). */
function sameSignupData(a, b) {
  if (a === b) { return true; }
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) { return false; }
  var keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(function (key) {
    return Object.prototype.hasOwnProperty.call(b, key) && sameSignupData(a[key], b[key]);
  });
}

/* O que fazer no toque em enviar, depois de ler o servidor: "already" | "send" | "conflict" | "save". */
function planSignupSubmit(row, payload, knownRevision) {
  if (!row) { return "save"; }
  if (sameSignupData(row.dados, payload)) { return row.enviado ? "already" : "send"; }
  return row.revisao === knownRevision ? "save" : "conflict";
}

/* Depois de uma resposta perdida. "tried" é a revisão mandada para análise (nula = nem saiu); só o registro dela ou o
   próprio rascunho intacto dizem o que houve: conteúdo igual em outro envio não é prova.
   "decided" | "saved" | "check" (com "tried"); "done" | "saved" | "pending_old" | "none" (sem). */
function readSignupRecovery(response, n, payload, tried) {
  var row = (response.rascunhos || []).filter(function (item) { return item.nicho === n; })[0];
  if (findSignupSubmission(response, tried)) { return "decided"; }
  if (tried) { return row && !row.enviado && row.revisao === tried ? "saved" : "check"; }
  var same = Boolean(row) && sameSignupData(row.dados, payload);
  if (row && row.enviado) { return same ? "done" : "pending_old"; }
  return same ? "saved" : "none";
}

var SIGNUP_ERRORS = {
  REVISAO_DESATUALIZADA: "O servidor tem uma versão diferente da conferida nesta tela. Nada foi enviado agora. Atualize antes de tentar de novo.",
  MIDIA: "Há uma imagem que o servidor não aceita. Nada foi enviado.",
  FARMACIA: "O tipo desta loja no banco não combina com o nicho escolhido. Nada foi enviado."
};
function describeSignupFailure(failure) {
  var message = failure && failure.data && failure.data.message;
  return SIGNUP_ERRORS[message] || (failure && failure.status === 400 ?
    "O servidor recusou algum campo. Nada foi enviado. Revise o cadastro." :
    "Não deu para falar com o servidor. Nada foi confirmado.");
}
function isSignupAccessLost(failure) { return Boolean(failure) && (failure.status === 401 || failure.status === 403); }

if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildSignupPayload: buildSignupPayload, readSignupSituation: readSignupSituation,
    describeSignupFailure: describeSignupFailure, isSignupAccessLost: isSignupAccessLost,
    signupServerProblem: signupServerProblem, sameSignupData: sameSignupData, planSignupSubmit: planSignupSubmit,
    readSignupRecovery: readSignupRecovery,
    findSignupSubmission: findSignupSubmission };
}
