"use strict";
/* Telas do que o perfil não abre, a caixa de pedidos do modo real e o sumiço dos links que levariam a elas. */

function renderUnavailableScreen(screenRootElement) {
  screenRootElement.innerHTML = '<div class="empty-state"><h1 class="screen-title">Área indisponível</h1>' +
    "<p>Esta parte ainda não funciona de verdade, por isso fica fechada aqui.</p></div>" +
    '<a class="primary-button empty-state-action" href="#/">Voltar ao início</a>';
}

/* QR de mesa antigo ou novo: diz a verdade e leva ao cardápio. Nada é enviado. */
function renderTableNoticeScreen(screenRootElement, routeName, routeParam) {
  var business = routeName === "mesa" ? findDemoBusinessBySlug(routeParam) : null;
  screenRootElement.innerHTML = '<div class="empty-state"><h1 class="screen-title">Pedido na mesa indisponível</h1>' +
    "<p>Este QR não faz pedidos.<br>Chame o garçom ou peça no balcão.</p></div>" +
    '<a class="primary-button empty-state-action" href="' + (business ? "#/loja/" + escapeHtmlText(business.businessSlug) : "#/") + '">' +
    (business ? "Ver o cardápio" : "Voltar ao início") + "</a>";
}

var STORE_ACCOUNT_CHANGE_HOOK = null;
function redrawAfterStoreAccountChange(business) {
  if (STORE_ACCOUNT_CHANGE_HOOK) { STORE_ACCOUNT_CHANGE_HOOK(); return; }
  refreshOwnerInbox(business);
}

/* Modo real: só os pedidos que o banco entrega para a conta. Sem números, mesas nem controles de demonstração. */
function renderServerStoreInboxScreen(screenRootElement, routeParam) {
  if (routeParam && !isServerStore(routeParam)) { renderUnavailableScreen(screenRootElement); return; }
  var ownSlugs = isStoreSignedIn() ? SERVER_STORE_LINK.slugs.filter(isServerStore) : [];
  var shownSlug = routeParam || ownSlugs[0] || VITRINE_SERVER_CONFIG.storeSlugs[0];
  var business = findDemoBusinessBySlug(shownSlug);
  var routeName = parseRouteFromHash(window.location.hash).routeName;
  var storeLinks = ownSlugs.length > 1 ? '<nav class="server-store-links" aria-label="Suas lojas">' + ownSlugs.map(function (slug) {
    return '<a class="ghost-button" href="#/' + routeName + "/" + escapeHtmlText(slug) + '"' + (slug === shownSlug ? ' aria-current="page"' : "") + ">" +
      escapeHtmlText(findDemoBusinessBySlug(slug).businessName) + "</a>";
  }).join("") + "</nav>" : "";
  screenRootElement.innerHTML = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Pedidos da loja</h1></div>' +
    (ownSlugs.indexOf(shownSlug) !== -1 || routeParam ? '<p class="muted-text server-store-name">' + escapeHtmlText(business.businessName) + "</p>" : "") +
    storeLinks + buildOwnerInboxHtml(business) +
    '<p class="muted-text server-store-note">Aqui aparecem só os pedidos pelo app. Vendas, mesas e outros ajustes da loja ainda não funcionam neste modo.</p>' +
    '<p class="server-store-note"><a class="ghost-button" href="cadastro.html">Cadastro da loja</a></p>';
  wireOwnerInbox(business);
  if (typeof mountServerStorePanel === "function") { mountServerStorePanel(screenRootElement, business); }
  var redraw = function () { if (document.body.contains(screenRootElement)) { runRouteCleanups(); renderServerStoreInboxScreen(screenRootElement, routeParam); hideBlockedLinks(document); } };
  STORE_ACCOUNT_CHANGE_HOOK = redraw;
  registerRouteCleanup(function () { STORE_ACCOUNT_CHANGE_HOOK = null; });
  if (isStoreSignedIn()) {
    watchServerOrders(function () {
      var nowOwn = SERVER_STORE_LINK.slugs.filter(isServerStore);
      if (nowOwn.join() !== ownSlugs.join()) { redraw(); return; }
      refreshOwnerInbox(business);
    });
  }
}

/* Links para telas fechadas somem (o roteador barra o endereço de qualquer jeito). */
function hideBlockedLinks(rootElement) {
  var profile = readAppProfile();
  rootElement.querySelectorAll('a[href^="#/"]').forEach(function (link) {
    var access = resolveRouteAccess(profile, parseRouteFromHash(link.getAttribute("href")).routeName);
    var isBlocked = access === "unavailable" || access === "table";
    link.classList.toggle("profile-blocked", isBlocked);
    if (link.parentElement && link.parentElement.tagName === "LI") { link.parentElement.classList.toggle("profile-blocked", isBlocked); }
  });
  rootElement.querySelectorAll(".site-footer ul").forEach(function (list) {
    if (list.parentElement) { list.parentElement.classList.toggle("profile-blocked", !list.querySelector("li:not(.profile-blocked)")); }
  });
}

/* ---------- Pedido pelo app sem servidor ----------
   Fora da apresentação, um pedido "pelo app" sem servidor ficaria só no aparelho e nenhuma loja veria. Então ele não é
   oferecido nem gravado; o caminho é o WhatsApp. Feito por fora das telas de sacola e envio (arquivos da rodada do
   servidor). Um envio ao servidor ainda sem resposta continua travado como antes, para não duplicar. */
var APP_ORDER_OFF_TEXT = "O pedido pelo app ainda não chega à loja aqui. Envie pelo WhatsApp.";
var DEVICE_ONLY_STATUS = { statusKind: "unknown", statusText: "Só neste aparelho",
  detailText: "Este pedido não foi enviado à loja pelo app. Para confirmar, fale com a loja." };

function isAppOrderUnreachable() { return readAppProfile() === "buyer"; }

if (typeof window !== "undefined" && typeof beginSendStepByApp === "function") {
  var beginStepWithStore = beginSendStepByApp, buildPendingWithApp = buildPendingStepHtml, renderSendWithApp = renderOrderSendScreen,
    renderCartWithApp = renderCartScreen, privacyNoteWithApp = buildOrderPrivacyNoticeText, describeWithStore = describeAppOrderForCustomer,
    buildTrackBarWithStore = buildTrackBarHtml, buildTimelineWithStore = buildTrackTimelineHtml,
    renderMyOrdersWithStore = renderMyOrdersScreen, renderTrackWithStore = renderAppOrderTrackScreen;

  beginSendStepByApp = function (businessSlug) {
    return isAppOrderUnreachable() ? { code: "ERROR_APP_ORDER_UNAVAILABLE" } : beginStepWithStore(businessSlug);
  };
  buildPendingStepHtml = function (sendStep, stepNumber, totalCount, isNextStep) {
    if (!isAppOrderUnreachable() || !sendStep.canUseApp || isSendWaitingForServer(sendStep.businessSlug)) {
      return buildPendingWithApp(sendStep, stepNumber, totalCount, isNextStep);
    }
    return buildPendingWithApp(Object.assign({}, sendStep, { canUseApp: false }), stepNumber, totalCount, isNextStep)
      .replace("Farmácia aparece só como diretório.", APP_ORDER_OFF_TEXT);
  };
  renderOrderSendScreen = function (screenRootElement) {
    renderSendWithApp(screenRootElement);
    if (!isAppOrderUnreachable()) { return; }
    /* Os textos de "marcado como enviado" são os da própria tela: abrir o WhatsApp e marcar são coisas diferentes. */
    replaceScreenText(screenRootElement, ".demo-footer-note", "Demonstração: lojas e telefones fictícios, menos os da RD Engenharia, que é real.");
  };
  renderCartScreen = function (screenRootElement) {
    renderCartWithApp(screenRootElement);
    if (!isAppOrderUnreachable()) { return; }
    replaceScreenText(screenRootElement, ".demo-footer-note", "Na demonstração, o pedido sai pelo WhatsApp e vai para um número de teste.");
  };
  buildOrderPrivacyNoticeText = function (businessName, includesAppOrders) {
    return privacyNoteWithApp(businessName, includesAppOrders === true && !isAppOrderUnreachable());
  };
  /* Pedidos antigos guardados no aparelho não podem aparecer como recebidos ou a caminho. */
  describeAppOrderForCustomer = function (appOrder) {
    return appOrder && isAppOrderUnreachable() ? DEVICE_ONLY_STATUS : describeWithStore(appOrder);
  };
  buildTrackBarHtml = function (appOrder) { return isAppOrderUnreachable() ? "" : buildTrackBarWithStore(appOrder); };
  buildTrackTimelineHtml = function (appOrder) { return isAppOrderUnreachable() ? "" : buildTimelineWithStore(appOrder); };
  renderMyOrdersScreen = function (screenRootElement) {
    renderMyOrdersWithStore(screenRootElement);
    if (!isAppOrderUnreachable()) { return; }
    replaceScreenText(screenRootElement, ".my-orders-lead", "Anotações de pedidos guardadas neste aparelho.");
    replaceScreenText(screenRootElement, ".demo-footer-note", "Nenhuma loja acompanha estes pedidos pelo app.");
  };
  renderAppOrderTrackScreen = function (screenRootElement, orderCode) {
    renderTrackWithStore(screenRootElement, orderCode);
    if (!isAppOrderUnreachable()) { return; }
    var storeLine = screenRootElement.querySelector(".track-store");
    if (storeLine) { storeLine.lastChild.textContent = storeLine.lastChild.textContent.replace(" · enviado às ", " · anotado às "); }
    screenRootElement.querySelectorAll(".track-handmade-note").forEach(function (note) { note.remove(); });
  };
}

function replaceScreenText(screenRootElement, selector, text) {
  screenRootElement.querySelectorAll(selector).forEach(function (element) { element.textContent = text; });
}

