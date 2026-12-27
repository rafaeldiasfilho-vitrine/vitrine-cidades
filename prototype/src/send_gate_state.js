"use strict";
/* Portão de envio, um registro por loja: quem pode dar baixa ou mandar, decidido em uma transação do IndexedDB,
   que o navegador serializa entre abas e processos (o localStorage sozinho não garante isso). A cópia no
   localStorage serve só para desenhar a tela. Guarda contadores, fichas aleatórias e a chave do envio, nada pessoal.
   epoch: sobe a cada pedido concluído ou cancelamento; uma revisão montada antes não vale mais.
   waiting: chave de um envio que pode ter chegado. claims: envios começando (starting) ou no ar (posting). */

var SEND_GATE_KEY = "vitrine-envio-portao";
var SEND_GATE_DB = "vitrine-envio";
var SEND_LEFT_KEY = "vitrine-envio-saiu";

function readLeftPages() {
  try { return JSON.parse(window.localStorage.getItem(SEND_LEFT_KEY)) || []; } catch (storageError) { return []; }
}
function dropLeftClaims(record) {
  var left = readLeftPages();
  Object.keys(record.claims).forEach(function (token) { if (left.indexOf(record.claims[token].owner) !== -1) { delete record.claims[token]; } });
  return record;
}

function readSendGateMirror() {
  try { return JSON.parse(window.localStorage.getItem(SEND_GATE_KEY)) || {}; } catch (storageError) { return {}; }
}
function emptySendGate() { return { epoch: 0, waiting: null, sent: [], claims: {} }; }
function wasSendConfirmed(businessSlug, key) { return (viewSendGate(businessSlug).sent || []).indexOf(key) !== -1; }
function viewSendGate(businessSlug) { return dropLeftClaims(readSendGateMirror()[businessSlug] || emptySendGate()); }
function writeSendGateMirror(businessSlug, record) {
  var all = readSendGateMirror();
  all[businessSlug] = record;
  try { window.localStorage.setItem(SEND_GATE_KEY, JSON.stringify(all)); } catch (storageError) { /* private mode */ }
}

/* Cada página segura uma trava com o próprio nome enquanto vive. Aba clonada é outra página, com outro nome. */
var SEND_PAGE_ID = null;
var SEND_PAGE_READY = null;
function readSendPageId() {
  if (!SEND_PAGE_ID) { SEND_PAGE_ID = window.crypto.randomUUID(); }
  return SEND_PAGE_ID;
}
function holdPageLock() {
  if (SEND_PAGE_READY) { return SEND_PAGE_READY; }
  if (typeof navigator === "undefined" || !navigator.locks || !navigator.locks.query) { return (SEND_PAGE_READY = Promise.resolve()); }
  SEND_PAGE_READY = new Promise(function (ready) {
    navigator.locks.request("vitrine-pagina:" + readSendPageId(), function () { ready(); return new Promise(function () {}); });
  });
  return SEND_PAGE_READY;
}
/* Donos de reservas que ainda não começaram a mandar e já fecharam. Sem Web Locks, ninguém é dado como morto. */
function findDeadOwners(businessSlug) {
  if (typeof navigator === "undefined" || !navigator.locks || !navigator.locks.query) { return Promise.resolve([]); }
  var owners = Object.keys(viewSendGate(businessSlug).claims).map(function (token) { return viewSendGate(businessSlug).claims[token].owner; });
  if (!owners.length) { return Promise.resolve([]); }
  return navigator.locks.query().then(function (state) {
    var alive = (state.held || []).concat(state.pending || []).map(function (lock) { return lock.name; });
    return owners.filter(function (owner) { return alive.indexOf("vitrine-pagina:" + owner) === -1; });
  });
}

var SEND_GATE_DATABASE = null;
function openSendGateDatabase() {
  if (SEND_GATE_DATABASE) { return SEND_GATE_DATABASE; }
  SEND_GATE_DATABASE = new Promise(function (resolve, reject) {
    var fail = function () { SEND_GATE_DATABASE = null; reject(new Error("send gate unavailable")); };
    try {
      var request = window.indexedDB.open(SEND_GATE_DB, 1);
      request.onupgradeneeded = function () { request.result.createObjectStore("lojas"); };
      request.onsuccess = function () { request.result.onclose = function () { SEND_GATE_DATABASE = null; }; resolve(request.result); };
      request.onerror = fail;
    } catch (failure) { fail(); }
  });
  return SEND_GATE_DATABASE;
}

/* Lê, muda e grava o registro de uma loja de uma vez. change(record) devolve a resposta; é síncrona.
   Se o navegador tem IndexedDB e a transação falha, rejeita: quem chamou não manda nem dá baixa na dúvida.
   Só onde não existe IndexedDB (ou nos testes no Node) vale o localStorage, garantia menor. */
function updateSendGate(businessSlug, change) {
  var apply = function (stored) {
    var record = dropLeftClaims(stored || emptySendGate());
    var result = change(record);
    writeSendGateMirror(businessSlug, record);
    return { record: record, result: result };
  };
  if (!window.indexedDB) {
    try { return Promise.resolve(apply(readSendGateMirror()[businessSlug]).result); } catch (failure) { return Promise.reject(failure); }
  }
  return openSendGateDatabase().then(function (database) {
    var before = null;
    return new Promise(function (resolve, reject) {
      var transaction = database.transaction("lojas", "readwrite");
      var store = transaction.objectStore("lojas");
      var answer;
      var read = store.get(businessSlug);
      read.onsuccess = function () {
        before = JSON.stringify(viewSendGate(businessSlug));
        var done = apply(read.result);
        answer = done.result;
        store.put(done.record, businessSlug);
      };
      transaction.oncomplete = function () { resolve(answer); };
      transaction.onerror = transaction.onabort = function () { reject(transaction.error || new Error("send gate aborted")); };
    }).catch(function (failure) {
      SEND_GATE_DATABASE = null;
      if (before) { writeSendGateMirror(businessSlug, JSON.parse(before)); } /* desfaz o que não foi gravado */
      throw failure;
    });
  });
}

/* No toque: a intenção fica registrada antes de login, resumo ou animação. */
function reserveServerSend(businessSlug) {
  var token = window.crypto.randomUUID();
  var owner = readSendPageId();
  holdPageLock();
  var done = updateSendGate(businessSlug, function (record) { record.claims[token] = { owner: owner, state: "starting" }; });
  done.catch(function () { /* quem envia trata; isto só evita erro solto enquanto espera */ });
  return { token: token, ready: done };
}
/* Última conferência antes do POST: a reserva continua lá e nada foi concluído desde a revisão. */
function commitServerSend(businessSlug, token, reviewEpoch, key) {
  return updateSendGate(businessSlug, function (record) {
    var claim = record.claims[token];
    if (!claim) { return "cancelled"; }
    /* A mesma chave já concluída pode repetir: o banco devolve o mesmo pedido. */
    if (record.epoch !== reviewEpoch && (record.sent || []).indexOf(key) === -1) { delete record.claims[token]; return "stale"; }
    /* Um envio por vez em cada loja: com outra chave no ar ou sem resposta, este não sai (a sacola pode ser a mesma). */
    var pending = typeof readServerSends === "function" ? readServerSends()[businessSlug] : null;
    var isBusy = Object.keys(record.claims).some(function (other) { return other !== token && record.claims[other].state === "posting" && record.claims[other].key !== key; }) ||
      Boolean(record.waiting && record.waiting !== key && pending && pending.key === record.waiting);
    if (isBusy) { delete record.claims[token]; return "busy"; }
    claim.state = "posting";
    claim.key = key;
    record.waiting = key;
    return "ok";
  });
}
/* Pedido aceito pelo servidor. Só a primeira confirmação de cada chave vence as revisões abertas. */
function markServerSent(businessSlug, token, key) {
  return updateSendGate(businessSlug, function (record) {
    var sent = record.sent || [];
    if (sent.indexOf(key) === -1) { record.sent = sent.concat([key]).slice(-30); record.epoch += 1; }
    if (record.waiting === key) { record.waiting = null; }
    Object.keys(record.claims).forEach(function (other) { if (other === token || record.claims[other].key === key) { delete record.claims[other]; } });
  });
}
/* A chave não vai mais virar pedido (recusa, abandono, nada saiu). */
function closeServerClaim(businessSlug, token, resolvedKey) {
  return updateSendGate(businessSlug, function (record) {
    if (resolvedKey && record.waiting === resolvedKey) { record.waiting = null; }
    delete record.claims[token];
    if (resolvedKey) { Object.keys(record.claims).forEach(function (other) { if (record.claims[other].key === resolvedKey) { delete record.claims[other]; } }); }
  });
}
/* Escolha da pessoa: o que estava começando não sai mais, e revisões antigas deixam de valer. */
function cancelServerReservations(businessSlug) {
  return updateSendGate(businessSlug, function (record) {
    /* Sem pendência gravada, nada daquela reserva pode ter saído, mesmo que ela diga "no ar". */
    var doubt = hasUnansweredServerSend(businessSlug);
    Object.keys(record.claims).forEach(function (token) { if (record.claims[token].state === "starting" || !doubt) { delete record.claims[token]; } });
    record.epoch += 1;
    return record.epoch;
  });
}
/* Solta só a tentativa escolhida e o que ainda não saiu; o que outra chave já pôs no ar continua. */
function unlockSendGate(businessSlug, key) {
  return updateSendGate(businessSlug, function (record) {
    if (record.waiting === key) { record.waiting = null; }
    Object.keys(record.claims).forEach(function (token) { if (record.claims[token].state === "starting" || record.claims[token].key === key) { delete record.claims[token]; } });
    record.epoch += 1;
    return record.epoch;
  });
}
/* Baixa sem servidor (demonstração ou WhatsApp): só se a revisão ainda vale e nada está começando ou em dúvida. */
function claimLocalSend(businessSlug, reviewEpoch) {
  return findDeadOwners(businessSlug).then(function (dead) {
    return updateSendGate(businessSlug, function (record) {
      Object.keys(record.claims).forEach(function (token) {
        if (dead.indexOf(record.claims[token].owner) !== -1) { delete record.claims[token]; }
      });
      if (record.epoch !== reviewEpoch) { return "stale"; }
      /* A dúvida vale enquanto a pendência existe; sem ela e sem reserva, o registro ficou órfão. */
      if (!Object.keys(record.claims).length && !hasUnansweredServerSend(businessSlug)) { record.waiting = null; }
      if (record.waiting || Object.keys(record.claims).length) { return "waiting"; }
      record.epoch += 1;
      return "ok";
    });
  });
}
function reapDeadReservations(businessSlug) {
  return findDeadOwners(businessSlug).then(function (dead) {
    if (!dead.length) { return false; }
    return updateSendGate(businessSlug, function (record) {
      Object.keys(record.claims).forEach(function (token) {
        if (dead.indexOf(record.claims[token].owner) !== -1) { delete record.claims[token]; }
      });
      return true;
    });
  });
}
function hasServerReservation(businessSlug) { return Object.keys(viewSendGate(businessSlug).claims).length > 0; }

/* Apagar os dados do aparelho também zera o portão; sem isto o registro voltaria do IndexedDB. A sacola mora em
   outro banco e é apagada dentro da própria vez; includeCart é só para começar um roteiro de teste do zero.
   Só responde depois de apagado de fato; abortar ou falhar rejeita. */
function resetSendGate(includeCart) {
  try { window.localStorage.removeItem(SEND_GATE_KEY); window.localStorage.removeItem(SEND_LEFT_KEY); } catch (storageError) { /* private mode */ }
  if (!window.indexedDB) { return Promise.resolve(); }
  return openSendGateDatabase().then(function (database) {
    return new Promise(function (resolve, reject) {
      var transaction = database.transaction("lojas", "readwrite");
      transaction.oncomplete = function () { resolve(); };
      transaction.onabort = function () { reject(transaction.error || new Error("send gate not cleared")); };
      transaction.objectStore("lojas").clear();
    });
  }).then(function () { return includeCart ? clearCartDatabase() : undefined; });
}

/* Sair ou recarregar a página solta as reservas dela (a dúvida de um envio no ar continua gravada). Gravar o nome
   no localStorage é imediato; uma transação aberta durante a saída pode não terminar. Clonar a aba não dispara isto. */
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("pagehide", function () {
    if (!SEND_PAGE_ID) { return; }
    var left = readLeftPages().concat(SEND_PAGE_ID).slice(-50);
    try { window.localStorage.setItem(SEND_LEFT_KEY, JSON.stringify(left)); } catch (storageError) { /* private mode */ }
    SEND_PAGE_ID = null; /* se a página voltar do cache do navegador, é uma página nova */
    SEND_PAGE_READY = null;
  });
}
