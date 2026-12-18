"use strict";
/* The customer at the table: #/mesa/<loja>/<mesa>. The QR code (or NFC tag) on the table opens the store menu with the
   table number already set. The customer orders, follows each step the waiter marks, and can call the waiter or ask for
   the bill. No login, no address, no payment here: the bill is settled at the table. Prototype: state in this browser. */

var TABLE_MENU_BAG = {};
var TABLE_MENU_NOTE = "";
var TABLE_MENU_KEY = "";

function buildTableMenuProductsHtml(business) {
  return business.menuSections.map(function (section) {
    var rowsHtml = (section.products || []).map(function (product) {
      var quantity = TABLE_MENU_BAG[product.productSlug] || 0;
      var slugText = escapeHtmlText(product.productSlug);
      var controlsHtml = product.soldOut ? '<span class="table-soldout">Esgotado</span>' :
        '<div class="table-qty"><button type="button" class="table-qty-button" data-table-change="-1" data-product="' + slugText + '" aria-label="Menos ' + escapeHtmlText(product.productName) + '"' + (quantity === 0 ? " disabled" : "") + '>−</button>' +
        '<output class="table-qty-value" aria-live="polite">' + quantity + '</output>' +
        '<button type="button" class="table-qty-button" data-table-change="1" data-product="' + slugText + '" aria-label="Mais ' + escapeHtmlText(product.productName) + '">+</button></div>';
      return '<li class="table-product' + (product.soldOut ? " is-soldout" : "") + '"><span class="table-product-text"><strong>' + escapeHtmlText(product.productEmoji || "") + " " + escapeHtmlText(product.productName) + "</strong>" +
        (product.productDescription ? '<span class="muted-text block-text">' + escapeHtmlText(product.productDescription) + "</span>" : "") +
        '<span class="table-product-price">' + formatPriceCentsAsBRL(product.priceCents) + "</span></span>" + controlsHtml + "</li>";
    }).join("");
    return '<section class="table-section"><h2 class="table-section-title">' + escapeHtmlText(section.sectionName || section.sectionTitle || "Cardápio") + '</h2><ul class="table-products">' + rowsHtml + "</ul></section>";
  }).join("");
}

function readTableMenuBagLines() {
  return Object.keys(TABLE_MENU_BAG).filter(function (productSlug) { return TABLE_MENU_BAG[productSlug] > 0; })
    .map(function (productSlug) { return { productSlug: productSlug, quantity: TABLE_MENU_BAG[productSlug] }; });
}

function buildTableMenuBagHtml(business, tableNumber) {
  var bagLines = readTableMenuBagLines();
  if (bagLines.length === 0) { return '<p class="muted-text">Toque em “+” para montar o pedido. Ele vai direto ao garçom da sua mesa.</p>'; }
  var totalCents = 0;
  var linesHtml = bagLines.map(function (bagLine) {
    var product = findProductInBusiness(business, bagLine.productSlug);
    totalCents += product.priceCents * bagLine.quantity;
    return '<li class="table-bag-line"><span>' + bagLine.quantity + "× " + escapeHtmlText(product.productName) + "</span><span>" + formatPriceCentsAsBRL(product.priceCents * bagLine.quantity) + "</span></li>";
  }).join("");
  return '<ul class="table-bag-lines">' + linesHtml + '</ul><p class="table-bag-total"><span>Total</span><strong>' + formatPriceCentsAsBRL(totalCents) + "</strong></p>" +
    '<label class="table-note-label" for="table-note">Observação (ex.: sem gelo)</label><input class="table-note" id="table-note" type="text" maxlength="120" value="' + escapeHtmlText(TABLE_MENU_NOTE) + '">' +
    '<button type="button" class="primary-button table-send" id="table-send">Pedir para a mesa ' + tableNumber + '</button><p class="muted-text table-pay-note">A conta é paga no fim, na mesa ou no caixa.</p>';
}

function buildTableTrackingHtml(business, tableNumber) {
  var tableState = loadTableState();
  var ownOrders = tableState.orders.filter(function (tableOrder) { return tableOrder.businessSlug === business.businessSlug && tableOrder.tableNumber === tableNumber; });
  var openCalls = tableState.calls.filter(function (tableCall) { return tableCall.businessSlug === business.businessSlug && tableCall.tableNumber === tableNumber && !tableCall.resolvedAtMs; });
  var callsHtml = openCalls.map(function (tableCall) {
    return '<p class="table-call-notice" role="status">' + (tableCall.callKind === "bill" ? "🧾 Conta pedida" : "🔔 Garçom chamado") + " · aguardando atendimento</p>";
  }).join("");
  var ordersHtml = ownOrders.map(function (tableOrder) {
    var customerStatus = describeTableOrderForCustomer(tableOrder);
    var stepIndex = TABLE_ORDER_STATUSES.indexOf(tableOrder.status);
    return '<li class="table-track-order" data-status-kind="' + customerStatus.statusKind + '"><div class="table-track-head"><strong>Pedido ' + escapeHtmlText(tableOrder.orderCode) + '</strong><span class="table-chip" data-status-kind="' + customerStatus.statusKind + '">' + customerStatus.statusText + "</span></div>" +
      '<p class="muted-text">' + tableOrder.items.map(function (orderItem) { return orderItem.quantity + "× " + escapeHtmlText(orderItem.productName); }).join(", ") + "</p>" +
      '<ol class="table-steps" aria-label="Andamento">' + TABLE_ORDER_STATUSES.map(function (statusName, index) {
        return '<li class="table-step' + (index <= stepIndex ? " is-reached" : "") + '"' + (index === stepIndex ? ' aria-current="step"' : "") + ">" + TABLE_ORDER_STATUS_LABELS[statusName] + "</li>";
      }).join("") + "</ol><p class=\"table-track-detail\">" + escapeHtmlText(customerStatus.detailText) + "</p></li>";
  }).join("");
  if (!callsHtml && !ordersHtml) { return ""; }
  return '<h2 class="table-side-title">Acompanhe</h2>' + callsHtml + '<ul class="table-track-list">' + ordersHtml + "</ul>";
}

function renderTableMenuScreen(screenRootElement, businessSlug, tableText) {
  var business = findDemoBusinessBySlug(businessSlug);
  var tableNumber = parseTableNumber(tableText);
  var headerHtml = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Pedido na mesa</h1></div>';
  if (!business || !canBusinessTakeTableOrders(business) || tableNumber === null) {
    screenRootElement.innerHTML = headerHtml + '<div class="empty-state"><div class="empty-state-emoji" aria-hidden="true">🍽️</div>Esse QR da mesa não está certo.<br>Chame o garçom ou peça no balcão.</div><a class="primary-button empty-state-action" href="#/">Ver comércios</a>';
    return;
  }
  var routeKey = businessSlug + "/" + tableNumber;
  if (TABLE_MENU_KEY !== routeKey) { TABLE_MENU_KEY = routeKey; TABLE_MENU_BAG = {}; TABLE_MENU_NOTE = ""; }
  screenRootElement.innerHTML = headerHtml +
    '<div class="table-identity"><span class="table-identity-number" aria-hidden="true">' + tableNumber + '</span><div><h2 class="table-identity-store">' + escapeHtmlText(business.businessName) + '</h2><p class="muted-text">Você está na <strong>mesa ' + tableNumber + '</strong>. Peça aqui e o garçom leva até você.</p></div></div>' +
    '<div class="table-layout"><div class="table-menu" id="table-menu"></div><aside class="table-side"><section class="table-bag" id="table-bag" aria-label="Seu pedido"></section>' +
    '<div class="table-help"><button type="button" class="ghost-button" data-table-call="waiter">🔔 Chamar garçom</button><button type="button" class="ghost-button" data-table-call="bill">🧾 Pedir a conta</button></div>' +
    '<div class="table-tracking" id="table-tracking" aria-live="polite"></div></aside></div>' +
    '<div class="demo-footer-note">Demonstração: o garçom, o dono e o cliente usam este mesmo aparelho. Abra <a href="#/garcom/' + escapeHtmlText(businessSlug) + '">a tela do garçom</a> em outra aba para ver o pedido chegar.</div>';
  function redrawParts(keepFocusId) {
    document.getElementById("table-menu").innerHTML = buildTableMenuProductsHtml(business);
    document.getElementById("table-bag").innerHTML = buildTableMenuBagHtml(business, tableNumber);
    document.getElementById("table-tracking").innerHTML = buildTableTrackingHtml(business, tableNumber);
    var focusTarget = keepFocusId && screenRootElement.querySelector(keepFocusId);
    if (focusTarget && !focusTarget.disabled) { focusTarget.focus(); }
  }
  redrawParts();
  screenRootElement.addEventListener("input", function (inputEvent) { if (inputEvent.target.id === "table-note") { TABLE_MENU_NOTE = inputEvent.target.value; } });
  screenRootElement.addEventListener("click", function (clickEvent) {
    var changeButton = clickEvent.target.closest("[data-table-change]");
    if (changeButton) {
      var productSlug = changeButton.getAttribute("data-product");
      TABLE_MENU_BAG[productSlug] = Math.max(0, Math.min(20, (TABLE_MENU_BAG[productSlug] || 0) + parseInt(changeButton.getAttribute("data-table-change"), 10)));
      redrawParts('[data-product="' + productSlug + '"][data-table-change="' + changeButton.getAttribute("data-table-change") + '"]');
      return;
    }
    var callButton = clickEvent.target.closest("[data-table-call]");
    if (callButton) { sendTableCallFromMenu(business, tableNumber, callButton.getAttribute("data-table-call"), redrawParts); return; }
    if (clickEvent.target.closest("#table-send")) { sendTableOrderFromMenu(business, tableNumber, redrawParts); }
  });
  watchTableStateFromOtherTabs(function () { if (document.body.contains(screenRootElement)) { document.getElementById("table-tracking").innerHTML = buildTableTrackingHtml(business, tableNumber); } });
}

function sendTableOrderFromMenu(business, tableNumber, redrawParts) {
  var buildResult = buildTableOrder(business, tableNumber, readTableMenuBagLines(), TABLE_MENU_NOTE, Date.now(), createUniqueTableCode());
  if (buildResult.code === "ERROR_ITEM_SOLD_OUT") { showToastMessage(buildResult.productName + " acabou. Tire do pedido e tente de novo."); return; }
  if (buildResult.code !== "SUCCESS_TABLE_ORDER_BUILT") { showToastMessage("Escolha pelo menos um item para pedir."); return; }
  saveTableOrder(buildResult.tableOrder);
  TABLE_MENU_BAG = {}; TABLE_MENU_NOTE = "";
  redrawParts();
  showToastMessage("Pedido " + buildResult.tableOrder.orderCode + " enviado. O garçom já foi avisado.");
}

function sendTableCallFromMenu(business, tableNumber, callKind, redrawParts) {
  var callResult = buildTableCall(business, tableNumber, callKind, loadTableState().calls, Date.now(), createUniqueTableCode());
  if (callResult.code === "ERROR_CALL_ALREADY_OPEN") { showToastMessage("O garçom já foi avisado. Já já ele chega."); return; }
  if (callResult.code !== "SUCCESS_TABLE_CALL_BUILT") { return; }
  saveTableCall(callResult.tableCall);
  redrawParts();
  showToastMessage(callKind === "bill" ? "Conta pedida. O garçom já vai até a mesa." : "Garçom chamado.");
}
