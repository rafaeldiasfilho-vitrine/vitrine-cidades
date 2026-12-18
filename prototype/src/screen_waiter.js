"use strict";
/* The waiter's service screen: #/garcom/<loja>. A map of the tables by color and the queue of orders and calls, oldest
   first. The waiter marks "peguei · levando" (optional) and "entregue na mesa N". An order waiting longer than the
   limit turns red. Prototype: the queue is this browser's (table_order_state.js); a real product needs a server,
   waiter login and a sound alert. */

var WAITER_FILTER = "pending";
var WAITER_NAME = "Garçom";
var WAITER_TABLE_COUNT = 12;
var WAITER_STATE_LABELS = { served: "servida", on_the_way: "a caminho", waiting: "esperando", calling: "chamando", late: "atrasada" };

function buildWaiterMapHtml(queue) {
  var tablesHtml = "";
  for (var tableNumber = 1; tableNumber <= WAITER_TABLE_COUNT; tableNumber += 1) {
    var stateName = queue.tableStates[tableNumber] || "free";
    tablesHtml += '<li class="waiter-table" data-table-state="' + stateName + '"><span class="waiter-table-number">' + tableNumber + '</span><span class="waiter-table-state">' + (WAITER_STATE_LABELS[stateName] || "livre") + "</span></li>";
  }
  return '<ul class="waiter-map" aria-label="Mapa das mesas">' + tablesHtml + "</ul>";
}

function buildWaiterTicketHtml(tableOrder, nowMs) {
  var isLate = isLateTableOrder(tableOrder, nowMs);
  var waitText = tableOrder.status === "delivered" ? "em " + formatTableWait(tableOrder.updatedAtMs - tableOrder.placedAtMs) : (isLate ? "⚠ " : "") + formatTableWait(nowMs - tableOrder.placedAtMs);
  var actionsHtml = listTableOrderActions(tableOrder).map(function (tableAction, index) {
    return '<button type="button" class="' + (tableAction.actionName === "deliver" ? "primary-button" : "ghost-button") + ' waiter-action" data-waiter-action="' + tableAction.actionName + '" data-order-code="' + escapeHtmlText(tableOrder.orderCode) + '">' + escapeHtmlText(tableAction.actionLabel) + "</button>";
  }).join("");
  return '<li class="waiter-ticket" data-status="' + tableOrder.status + '" data-late="' + isLate + '"><div class="waiter-ticket-head"><span class="waiter-ticket-table">Mesa ' + tableOrder.tableNumber + "</span>" +
    '<span class="waiter-ticket-meta"><span class="table-chip" data-order-status="' + tableOrder.status + '">' + escapeHtmlText(TABLE_ORDER_STATUS_LABELS[tableOrder.status]) + '</span> <span class="waiter-wait">' + waitText + "</span></span></div>" +
    '<ul class="waiter-ticket-items">' + tableOrder.items.map(function (orderItem) { return "<li>" + orderItem.quantity + "× " + escapeHtmlText(orderItem.productName) + "</li>"; }).join("") + "</ul>" +
    (tableOrder.noteText ? '<p class="muted-text">“' + escapeHtmlText(tableOrder.noteText) + "”</p>" : "") +
    '<p class="muted-text">Pedido ' + escapeHtmlText(tableOrder.orderCode) + (tableOrder.waiterName ? " · " + escapeHtmlText(tableOrder.waiterName) : "") + "</p>" +
    (actionsHtml ? '<div class="waiter-actions">' + actionsHtml + "</div>" : "") + "</li>";
}

function buildWaiterCallHtml(tableCall, nowMs) {
  return '<li class="waiter-ticket" data-status="calling"><div class="waiter-ticket-head"><span class="waiter-ticket-table">Mesa ' + tableCall.tableNumber + '</span><span class="waiter-wait">' + formatTableWait(nowMs - tableCall.placedAtMs) + "</span></div>" +
    "<p>" + (tableCall.callKind === "bill" ? "🧾 Pediu a conta" : "🔔 Chamou o garçom") + '</p><div class="waiter-actions"><button type="button" class="primary-button waiter-action" data-waiter-call="' + escapeHtmlText(tableCall.callCode) + '">Atendido</button></div></li>';
}

function buildWaiterBodyHtml(business) {
  var nowMs = Date.now();
  var tableState = loadTableState();
  var queue = buildWaiterQueue(tableState.orders, tableState.calls, business.businessSlug, nowMs);
  var ticketsHtml = "";
  if (WAITER_FILTER === "pending") { ticketsHtml = queue.openCalls.map(function (tableCall) { return buildWaiterCallHtml(tableCall, nowMs); }).join("") + queue.openOrders.map(function (tableOrder) { return buildWaiterTicketHtml(tableOrder, nowMs); }).join(""); }
  if (WAITER_FILTER === "delivered") { ticketsHtml = queue.deliveredOrders.map(function (tableOrder) { return buildWaiterTicketHtml(tableOrder, nowMs); }).join(""); }
  var pendingText = queue.pendingCount === 0 ? "Tudo em dia" : queue.pendingCount + (queue.pendingCount === 1 ? " pendente" : " pendentes") + (queue.lateCount ? " · " + queue.lateCount + " atrasado" + (queue.lateCount > 1 ? "s" : "") : "");
  var emptyText = WAITER_FILTER === "pending" ? "Nenhum pedido pendente. Quando uma mesa pedir, aparece aqui." : "Nenhuma entrega ainda.";
  return '<div class="waiter-summary" role="status" data-has-pending="' + (queue.pendingCount > 0) + '"><strong>' + pendingText + "</strong></div>" + buildWaiterMapHtml(queue) +
    '<div class="waiter-filters" role="group" aria-label="Filtro">' + [["pending", "Pendentes"], ["delivered", "Entregues"]].map(function (filterItem) {
      return '<button type="button" class="waiter-filter' + (WAITER_FILTER === filterItem[0] ? " is-on" : "") + '" data-waiter-filter="' + filterItem[0] + '" aria-pressed="' + (WAITER_FILTER === filterItem[0]) + '">' + filterItem[1] + "</button>";
    }).join("") + '</div><ul class="waiter-queue">' + (ticketsHtml || '<li class="waiter-empty">' + emptyText + "</li>") + "</ul>";
}

function renderWaiterScreen(screenRootElement, businessSlug) {
  var business = findDemoBusinessBySlug(businessSlug);
  var headerHtml = '<div class="screen-header"><a class="back-button" href="#/" aria-label="Voltar">←</a><h1 class="screen-title">Tela do garçom</h1></div>';
  if (!business || !canBusinessTakeTableOrders(business)) {
    screenRootElement.innerHTML = headerHtml + '<div class="empty-state"><div class="empty-state-emoji" aria-hidden="true">🍽️</div>Esta loja não atende pedidos de mesa.</div><a class="primary-button empty-state-action" href="#/">Ver comércios</a>';
    return;
  }
  screenRootElement.innerHTML = headerHtml + '<p class="waiter-lead">' + escapeHtmlText(business.businessName) + " · pedidos feitos pelo QR das mesas. Você marca cada passo e o cliente vê na hora.</p>" +
    '<div class="waiter-board" id="waiter-board" aria-live="polite"></div>' +
    '<div class="demo-footer-note">Demonstração: os pedidos vêm deste aparelho. Para testar, abra <a href="#/mesa/' + escapeHtmlText(businessSlug) + '/7">a mesa 7</a> em outra aba e peça algo. Pedido parado há mais de ' + TABLE_ORDER_LATE_AFTER_MINUTES + " minutos fica vermelho.</div>";
  var boardElement = document.getElementById("waiter-board");
  function redraw(focusSelector) {
    boardElement.innerHTML = buildWaiterBodyHtml(business);
    var focusTarget = focusSelector && boardElement.querySelector(focusSelector);
    if (focusTarget) { focusTarget.focus(); }
  }
  redraw();
  /* The waiting clocks tick; stopped when the screen changes. */
  var clockTimer = window.setInterval(function () { if (document.body.contains(boardElement) && !boardElement.contains(document.activeElement)) { redraw(); } }, 15000);
  registerRouteCleanup(function () { window.clearInterval(clockTimer); });
  boardElement.addEventListener("click", function (clickEvent) {
    var filterButton = clickEvent.target.closest("[data-waiter-filter]");
    if (filterButton) { WAITER_FILTER = filterButton.getAttribute("data-waiter-filter"); redraw('[data-waiter-filter="' + WAITER_FILTER + '"]'); return; }
    var callButton = clickEvent.target.closest("[data-waiter-call]");
    if (callButton) { resolveStoredTableCall(callButton.getAttribute("data-waiter-call")); redraw(); showToastMessage("Chamado atendido."); return; }
    var actionButton = clickEvent.target.closest("[data-waiter-action]");
    if (!actionButton) { return; }
    var orderCode = actionButton.getAttribute("data-order-code");
    var actionResult = applyTableOrderAction(findTableOrderByCode(orderCode), actionButton.getAttribute("data-waiter-action"), Date.now(), WAITER_NAME);
    if (actionResult.code !== "SUCCESS_ACTION_APPLIED") { showToastMessage("Esse pedido já mudou. Veja como está agora."); redraw(); return; }
    saveTableOrder(actionResult.tableOrder);
    if (actionResult.tableOrder.status === "delivered") { recordCompletedTableOrderActivity(business, actionResult.tableOrder); }
    redraw('[data-order-code="' + orderCode + '"]');
    showToastMessage("Mesa " + actionResult.tableOrder.tableNumber + ": " + TABLE_ORDER_STATUS_LABELS[actionResult.tableOrder.status].toLowerCase() + ".");
  });
  watchTableStateFromOtherTabs(function () { if (document.body.contains(boardElement)) { redraw(); } });
}

/* The owner dashboard counts the order once it is delivered, with products and totals and no personal data. */
function recordCompletedTableOrderActivity(business, tableOrder) {
  var activityItems = tableOrder.items.map(function (orderItem) {
    return { productSlug: orderItem.productSlug, productName: orderItem.productName, quantity: orderItem.quantity, unitPriceCents: orderItem.unitPriceCents };
  });
  var eventResult = buildOrderActivityEvent(business, activityItems, "pickup", "Pagamento na mesa", tableOrder.totalCents, new Date());
  if (eventResult.code === "SUCCESS_EVENT_BUILT") { recordMerchantActivityEvent(eventResult.activityEvent); }
}
