"use strict";
/* Caixa de pedidos do modo real: "Acabou", "Fechado hoje" e horário de hoje gravados no banco.
   Também redesenha a tela atual quando o estado muda. */

var STORE_OPERATION_MEMBERSHIP = {}; /* slug -> id da loja no banco, ou "" para conta sem acesso */
var STORE_OPERATION_PANEL_SLUG = "";
var STORE_OPERATION_DRAFTS = {}; /* slug -> horário digitado e ainda não confirmado: { dia, versao, values, sent } */

/* O que dizer quando o envio não foi feito. Sem resposta não se sabe se foi. */
var STORE_OPERATION_NOTICE_TEXTS = {
  mudou_em_outro_lugar: "Sua alteração NÃO foi salva: mudou em outro aparelho. Confira como está agora.",
  dia_mudou: "Sua alteração NÃO foi salva: o dia virou. Confira e faça de novo.",
  recusado: "Sua alteração NÃO foi salva: o servidor recusou. Confira o horário.",
  unknown: "Não recebi resposta sobre a sua alteração. Confira como ficou antes de fazer de novo.",
  vencido: "Sua alteração NÃO foi salva: a última conferência com o servidor venceu. Confira como está e toque de novo.",
  rascunho: "O horário mudou no servidor. O que você digitou NÃO foi salvo."
};

var STORE_OPERATION_NOTES = {
  salvo: "Salvo no servidor.", mudou_em_outro_lugar: "Mudou em outro aparelho. Veja como está agora.",
  unknown: "Não sei se salvou. Conferindo antes de liberar.", dia_mudou: "O dia virou. Confira e toque de novo.",
  recusado: "O servidor recusou. Confira o horário.", conferido: "Conferido no servidor."
};

function formatOperationDay(isoText) { return isoText.slice(8, 10) + "/" + isoText.slice(5, 7); }

function findOperationException(state) {
  var found = state.excecoes.filter(function (exception) { return exception.dia === state.hoje; })[0];
  return found || { dia: state.hoje, tipo: "normal", turnos: null, versao: 0 };
}

function buildOperationStatusLine(controlKey) {
  var view = STORE_OPERATION_WRITES[controlKey];
  if (!view) { return ""; }
  var text = view.phase === "saving" ? "Salvando…" : STORE_OPERATION_NOTICES[controlKey] ? "" : STORE_OPERATION_NOTES[view.note] || "";
  return text ? '<span class="muted-text block-text" role="status">' + escapeHtmlText(text) + "</span>" : "";
}

/* Os turnos que estão valendo hoje; salvar manda todos eles, nunca só o primeiro. */
function listOperationTurns(business, state, exception) {
  if (exception.tipo === "horario") { return exception.turnos; }
  var weekly = business.weeklyHoursBeforeClosedToday || business.weeklyHours || {};
  var turns = weekly[["sun", "mon", "tue", "wed", "thu", "fri", "sat"][new Date(state.hoje + "T12:00:00Z").getUTCDay()]];
  return turns && turns.length ? turns : [["18:00", "23:00"]];
}

/* Valores dos campos: o que o lojista digitou, enquanto o horário do servidor for o mesmo em que ele começou. */
function readOperationHourValues(slug, turns, state, exception) {
  var draft = STORE_OPERATION_DRAFTS[slug];
  if (draft && (draft.dia !== state.hoje || draft.versao !== exception.versao)) {
    if (!draft.sent) { STORE_OPERATION_NOTICES[slug + ":hoje"] = { note: "rascunho", typed: draft.values }; }
    delete STORE_OPERATION_DRAFTS[slug];
    draft = null;
  }
  var saved = [].concat.apply([], turns);
  return draft && draft.values.length === saved.length ? draft.values : saved;
}

function buildOperationHourFields(values) {
  var fields = "";
  for (var index = 0; index < values.length; index += 2) {
    var turnName = values.length > 2 ? " (" + (index / 2 + 1) + "º horário)" : "";
    [["open", "Hoje abre às"], ["close", "e fecha às"]].forEach(function (end, offset) {
      var id = "operation-" + end[0] + "-input" + (index ? "-" + (index / 2 + 1) : "");
      fields += '<div class="field-group"><label class="field-label" for="' + id + '">' + end[1] + turnName + "</label>" +
        '<input id="' + id + '" class="field-input" data-operation-hour ' + buildBrazilTimeInputAttributes() + ' value="' + escapeHtmlText(values[index + offset]) + '"></div>';
    });
  }
  return fields;
}

function buildOperationNotice(controlKey) {
  var notice = STORE_OPERATION_NOTICES[controlKey];
  if (!notice) { return ""; }
  var typed = "";
  if (notice.typed) {
    var turns = [];
    for (var index = 0; index < notice.typed.length; index += 2) { turns.push(notice.typed[index] + " às " + notice.typed[index + 1]); }
    typed = '<span class="block-text">Você tinha digitado: ' + escapeHtmlText(turns.join(" e das ")) + '.</span> <button type="button" class="ghost-button" data-operation-reuse="' + escapeHtmlText(controlKey) + '">Usar o que digitei</button>';
  }
  return '<div class="closed-notice" role="alert" tabindex="-1" id="operation-notice-' + escapeHtmlText(controlKey) + '" data-operation-notice="' + escapeHtmlText(controlKey) + '">' +
    escapeHtmlText(STORE_OPERATION_NOTICE_TEXTS[notice.note]) + typed +
    ' <button type="button" class="ghost-button" data-operation-ack="' + escapeHtmlText(controlKey) + '">Entendi</button></div>';
}

function isOperationControlLocked(controlKey, entry) {
  var view = STORE_OPERATION_WRITES[controlKey];
  var expired = Boolean(entry && entry.stamp) && isStoreOperationExpired(entry.stamp, readMonotonicMs(), Date.now());
  return !entry || entry.status !== "conferido" || expired || Boolean(view && (view.phase !== "ready" || view.awaitingRead));
}

function buildServerOperationHtml(business) {
  var slug = business.businessSlug;
  var head = '<section class="owner-daily" id="server-operation" aria-labelledby="server-operation-title"><h2 class="section-heading" id="server-operation-title">Hoje na loja</h2>';
  var end = "</section>";
  var entry = STORE_OPERATION_STATE[slug];
  if (STORE_OPERATION_MEMBERSHIP[slug] === "") { return head + '<p class="owner-lead" role="status">Esta conta não tem acesso a esta loja.</p>' + end; }
  if (!entry || !entry.state || STORE_OPERATION_MEMBERSHIP[slug] === undefined) {
    return head + '<p class="owner-lead" role="status">' + (entry && entry.status !== "conferido" ? "Não deu para conferir no servidor. Tentando de novo." : "Conferindo no servidor…") + "</p>" + end;
  }
  var state = entry.state;
  var exception = findOperationException(state);
  var todayKey = slug + ":hoje";
  var todayLocked = isOperationControlLocked(todayKey, entry) ? " disabled" : "";
  var todayText = exception.tipo === "fechado" ? "Fechada hoje." : exception.tipo === "horario"
    ? "Hoje das " + exception.turnos.map(function (turn) { return turn[0] + " às " + turn[1]; }).join(" e das ") + "." : "Horário de sempre.";
  var values = readOperationHourValues(slug, listOperationTurns(business, state, exception), state, exception);
  var products = business.menuSections.map(function (section) {
    return section.products.map(function (product) {
      var item = state.itens.filter(function (row) { return row.item === product.productSlug; })[0];
      if (!item) { return ""; }
      var key = slug + ":item:" + item.item;
      return '<div class="addon-option"><span><strong>' + escapeHtmlText(product.productName) + "</strong> " + (item.acabou ? "acabou" : "disponível") + buildOperationStatusLine(key) + buildOperationNotice(key) + "</span>" +
        ' <button type="button" class="ghost-button" id="operation-item-' + escapeHtmlText(item.item) + '" data-operation-item="' + escapeHtmlText(item.item) + '"' + (isOperationControlLocked(key, entry) ? " disabled" : "") + ">" +
        (item.acabou ? "Voltou" : "Acabou") + "</button></div>";
    }).join("");
  }).join("");
  return head + (entry.status !== "conferido" ? '<p class="closed-notice" role="status">Sem conexão: isto pode estar desatualizado.</p>' : "") +
    '<div class="owner-daily-card"><p class="owner-daily-card-title"><strong>Hoje, ' + formatOperationDay(state.hoje) + '</strong> <span class="muted-text">' + escapeHtmlText(todayText) + "</span></p>" +
    '<div class="operating-actions"><button type="button" class="ghost-button" id="operation-close-button"' + todayLocked + ">" + (exception.tipo === "fechado" ? "Já fechada hoje" : "Fechar hoje") + "</button> " +
    '<button type="button" class="ghost-button" id="operation-normal-button"' + todayLocked + ">Voltar ao horário de sempre</button></div>" +
    buildOperationNotice(todayKey) +
    '<form class="operating-form-row" id="operation-hours-form" novalidate>' + buildOperationHourFields(values) + '<button type="submit" class="ghost-button" id="operation-save-button"' + todayLocked + ">Salvar horário de hoje</button></form>" +
    buildOperationStatusLine(todayKey) + "</div>" +
    '<div class="owner-daily-card"><p class="owner-daily-card-title"><strong>Acabou algum produto?</strong> <span class="muted-text">continua assim até você tocar em "Voltou"</span></p>' + products + "</div>" +
    '<p class="owner-metric-note">Não há aviso com a tela fechada. Recesso, horário da semana, "Feito hoje" e "Sobrou hoje" ainda não são gravados no servidor.</p>' + end;
}

function loadOperationMembership(slug) {
  return readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY).then(function (token) {
    if (!token) { return; }
    return requestServer("/rest/v1/membros?select=loja_id,lojas(slug)", null, token).then(function (rows) {
      var found = rows.filter(function (row) { return row.lojas && row.lojas.slug === slug; })[0];
      STORE_OPERATION_MEMBERSHIP[slug] = found ? found.loja_id : "";
    });
  }).catch(function (failure) { if (failure && failure.status === 403) { STORE_OPERATION_MEMBERSHIP[slug] = ""; } });
}

function redrawServerOperation() {
  var section = document.getElementById("server-operation");
  var business = findDemoBusinessBySlug(STORE_OPERATION_PANEL_SLUG);
  if (!section || !business) { return; }
  var active = document.activeElement;
  var focusedId = active && section.contains(active) ? active.id : "";
  var caret = focusedId && typeof active.selectionStart === "number" ? [active.selectionStart, active.selectionEnd] : null;
  section.outerHTML = buildServerOperationHtml(business);
  wireServerOperation(business);
  var again = focusedId ? document.getElementById(focusedId) : null;
  if (focusNewOperationNotice(again)) { return; }
  if (!again || again.disabled) { return; }
  again.focus({ preventScroll: true });
  if (caret) { again.setSelectionRange(caret[0], caret[1]); }
}

/* Aviso novo recebe o foco uma vez, a não ser que o lojista esteja digitando. */
function focusNewOperationNotice(focused) {
  if (focused && focused.tagName === "INPUT") { return false; }
  var active = document.activeElement;
  var section = document.getElementById("server-operation");
  if (active && active !== document.body && !section.contains(active)) { return false; }
  var unseen = Array.prototype.filter.call(section.querySelectorAll("[data-operation-notice]"), function (element) {
    return !STORE_OPERATION_NOTICES[element.getAttribute("data-operation-notice")].seen;
  })[0];
  if (!unseen) { return false; }
  STORE_OPERATION_NOTICES[unseen.getAttribute("data-operation-notice")].seen = true;
  unseen.focus();
  return true;
}

function wireServerOperation(business) {
  var slug = business.businessSlug;
  var section = document.getElementById("server-operation");
  var sendToday = function (kind, turns, typed) {
    var state = STORE_OPERATION_STATE[slug].state;
    /* "dia" e "versao" são os que estavam na tela no toque. */
    sendStoreOperationWrite(slug, slug + ":hoje", { rpc: "definir_excecao_hoje", typed: typed,
      args: { p_loja: STORE_OPERATION_MEMBERSHIP[slug], p_dia: state.hoje, p_tipo: kind, p_turnos: turns, p_versao: findOperationException(state).versao } });
  };
  var closeButton = section.querySelector("#operation-close-button");
  if (!closeButton) { return; }
  var dropDraft = function () { if (isStoreOperationFresh(slug)) { delete STORE_OPERATION_DRAFTS[slug]; } };
  section.querySelectorAll("[data-operation-ack]").forEach(function (button) {
    button.addEventListener("click", function () { delete STORE_OPERATION_NOTICES[button.getAttribute("data-operation-ack")]; redrawServerOperation(); });
  });
  section.querySelectorAll("[data-operation-reuse]").forEach(function (button) {
    button.addEventListener("click", function () {
      var key = button.getAttribute("data-operation-reuse");
      var state = STORE_OPERATION_STATE[slug].state;
      /* Volta para os campos sobre o horário atual; nada é enviado sem tocar em Salvar. */
      STORE_OPERATION_DRAFTS[slug] = { dia: state.hoje, versao: findOperationException(state).versao, values: STORE_OPERATION_NOTICES[key].typed, sent: false };
      delete STORE_OPERATION_NOTICES[key];
      redrawServerOperation();
    });
  });
  var hourInputs = Array.prototype.slice.call(section.querySelectorAll("[data-operation-hour]"));
  var readValues = function () { return hourInputs.map(function (input) { return input.value; }); };
  var keepDraft = function (sent) {
    var state = STORE_OPERATION_STATE[slug].state;
    var previous = STORE_OPERATION_DRAFTS[slug];
    STORE_OPERATION_DRAFTS[slug] = { dia: previous ? previous.dia : state.hoje, versao: previous ? previous.versao : findOperationException(state).versao, values: readValues(), sent: sent };
  };
  hourInputs.forEach(function (input) { input.addEventListener("input", function () { keepDraft(false); }); });
  closeButton.addEventListener("click", function () { dropDraft(); sendToday("fechado", null); });
  section.querySelector("#operation-normal-button").addEventListener("click", function () { dropDraft(); sendToday("normal", null); });
  section.querySelector("#operation-hours-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var times = readValues().map(function (value) { return parseBrazilTimeText(value).timeValue; });
    var turns = [];
    for (var index = 0; index < times.length; index += 2) { turns.push([times[index], times[index + 1]]); }
    if (turns.some(function (turn) { return !turn[0] || !turn[1] || turn[0] === turn[1]; })) { showToastMessage("Escreva o horário assim: 18:00. Abrir e fechar precisam ser diferentes."); return; }
    keepDraft(true);
    sendToday("horario", turns, readValues());
  });
  section.querySelectorAll("[data-operation-item]").forEach(function (button) {
    button.addEventListener("click", function () {
      var itemSlug = button.getAttribute("data-operation-item");
      var item = STORE_OPERATION_STATE[slug].state.itens.filter(function (row) { return row.item === itemSlug; })[0];
      sendStoreOperationWrite(slug, slug + ":item:" + itemSlug, { rpc: "marcar_acabou", args: { p_item: item.id, p_acabou: !item.acabou, p_versao: item.versao } });
    });
  });
}

/* Chamado pela caixa de pedidos do modo real depois de desenhar: põe os controles da loja acima dos pedidos.
   Sem conta, a entrada é a da própria caixa. */
function mountServerStorePanel(screenRootElement, business) {
  STORE_OPERATION_PANEL_SLUG = business.businessSlug;
  if (!isStoreSignedIn()) { /* outra conta não herda o acesso nem os avisos da anterior */
    STORE_OPERATION_MEMBERSHIP = {};
    STORE_OPERATION_WRITES = {};
    STORE_OPERATION_DRAFTS = {};
    STORE_OPERATION_NOTICES = {};
    return;
  }
  var inbox = screenRootElement.querySelector("#owner-inbox");
  if (!inbox || !isServerStore(business.businessSlug)) { return; }
  inbox.insertAdjacentHTML("beforebegin", buildServerOperationHtml(business));
  wireServerOperation(business);
  if (STORE_OPERATION_MEMBERSHIP[business.businessSlug] === undefined) {
    loadOperationMembership(business.businessSlug).then(redrawServerOperation);
  }
}

/* Telas que mostram aberto, fechado ou esgotado são redesenhadas sem mexer na rolagem; quem está digitando não é
   interrompido (a próxima mudança ou a próxima tela já usa o estado novo). */
var STORE_OPERATION_OWNER_ROUTES = ["painel", "dono", "administrador", "admin"];
var STORE_OPERATION_REDRAW_ROUTES = ["", "loja", "carrinho", "categoria"];
function redrawForStoreOperation(changedSlugs) {
  var parsedRoute = parseRouteFromHash(window.location.hash);
  if (STORE_OPERATION_OWNER_ROUTES.indexOf(parsedRoute.routeName) !== -1) { if (changedSlugs.indexOf(STORE_OPERATION_PANEL_SLUG) !== -1) { redrawServerOperation(); } return; }
  if (STORE_OPERATION_REDRAW_ROUTES.indexOf(parsedRoute.routeName) === -1) { return; }
  var active = document.activeElement;
  if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) { return; }
  if (document.querySelector("dialog[open], [aria-modal='true']:not([hidden])")) { return; }
  var keptScrollY = window.scrollY;
  runRouteCleanups();
  renderRouteScreen(document.getElementById("screen-root"), parsedRoute.routeName, parsedRoute.routeParam, parsedRoute.routeExtra || "");
  placeCheckoutFooterAboveNavigation();
  updateCartBadgeCount();
  if (typeof hideBlockedLinks === "function") { hideBlockedLinks(document); }
  window.scrollTo(0, keptScrollY);
}
STORE_OPERATION_LISTENERS.push(redrawForStoreOperation);
