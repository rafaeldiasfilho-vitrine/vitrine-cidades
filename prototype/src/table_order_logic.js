"use strict";
/* Orders placed from a table (2026-12-18): the table has a QR code / NFC tag that opens the menu of the store with the
   table number already filled in (#/mesa/<loja>/<mesa>). The customer orders, the waiter sees it in a queue by table
   (#/garcom/<loja>), takes it and marks "entregue" at the table, and the owner reads the totals on the dashboard.
   Pure and self-contained. In the prototype everything lives in this browser (table_order_state.js); a real product
   needs a server, waiter login and a sound alert. Dates come in as parameters. */

var TABLE_ORDER_KEEP_MS = 2 * 24 * 60 * 60 * 1000;
var TABLE_ORDER_LIMIT = 60;
var TABLE_CALL_LIMIT = 30;
var TABLE_MAX_NUMBER = 99;
var TABLE_ORDER_LATE_AFTER_MINUTES = 8; /* the owner will choose this; fixed in the demo */
var TABLE_ORDER_STATUSES = ["received", "on_the_way", "delivered"];
var TABLE_ORDER_STATUS_LABELS = { received: "Recebido", on_the_way: "A caminho da mesa", delivered: "Entregue" };

function cleanTableText(anyText, maxLength) {
  if (typeof anyText !== "string") { return ""; }
  return anyText.replace(/[\u0000-\u001F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength || 120);
}

/* "7", " 07 " -> 7. Anything that is not a whole table number from 1 to 99 is rejected. */
function parseTableNumber(anyValue) {
  var numberText = String(anyValue == null ? "" : anyValue).trim();
  if (!/^\d{1,2}$/.test(numberText)) { return null; }
  var tableNumber = parseInt(numberText, 10);
  return tableNumber >= 1 && tableNumber <= TABLE_MAX_NUMBER ? tableNumber : null;
}

/* Only a store that serves food and has a menu can take table orders (a pharmacy is a directory only). */
function canBusinessTakeTableOrders(business) {
  if (!business || !Array.isArray(business.menuSections)) { return false; }
  if (business.businessCategory === "farmacia" || business.categorySlug === "farmacias") { return false; }
  return business.menuSections.some(function (section) { return Array.isArray(section.products) && section.products.length > 0; });
}

function findProductInBusiness(business, productSlug) {
  var foundProduct = null;
  (business.menuSections || []).forEach(function (section) {
    (section.products || []).forEach(function (product) { if (product.productSlug === productSlug) { foundProduct = product; } });
  });
  return foundProduct;
}

function makeTableCode(randomNumbers) {
  var codeAlphabet = "ACDEFGHJKMNPQRTUVWXY34679";
  return (randomNumbers || []).slice(0, 4).map(function (randomNumber) {
    return codeAlphabet.charAt(Math.floor(Math.max(0, Math.min(0.999999, randomNumber)) * codeAlphabet.length));
  }).join("");
}

/* bagLines: [{ productSlug, quantity }]. Prices come from the menu, never from the screen. A sold-out item stops the order. */
function buildTableOrder(business, tableNumber, bagLines, noteText, nowMs, orderCode) {
  if (!canBusinessTakeTableOrders(business)) { return { code: "ERROR_STORE_HAS_NO_TABLE_ORDERS" }; }
  if (parseTableNumber(tableNumber) === null) { return { code: "ERROR_INVALID_TABLE" }; }
  if (!/^[A-Z0-9]{4}$/.test(String(orderCode))) { return { code: "ERROR_INVALID_ORDER_CODE" }; }
  var orderItems = [];
  var soldOutName = "";
  (Array.isArray(bagLines) ? bagLines : []).forEach(function (bagLine) {
    var product = findProductInBusiness(business, bagLine && bagLine.productSlug);
    if (!product || !Number.isInteger(bagLine.quantity) || bagLine.quantity < 1 || bagLine.quantity > 20) { return; }
    if (product.soldOut) { soldOutName = soldOutName || product.productName; return; }
    orderItems.push({ productSlug: product.productSlug, productName: cleanTableText(product.productName, 80), quantity: bagLine.quantity,
      unitPriceCents: product.priceCents, totalCents: product.priceCents * bagLine.quantity });
  });
  if (soldOutName) { return { code: "ERROR_ITEM_SOLD_OUT", productName: soldOutName }; }
  if (orderItems.length === 0) { return { code: "ERROR_EMPTY_ORDER" }; }
  var tableOrder = {
    orderCode: orderCode, businessSlug: business.businessSlug, tableNumber: parseTableNumber(tableNumber), items: orderItems,
    totalCents: orderItems.reduce(function (sum, orderItem) { return sum + orderItem.totalCents; }, 0), noteText: cleanTableText(noteText, 120),
    status: "received", statusHistory: [{ status: "received", atMs: nowMs }], placedAtMs: nowMs, updatedAtMs: nowMs, waiterName: ""
  };
  return { code: "SUCCESS_TABLE_ORDER_BUILT", tableOrder: tableOrder };
}

function isValidTableOrder(tableOrder) {
  if (!tableOrder || typeof tableOrder !== "object") { return false; }
  if (!/^[A-Z0-9]{4}$/.test(String(tableOrder.orderCode)) || typeof tableOrder.businessSlug !== "string") { return false; }
  if (parseTableNumber(tableOrder.tableNumber) === null || TABLE_ORDER_STATUSES.indexOf(tableOrder.status) === -1) { return false; }
  if (!Number.isInteger(tableOrder.placedAtMs) || !Number.isInteger(tableOrder.updatedAtMs) || !Number.isInteger(tableOrder.totalCents)) { return false; }
  if (!Array.isArray(tableOrder.statusHistory) || tableOrder.statusHistory.length === 0) { return false; }
  if (tableOrder.statusHistory[tableOrder.statusHistory.length - 1].status !== tableOrder.status) { return false; }
  return Array.isArray(tableOrder.items) && tableOrder.items.length > 0 && tableOrder.items.every(function (orderItem) {
    return orderItem && typeof orderItem.productName === "string" && Number.isInteger(orderItem.quantity) && orderItem.quantity > 0 && Number.isInteger(orderItem.totalCents);
  });
}

/* What the waiter can do: "pickup" (peguei, levando) is optional; "deliver" works from received or on_the_way. */
function listTableOrderActions(tableOrder) {
  if (!tableOrder) { return []; }
  if (tableOrder.status === "received") { return [{ actionName: "pickup", actionLabel: "Peguei · levando" }, { actionName: "deliver", actionLabel: "Entregue na mesa " + tableOrder.tableNumber }]; }
  if (tableOrder.status === "on_the_way") { return [{ actionName: "deliver", actionLabel: "✔ Entregue na mesa " + tableOrder.tableNumber }]; }
  return [];
}

function applyTableOrderAction(tableOrder, actionName, nowMs, waiterName) {
  var allowedAction = listTableOrderActions(tableOrder).find(function (tableAction) { return tableAction.actionName === actionName; });
  if (!allowedAction || !Number.isInteger(nowMs)) { return { code: "ERROR_ACTION_NOT_ALLOWED", tableOrder: tableOrder }; }
  var nextStatus = actionName === "pickup" ? "on_the_way" : "delivered";
  var changedOrder = Object.assign({}, tableOrder, { status: nextStatus, updatedAtMs: nowMs, statusHistory: tableOrder.statusHistory.concat([{ status: nextStatus, atMs: nowMs }]) });
  if (nextStatus !== "received") { changedOrder.waiterName = cleanTableText(waiterName, 30) || "Garçom"; }
  return { code: "SUCCESS_ACTION_APPLIED", tableOrder: changedOrder };
}

/* The customer asks for the waiter or for the bill without raising a hand. One open call per table and kind. */
function buildTableCall(business, tableNumber, callKind, existingCalls, nowMs, callCode) {
  if (!canBusinessTakeTableOrders(business)) { return { code: "ERROR_STORE_HAS_NO_TABLE_ORDERS" }; }
  if (parseTableNumber(tableNumber) === null) { return { code: "ERROR_INVALID_TABLE" }; }
  if (callKind !== "waiter" && callKind !== "bill") { return { code: "ERROR_INVALID_CALL_KIND" }; }
  var alreadyOpen = (existingCalls || []).some(function (tableCall) {
    return tableCall.businessSlug === business.businessSlug && tableCall.tableNumber === parseTableNumber(tableNumber) && tableCall.callKind === callKind && !tableCall.resolvedAtMs;
  });
  if (alreadyOpen) { return { code: "ERROR_CALL_ALREADY_OPEN" }; }
  return { code: "SUCCESS_TABLE_CALL_BUILT", tableCall: { callCode: callCode, businessSlug: business.businessSlug, tableNumber: parseTableNumber(tableNumber), callKind: callKind, placedAtMs: nowMs, resolvedAtMs: 0 } };
}

function isLateTableOrder(tableOrder, nowMs) {
  return Boolean(tableOrder) && tableOrder.status !== "delivered" && nowMs - tableOrder.placedAtMs >= TABLE_ORDER_LATE_AFTER_MINUTES * 60000;
}

/* Oldest first, so the table that waits longest is on top. Late orders and open calls are flagged for the waiter. */
function buildWaiterQueue(tableOrders, tableCalls, businessSlug, nowMs) {
  var openOrders = tableOrders.filter(function (tableOrder) { return tableOrder.businessSlug === businessSlug && tableOrder.status !== "delivered"; })
    .sort(function (first, second) { return first.placedAtMs - second.placedAtMs; });
  var openCalls = tableCalls.filter(function (tableCall) { return tableCall.businessSlug === businessSlug && !tableCall.resolvedAtMs; })
    .sort(function (first, second) { return first.placedAtMs - second.placedAtMs; });
  var deliveredOrders = tableOrders.filter(function (tableOrder) { return tableOrder.businessSlug === businessSlug && tableOrder.status === "delivered"; })
    .sort(function (first, second) { return second.updatedAtMs - first.updatedAtMs; });
  /* One state per table, most urgent first: late, calling, waiting, on the way; a table with only delivered orders is served. */
  var urgencyRank = { served: 0, on_the_way: 1, waiting: 2, calling: 3, late: 4 };
  var tableStates = {};
  function raiseTableState(tableNumber, nextState) {
    if (urgencyRank[nextState] > (tableStates[tableNumber] ? urgencyRank[tableStates[tableNumber]] : -1)) { tableStates[tableNumber] = nextState; }
  }
  tableOrders.forEach(function (tableOrder) {
    if (tableOrder.businessSlug !== businessSlug) { return; }
    if (tableOrder.status === "delivered") { raiseTableState(tableOrder.tableNumber, "served"); return; }
    raiseTableState(tableOrder.tableNumber, isLateTableOrder(tableOrder, nowMs) ? "late" : (tableOrder.status === "received" ? "waiting" : "on_the_way"));
  });
  openCalls.forEach(function (tableCall) { raiseTableState(tableCall.tableNumber, "calling"); });
  return { openOrders: openOrders, openCalls: openCalls, deliveredOrders: deliveredOrders, tableStates: tableStates,
    pendingCount: openOrders.length + openCalls.length, lateCount: openOrders.filter(function (tableOrder) { return isLateTableOrder(tableOrder, nowMs); }).length };
}

function resolveTableCall(tableCalls, callCode, nowMs) {
  return tableCalls.map(function (tableCall) { return tableCall.callCode === callCode && !tableCall.resolvedAtMs ? Object.assign({}, tableCall, { resolvedAtMs: nowMs }) : tableCall; });
}

/* What the customer at the table reads: no promise of time, only what the waiter marked. */
function describeTableOrderForCustomer(tableOrder) {
  if (tableOrder.status === "received") { return { statusKind: "waiting", statusText: "Recebido", detailText: "O garçom foi avisado do seu pedido." }; }
  if (tableOrder.status === "on_the_way") { return { statusKind: "moving", statusText: "A caminho", detailText: "O garçom pegou o pedido e está levando à sua mesa." }; }
  return { statusKind: "done", statusText: "Entregue", detailText: "Entregue na sua mesa. Bom apetite!" };
}

/* The owner counts a table order only when the waiter marks it delivered (same rule as orders placed by the app). */
function summarizeTableOrdersForOwner(tableOrders, businessSlug, nowMs) {
  var storeOrders = tableOrders.filter(function (tableOrder) { return tableOrder.businessSlug === businessSlug; });
  var delivered = storeOrders.filter(function (tableOrder) { return tableOrder.status === "delivered"; });
  var byTable = {};
  var byWaiter = {};
  delivered.forEach(function (tableOrder) {
    var tableRow = byTable[tableOrder.tableNumber] || (byTable[tableOrder.tableNumber] = { tableNumber: tableOrder.tableNumber, orderCount: 0, totalCents: 0 });
    tableRow.orderCount += 1; tableRow.totalCents += tableOrder.totalCents;
    var waiterRow = byWaiter[tableOrder.waiterName] || (byWaiter[tableOrder.waiterName] = { waiterName: tableOrder.waiterName, deliveredCount: 0, totalWaitMs: 0 });
    waiterRow.deliveredCount += 1; waiterRow.totalWaitMs += tableOrder.updatedAtMs - tableOrder.placedAtMs;
  });
  var totalWaitMs = delivered.reduce(function (sum, tableOrder) { return sum + (tableOrder.updatedAtMs - tableOrder.placedAtMs); }, 0);
  return {
    deliveredCount: delivered.length, totalCents: delivered.reduce(function (sum, tableOrder) { return sum + tableOrder.totalCents; }, 0),
    averageWaitMs: delivered.length ? Math.round(totalWaitMs / delivered.length) : 0,
    openCount: storeOrders.length - delivered.length, lateOpenCount: storeOrders.filter(function (tableOrder) { return isLateTableOrder(tableOrder, nowMs); }).length,
    tables: Object.keys(byTable).map(function (key) { return byTable[key]; }).sort(function (first, second) { return second.totalCents - first.totalCents; }),
    waiters: Object.keys(byWaiter).map(function (key) { return { waiterName: byWaiter[key].waiterName, deliveredCount: byWaiter[key].deliveredCount, averageWaitMs: Math.round(byWaiter[key].totalWaitMs / byWaiter[key].deliveredCount) }; })
  };
}

/* Stored state: invalid or older than 2 days is dropped, the rest is capped. */
function validateStoredTableState(storedState, nowMs) {
  var storedOrders = storedState && Array.isArray(storedState.orders) ? storedState.orders : [];
  var storedCalls = storedState && Array.isArray(storedState.calls) ? storedState.calls : [];
  var keptOrders = storedOrders.filter(function (tableOrder) { return isValidTableOrder(tableOrder) && nowMs - tableOrder.placedAtMs < TABLE_ORDER_KEEP_MS; }).slice(0, TABLE_ORDER_LIMIT);
  var keptCalls = storedCalls.filter(function (tableCall) {
    return tableCall && typeof tableCall.callCode === "string" && typeof tableCall.businessSlug === "string" && parseTableNumber(tableCall.tableNumber) !== null &&
      (tableCall.callKind === "waiter" || tableCall.callKind === "bill") && Number.isInteger(tableCall.placedAtMs) && nowMs - tableCall.placedAtMs < TABLE_ORDER_KEEP_MS;
  }).slice(0, TABLE_CALL_LIMIT);
  var isClean = keptOrders.length === storedOrders.length && keptCalls.length === storedCalls.length;
  return { code: isClean ? "SUCCESS_TABLE_STATE_VALID" : "SUCCESS_TABLE_STATE_CLEANED", tableState: { orders: keptOrders, calls: keptCalls } };
}

/* Public link a table's QR code or NFC tag carries. Slug and table are checked so the URL cannot be bent. */
function buildTableLinkUrl(publicAppUrl, businessSlug, tableNumber) {
  if (typeof businessSlug !== "string" || !/^[a-z0-9-]+$/.test(businessSlug)) { return { code: "ERROR_INVALID_SLUG" }; }
  if (parseTableNumber(tableNumber) === null) { return { code: "ERROR_INVALID_TABLE" }; }
  var baseUrl = String(publicAppUrl || "").replace(/#.*$/, "");
  if (!/^https:\/\//.test(baseUrl)) { return { code: "ERROR_INVALID_BASE_URL" }; }
  return { code: "SUCCESS_LINK_BUILT", linkUrl: baseUrl + "#/mesa/" + businessSlug + "/" + parseTableNumber(tableNumber) };
}

function formatTableWait(waitMs) {
  var totalSeconds = Math.max(0, Math.floor(waitMs / 1000));
  return String(Math.floor(totalSeconds / 60)).padStart(2, "0") + ":" + String(totalSeconds % 60).padStart(2, "0");
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    parseTableNumber: parseTableNumber, canBusinessTakeTableOrders: canBusinessTakeTableOrders, makeTableCode: makeTableCode, buildTableOrder: buildTableOrder,
    isValidTableOrder: isValidTableOrder, listTableOrderActions: listTableOrderActions, applyTableOrderAction: applyTableOrderAction, buildTableCall: buildTableCall,
    isLateTableOrder: isLateTableOrder, buildWaiterQueue: buildWaiterQueue, resolveTableCall: resolveTableCall, describeTableOrderForCustomer: describeTableOrderForCustomer,
    summarizeTableOrdersForOwner: summarizeTableOrdersForOwner, validateStoredTableState: validateStoredTableState, formatTableWait: formatTableWait, buildTableLinkUrl: buildTableLinkUrl,
    TABLE_ORDER_LATE_AFTER_MINUTES: TABLE_ORDER_LATE_AFTER_MINUTES, TABLE_ORDER_STATUS_LABELS: TABLE_ORDER_STATUS_LABELS, TABLE_ORDER_KEEP_MS: TABLE_ORDER_KEEP_MS
  };
}
