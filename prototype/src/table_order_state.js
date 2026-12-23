"use strict";
/* Table orders and calls of the demo: localStorage of this browser stands in for the server. The customer at the table,
   the waiter screen and the owner dashboard read the same list, so a presenter can open them in several tabs and watch
   the status change (the "storage" event). Never sent anywhere; forgotten after 2 days. */

var TABLE_STATE_STORAGE_KEY = "vitrine-demo-table-orders-v1";

function loadTableState() {
  try {
    var storedText = window.localStorage.getItem(TABLE_STATE_STORAGE_KEY);
    if (!storedText) { return { orders: [], calls: [] }; }
    var validationResult = validateStoredTableState(JSON.parse(storedText), Date.now());
    if (validationResult.code !== "SUCCESS_TABLE_STATE_VALID") { saveTableState(validationResult.tableState); }
    return validationResult.tableState;
  } catch (storageError) { return { orders: [], calls: [] }; }
}

function saveTableState(tableState) {
  if (typeof PILOT_MODE === "undefined" || !PILOT_MODE) {
    try { window.localStorage.setItem(TABLE_STATE_STORAGE_KEY, JSON.stringify(tableState)); } catch (storageError) { /* private mode: demo goes on */ }
  }
}

function createUniqueTableCode() {
  var tableState = loadTableState();
  var takenCodes = tableState.orders.map(function (tableOrder) { return tableOrder.orderCode; }).concat(tableState.calls.map(function (tableCall) { return tableCall.callCode; }));
  var tableCode = "";
  for (var attempt = 0; attempt < 20; attempt += 1) {
    tableCode = makeTableCode([Math.random(), Math.random(), Math.random(), Math.random()]);
    if (takenCodes.indexOf(tableCode) === -1) { return tableCode; }
  }
  return tableCode;
}

function saveTableOrder(tableOrder) {
  var tableState = loadTableState();
  var otherOrders = tableState.orders.filter(function (storedOrder) { return storedOrder.orderCode !== tableOrder.orderCode; });
  tableState.orders = [tableOrder].concat(otherOrders).slice(0, TABLE_ORDER_LIMIT);
  saveTableState(tableState);
}

function findTableOrderByCode(orderCode) {
  return loadTableState().orders.find(function (tableOrder) { return tableOrder.orderCode === orderCode; }) || null;
}

function saveTableCall(tableCall) {
  var tableState = loadTableState();
  tableState.calls = [tableCall].concat(tableState.calls).slice(0, TABLE_CALL_LIMIT);
  saveTableState(tableState);
}

function resolveStoredTableCall(callCode) {
  var tableState = loadTableState();
  tableState.calls = resolveTableCall(tableState.calls, callCode, Date.now());
  saveTableState(tableState);
}

/* Redraw a screen when another tab changes the table state; stopped when the screen changes. */
function watchTableStateFromOtherTabs(onChange) {
  var storageHandler = function (storageEvent) { if (storageEvent.key === TABLE_STATE_STORAGE_KEY) { onChange(); } };
  window.addEventListener("storage", storageHandler);
  registerRouteCleanup(function () { window.removeEventListener("storage", storageHandler); });
}
