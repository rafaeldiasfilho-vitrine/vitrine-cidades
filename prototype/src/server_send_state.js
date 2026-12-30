"use strict";
/* Envio de um pedido ao servidor sem duplicar. A chave sai do próprio pedido: segredo deste aparelho + geração da
   sacola daquela loja + resumo do conteúdo. Abas diferentes chegam à mesma chave sem depender de relógio nem de trava.
   Só se guarda o que ficou sem resposta (chave e SHA-256), nunca nome ou endereço. */

var SERVER_PENDING_KEY = "vitrine-server-envio-pendente";
var SERVER_DEVICE_KEY = "vitrine-server-aparelho";
var SERVER_GENERATION_KEY = "vitrine-server-geracao";

function readServerSends() { return readServerStorage(window.localStorage, SERVER_PENDING_KEY) || {}; }
function saveServerSend(businessSlug, entry) {
  var sends = readServerSends();
  if (entry) { sends[businessSlug] = entry; } else { delete sends[businessSlug]; }
  writeServerStorage(window.localStorage, SERVER_PENDING_KEY, sends);
}
/* Apaga só a própria pendência: sem trava entre abas, a de outro envio pode estar no mesmo lugar. */
function dropServerSend(businessSlug, key) {
  if ((readServerSends()[businessSlug] || {}).key === key) { saveServerSend(businessSlug, null); }
}
function hasUnansweredServerSend(businessSlug) {
  var entry = readServerSends()[businessSlug];
  return Boolean(entry && (entry.uncertain || entry.signature));
}
/* Envio de antes das linhas que já tinha chegado: fica o aviso, com o código, até a pessoa conferir a sacola. */
function readLandedSend(businessSlug) { return (readServerSends()[businessSlug] || {}).landed || null; }
function isUnconfirmableServerSend(businessSlug) { return Boolean((readServerSends()[businessSlug] || {}).orphan); }
/* Sem resposta, nenhum outro caminho: nem a rota direta da mensagem. */
function isWhatsappBlocked(businessSlug) { return hasUnansweredServerSend(businessSlug) || hasServerReservation(businessSlug); }
/* No modo de teste, loja que não está no banco não pode "receber" um pedido que só fica neste aparelho. */
function isAppSendBlocked(businessSlug) { return isServerMode() && !isServerStore(businessSlug); }

function readSendGeneration(businessSlug) { return (readServerStorage(window.localStorage, SERVER_GENERATION_KEY) || {})[businessSlug] || 0; }
/* Sobe quando uma chave não serve mais (pedido confirmado, recusado, abandonado ou liberado). Repetir não sobe duas vezes. */
function closeSendGeneration(businessSlug, generation) {
  var all = readServerStorage(window.localStorage, SERVER_GENERATION_KEY) || {};
  all[businessSlug] = Math.max(all[businessSlug] || 0, generation + 1);
  writeServerStorage(window.localStorage, SERVER_GENERATION_KEY, all);
  return all[businessSlug];
}
/* Guardado junto da revisão do pedido: identifica a intenção, sem usar o relógio. */
function newSendIntent(businessSlug) { return { generation: readSendGeneration(businessSlug) }; }
/* Só por escolha explícita da pessoa, e só para a tentativa que o botão mostrou: um botão antigo não solta a
   pendência que outra aba criou depois. Responde null quando nada foi solto. */
function releaseServerSend(businessSlug, shownKey) {
  var entry = readServerSends()[businessSlug];
  if (!shownKey || !entry || entry.key !== shownKey || !(entry.orphan || entry.landed)) { return Promise.resolve(null); }
  closeSendGeneration(businessSlug, readSendGeneration(businessSlug));
  saveServerSend(businessSlug, null);
  return unlockSendGate(businessSlug, shownKey);
}

function hashText(text) {
  return window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (buffer) {
    return Array.prototype.map.call(new Uint8Array(buffer), function (byte) { return byte.toString(16).padStart(2, "0"); }).join("");
  });
}
function readDeviceSecret() {
  var secret = readServerStorage(window.localStorage, SERVER_DEVICE_KEY);
  if (secret) { return secret; }
  writeServerStorage(window.localStorage, SERVER_DEVICE_KEY, window.crypto.randomUUID());
  return readServerStorage(window.localStorage, SERVER_DEVICE_KEY) || window.crypto.randomUUID();
}

/* O servidor aceitou: primeiro fica gravado que aceitou, depois a baixa, e só então a pendência sai. Uma queda no
   meio é retomada por resumeConfirmedSends, e a baixa pode repetir sem tirar item a mais. */
function settleAcceptedSend(businessSlug, key, lines, generation) {
  var entry = readServerSends()[businessSlug];
  var isOwnEntry = Boolean(entry && entry.key === key);
  var sentLines = (isOwnEntry && entry.lines) || lines;
  if (isOwnEntry) { saveServerSend(businessSlug, { hash: entry.hash, key: key, lines: sentLines, uncertain: true, confirmed: true, generation: generation }); }
  if (typeof debitCartLines === "function" && !debitCartLines(businessSlug, sentLines, key)) { return false; }
  /* A pendência só sai depois de a baixa estar gravada. */
  var finish = function () { dropServerSend(businessSlug, key); closeSendGeneration(businessSlug, generation); };
  if (typeof cartAfterCommit === "function") { cartAfterCommit(finish); } else { finish(); }
  return true;
}
function resumeConfirmedSends() {
  var isConfirmed = function (businessSlug) { var entry = readServerSends()[businessSlug]; return Boolean(entry && entry.confirmed); };
  if (!Object.keys(readServerSends()).some(isConfirmed)) { return Promise.resolve(); }
  return withCartLock(function () {
    Object.keys(readServerSends()).filter(isConfirmed).forEach(function (businessSlug) {
      var entry = readServerSends()[businessSlug];
      settleAcceptedSend(businessSlug, entry.key, entry.lines, entry.generation || 0);
    });
  }).catch(function () { /* fica confirmada e é retomada depois */ });
}

/* Pendência da versão anterior ({signature, key}): guarda a mesma chave, troca o texto do pedido pelo resumo. */
function migrateServerSends() {
  var sends = readServerSends();
  var legacy = Object.keys(sends).filter(function (slug) { return sends[slug] && sends[slug].signature; });
  return Promise.all(legacy.map(function (slug) {
    var signature = sends[slug].signature;
    return hashText(signature).then(function (hash) {
      var current = readServerSends()[slug];
      if (current && current.signature === signature) { saveServerSend(slug, { hash: hash, key: current.key, uncertain: true }); }
    });
  }));
}

/* Uma aba por vez em cada loja, quando o navegador deixa. A chave igual já impede o pedido dobrado sem isso. */
function withSendLock(businessSlug, work) {
  if (typeof navigator !== "undefined" && navigator.locks) { return navigator.locks.request("vitrine-envio:" + businessSlug, work); }
  return work();
}

function rememberServerOrder(row) {
  var appOrder = mapServerOrder(row);
  SERVER_CUSTOMER_ORDERS = [appOrder].concat(SERVER_CUSTOMER_ORDERS.filter(function (order) { return order.serverId !== appOrder.serverId; }));
  markCustomerCacheWritten();
  return appOrder;
}

/* A chave é de outra sessão (a anterior se perdeu): não dá para conferir daqui. A pendência fica e trava o envio. */
function markUnconfirmable(businessSlug, entry) {
  saveServerSend(businessSlug, { hash: entry.hash, key: entry.key, uncertain: true, orphan: true });
  return { code: "ERROR_SEND_UNCONFIRMABLE" };
}

/* Pendência com outro conteúdo: a chave antiga é resolvida primeiro (pedido gravado, ou fechada de vez). */
function settlePreviousSend(businessSlug, entry, token, intent) {
  return requestServer("/rest/v1/rpc/abandonar_tentativa", { p_chave: entry.key }, token).then(function (previous) {
    if (previous && previous.pedido) {
      var found = { code: "ERROR_PREVIOUS_ORDER_SAVED", appOrder: rememberServerOrder(previous.pedido), bagUntouched: !entry.lines };
      var announce = function () {
        var isSettled = false;
        var turn = function () { return withCartLock(function () {
          if (entry.lines) { settleAcceptedSend(businessSlug, entry.key, entry.lines, intent.generation); }
          else { saveServerSend(businessSlug, { hash: entry.hash, key: entry.key, uncertain: true, landed: found.appOrder.orderCode }); }
          isSettled = true;
          return found;
        }); };
        /* Vez recusada por aviso (aba antiga): nada rodou, roda de novo. Só a gravação falhou: fica para retomar. */
        return turn().catch(function (failure) { if (failure && failure.cartNotice) { return turn(); } throw failure; })
          .catch(function (failure) { if (isSettled) { return found; } throw failure; });
      };
      return markServerSent(businessSlug, null, entry.key).then(announce, announce);
    }
    if (previous && previous.erro === "CHAVE_EM_USO") { return markUnconfirmable(businessSlug, entry); }
    if (!previous || !previous.abandonada) { return { code: "ERROR_SEND_UNCERTAIN" }; }
    dropServerSend(businessSlug, entry.key);
    intent.generation = closeSendGeneration(businessSlug, intent.generation);
    return closeServerClaim(businessSlug, null, entry.key).then(function () { return null; }, function () { return null; });
  }, function () { return { code: "ERROR_SEND_UNCERTAIN" }; });
}

function deliverServerOrder(body, hash, key, token, intent, reservation, reviewEpoch) {
  return commitServerSend(body.loja, reservation, reviewEpoch, key).then(function (answer) {
    if (answer === "cancelled") { return { code: "ERROR_SEND_CANCELLED" }; }
    if (answer === "stale") { return { code: "ERROR_REVIEW_STALE" }; }
    if (answer === "busy") { return { code: "ERROR_SEND_BUSY" }; }
    return postCommittedOrder(body, hash, key, token, intent, reservation);
  });
}

function postCommittedOrder(body, hash, key, token, intent, reservation) {
  var before = readServerSends()[body.loja];
  var wasUnanswered = Boolean(before && before.uncertain);
  /* Repetindo a mesma chave, valem as linhas do envio original. */
  var lines = (before && before.key === key && before.lines) || intent.lines;
  var entry = { hash: hash, key: key, lines: lines, uncertain: true };
  saveServerSend(body.loja, entry);
  var letGo = function (result) { return closeServerClaim(body.loja, reservation, key).then(function () { return result; }, function () { return result; }); };
  /* Sem registro gravado não se manda: uma resposta perdida viraria pedido em dobro. */
  if ((readServerSends()[body.loja] || {}).key !== key) { return letGo({ code: "ERROR_SERVER_UNREACHABLE" }); }
  /* A chave deixa de valer: apaga a pendência e a próxima tentativa usa outra. */
  var close = function (result) {
    dropServerSend(body.loja, key);
    intent.generation = closeSendGeneration(body.loja, intent.generation);
    return letGo(result);
  };
  /* A dúvida volta a ficar guardada mesmo que outro envio tenha escrito por cima. */
  var unsure = function () {
    var current = readServerSends()[body.loja];
    /* Resposta atrasada não ressuscita um envio já confirmado nem escreve por cima da dúvida de outro. */
    if (!wasSendConfirmed(body.loja, key) && (!current || (current.key === key && !current.confirmed))) { saveServerSend(body.loja, entry); }
    return { code: "ERROR_SEND_UNCERTAIN" };
  };
  return requestServer("/rest/v1/rpc/enviar_pedido", { p: Object.assign({ chave: key }, body) }, token).then(function (result) {
    if (result && result.pedido) {
      var appOrder = rememberServerOrder(result.pedido);
      var accept = function () {
        var sent = null;
        var turn = function () { return withCartLock(function () {
          settleAcceptedSend(body.loja, key, lines, intent.generation);
          sent = { code: "SUCCESS_SENT_BY_APP", appOrder: appOrder };
          return sent;
        }); };
        /* Vez recusada por aviso (aba antiga): nada rodou, roda de novo. Só a gravação falhou: fica para retomar. */
        return turn().catch(function (failure) { if (failure && failure.cartNotice) { return turn(); } throw failure; })
          .catch(function (failure) { if (sent) { return sent; } throw failure; });
      };
      return markServerSent(body.loja, reservation, key).then(accept, accept);
    }
    if (!result || !result.erro || result.erro === "SEM_SESSAO") { return unsure(); }
    if (result.erro === "CHAVE_EM_USO") { return markUnconfirmable(body.loja, entry); }
    /* O freio não diz nada sobre o envio anterior, que ainda pode chegar. */
    if (wasUnanswered && (result.erro === "MUITAS_TENTATIVAS" || result.erro === "MUITOS_PEDIDOS")) { return unsure(); }
    return close({ code: "ERROR_SERVER_REFUSED", response: result });
  }, function (failure) {
    /* 4xx: este envio foi barrado antes de gravar. Se um anterior já estava sem resposta, a dúvida continua. */
    if (failure.status >= 400 && failure.status < 500 && !wasUnanswered) {
      dropServerSend(body.loja, key);
      return letGo({ code: "ERROR_SERVER_UNREACHABLE" });
    }
    return unsure();
  });
}

function postServerOrder(body, hash, intent, reservation, reviewEpoch) {
  return migrateServerSends().then(function () {
    var wasConfirmed = Boolean((readServerSends()[body.loja] || {}).confirmed);
    var resumed = resumeConfirmedSends();
    if (wasConfirmed) {
      /* Baixa que faltava: enquanto não sair, nada novo; saindo agora, esta revisão é de antes dela. */
      return resumed.then(function () { return { code: (readServerSends()[body.loja] || {}).confirmed ? "ERROR_BAG_NOT_UPDATED" : "ERROR_REVIEW_STALE" }; });
    }
    if (readLandedSend(body.loja)) { return { code: "ERROR_PREVIOUS_ORDER_SAVED", bagUntouched: true, appOrder: { orderCode: readLandedSend(body.loja) } }; }
    if (isUnconfirmableServerSend(body.loja)) { return { code: "ERROR_SEND_UNCONFIRMABLE" }; }
    return ensureCustomerToken().then(function (token) {
      var entry = readServerSends()[body.loja];
      var plan = planServerSend(entry, hash, intent.lines);
      var settled = plan === "abandon-first" ? settlePreviousSend(body.loja, entry, token, intent) : Promise.resolve(null);
      return settled.then(function (stop) {
        if (stop) { return stop; }
        var key = plan === "reuse" ? Promise.resolve(entry.key)
          : hashText(readDeviceSecret() + "|" + body.loja + "|" + intent.generation + "|" + hash + (intent.lines ? "|" + JSON.stringify(intent.lines) : "")).then(function (text) { return "i-" + text.slice(0, 48); });
        return key.then(function (value) { return deliverServerOrder(body, hash, value, token, intent, reservation, reviewEpoch); });
      });
    });
  });
}

function sendOrderToServer(body, intent, reserved, reviewEpoch) {
  var sendIntent = intent || newSendIntent(body.loja);
  var epoch = typeof reviewEpoch === "number" ? reviewEpoch : viewSendGate(body.loja).epoch;
  var reservation = reserved || reserveServerSend(body.loja); /* antes de qualquer espera */
  /* A dúvida (waiting) fica; só a reserva deste envio é solta. */
  var done = function () { return closeServerClaim(body.loja, reservation.token, null).catch(function () { /* a reserva fica; cancelar solta */ }); };
  return reservation.ready.then(function () { return hashText(JSON.stringify(body)); }).then(function (hash) {
    return withSendLock(body.loja, function () { return postServerOrder(body, hash, sendIntent, reservation.token, epoch); });
  }).then(function (result) { return done().then(function () { return result; }); }, function (failure) {
    return done().then(function () {
      /* Falhou antes de mandar, mas um envio anterior pode seguir sem resposta. */
      if (hasUnansweredServerSend(body.loja)) { return { code: "ERROR_SEND_UNCERTAIN" }; }
      throw failure;
    });
  });
}
if (typeof window !== "undefined" && window.crypto && window.crypto.subtle) { migrateServerSends(); }
