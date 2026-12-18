"use strict";
/* Pedido na mesa (2026-12-18, pedido do Rafael): QR da mesa -> pedido -> tela do garçom -> entregue -> números do dono. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  parseTableNumber, canBusinessTakeTableOrders, buildTableOrder, isValidTableOrder, listTableOrderActions, applyTableOrderAction, buildTableCall,
  isLateTableOrder, buildWaiterQueue, resolveTableCall, describeTableOrderForCustomer, summarizeTableOrdersForOwner, validateStoredTableState,
  buildTableLinkUrl, formatTableWait, makeTableCode, TABLE_ORDER_LATE_AFTER_MINUTES, TABLE_ORDER_KEEP_MS
} = require("../src/table_order_logic.js");

const REFRI = { productSlug: "refri", productName: "Refrigerante lata", priceCents: 600 };
const XBUR = { productSlug: "xbur", productName: "X-burguer", priceCents: 2200 };
const SUCO = { productSlug: "suco", productName: "Suco", priceCents: 900, soldOut: true };
const TREVO = { businessSlug: "trevo", businessName: "Trevo", menuSections: [{ sectionName: "Tudo", products: [REFRI, XBUR, SUCO] }] };
const FARMACIA = { businessSlug: "farma", businessName: "Farma", categorySlug: "farmacias", menuSections: [{ products: [REFRI] }] };
const NOW = new Date(2026, 11, 18, 20, 0).getTime();
const MIN = 60000;

function order(table, lines, atMs, code) {
  return buildTableOrder(TREVO, table, lines || [{ productSlug: "refri", quantity: 1 }], "", atMs == null ? NOW : atMs, code || "AAAA").tableOrder;
}

test("table number: only whole numbers from 1 to 99", () => {
  assert.equal(parseTableNumber("7"), 7);
  assert.equal(parseTableNumber(" 07 "), 7);
  [0, "100", "a", "1.5", "", null, undefined, "-3", "7; drop"].forEach((bad) => assert.equal(parseTableNumber(bad), null, String(bad)));
});

test("a pharmacy cannot take table orders (directory only); a menu store can", () => {
  assert.equal(canBusinessTakeTableOrders(TREVO), true);
  assert.equal(canBusinessTakeTableOrders(FARMACIA), false);
  assert.equal(canBusinessTakeTableOrders({ businessSlug: "x" }), false);
  assert.equal(buildTableOrder(FARMACIA, 3, [{ productSlug: "refri", quantity: 1 }], "", NOW, "AAAA").code, "ERROR_STORE_HAS_NO_TABLE_ORDERS");
});

test("order is priced from the menu, never from the screen", () => {
  const result = buildTableOrder(TREVO, 7, [{ productSlug: "refri", quantity: 2, unitPriceCents: 1 }, { productSlug: "xbur", quantity: 1 }], "sem gelo", NOW, "K7Q2");
  assert.equal(result.code, "SUCCESS_TABLE_ORDER_BUILT");
  assert.equal(result.tableOrder.totalCents, 2 * 600 + 2200);
  assert.equal(result.tableOrder.status, "received");
  assert.equal(result.tableOrder.tableNumber, 7);
  assert.equal(isValidTableOrder(result.tableOrder), true);
});

test("bad orders are refused: empty, unknown product, sold out, bad table or code", () => {
  assert.equal(buildTableOrder(TREVO, 7, [], "", NOW, "AAAA").code, "ERROR_EMPTY_ORDER");
  assert.equal(buildTableOrder(TREVO, 7, [{ productSlug: "nope", quantity: 1 }], "", NOW, "AAAA").code, "ERROR_EMPTY_ORDER");
  assert.equal(buildTableOrder(TREVO, 7, [{ productSlug: "refri", quantity: 0 }], "", NOW, "AAAA").code, "ERROR_EMPTY_ORDER");
  assert.equal(buildTableOrder(TREVO, 7, [{ productSlug: "refri", quantity: 1 }, { productSlug: "suco", quantity: 1 }], "", NOW, "AAAA").code, "ERROR_ITEM_SOLD_OUT");
  assert.equal(buildTableOrder(TREVO, 0, [{ productSlug: "refri", quantity: 1 }], "", NOW, "AAAA").code, "ERROR_INVALID_TABLE");
  assert.equal(buildTableOrder(TREVO, 7, [{ productSlug: "refri", quantity: 1 }], "", NOW, "x").code, "ERROR_INVALID_ORDER_CODE");
});

test("customer note is cleaned (no line breaks, capped)", () => {
  const note = order(3).noteText;
  assert.equal(note, "");
  const result = buildTableOrder(TREVO, 3, [{ productSlug: "refri", quantity: 1 }], "sem\n\n gelo " + "x".repeat(300), NOW, "AAAA");
  assert.ok(!/\n/.test(result.tableOrder.noteText));
  assert.ok(result.tableOrder.noteText.length <= 120);
});

test("waiter flow: received -> on the way -> delivered, and delivered straight from received", () => {
  const received = order(7);
  assert.deepEqual(listTableOrderActions(received).map((a) => a.actionName), ["pickup", "deliver"]);
  const moving = applyTableOrderAction(received, "pickup", NOW + MIN, "Ana");
  assert.equal(moving.code, "SUCCESS_ACTION_APPLIED");
  assert.equal(moving.tableOrder.status, "on_the_way");
  assert.equal(moving.tableOrder.waiterName, "Ana");
  assert.deepEqual(listTableOrderActions(moving.tableOrder).map((a) => a.actionName), ["deliver"]);
  const delivered = applyTableOrderAction(moving.tableOrder, "deliver", NOW + 2 * MIN, "Ana");
  assert.equal(delivered.tableOrder.status, "delivered");
  assert.equal(delivered.tableOrder.statusHistory.length, 3);
  assert.deepEqual(listTableOrderActions(delivered.tableOrder), []);
  assert.equal(applyTableOrderAction(received, "deliver", NOW, "Bia").tableOrder.status, "delivered");
});

test("bug double tap: a delivered order cannot go back or be delivered twice", () => {
  const delivered = applyTableOrderAction(order(7), "deliver", NOW, "Ana").tableOrder;
  assert.equal(applyTableOrderAction(delivered, "deliver", NOW + 1, "Bia").code, "ERROR_ACTION_NOT_ALLOWED");
  assert.equal(applyTableOrderAction(delivered, "pickup", NOW + 1, "Bia").code, "ERROR_ACTION_NOT_ALLOWED");
  assert.equal(applyTableOrderAction(order(7), "explode", NOW, "Bia").code, "ERROR_ACTION_NOT_ALLOWED");
});

test("late after the limit, never when delivered", () => {
  const waiting = order(7, null, NOW - (TABLE_ORDER_LATE_AFTER_MINUTES - 1) * MIN);
  assert.equal(isLateTableOrder(waiting, NOW), false);
  assert.equal(isLateTableOrder(order(7, null, NOW - TABLE_ORDER_LATE_AFTER_MINUTES * MIN), NOW), true);
  assert.equal(isLateTableOrder(applyTableOrderAction(order(7, null, NOW - 30 * MIN), "deliver", NOW, "Ana").tableOrder, NOW), false);
});

test("calls: one open per table and kind; resolve closes it", () => {
  const first = buildTableCall(TREVO, 5, "bill", [], NOW, "CCCC");
  assert.equal(first.code, "SUCCESS_TABLE_CALL_BUILT");
  assert.equal(buildTableCall(TREVO, 5, "bill", [first.tableCall], NOW, "DDDD").code, "ERROR_CALL_ALREADY_OPEN");
  assert.equal(buildTableCall(TREVO, 5, "waiter", [first.tableCall], NOW, "DDDD").code, "SUCCESS_TABLE_CALL_BUILT");
  assert.equal(buildTableCall(TREVO, 5, "dance", [], NOW, "DDDD").code, "ERROR_INVALID_CALL_KIND");
  const resolved = resolveTableCall([first.tableCall], "CCCC", NOW + MIN);
  assert.equal(resolved[0].resolvedAtMs, NOW + MIN);
  assert.equal(buildTableCall(TREVO, 5, "bill", resolved, NOW + 2 * MIN, "EEEE").code, "SUCCESS_TABLE_CALL_BUILT");
});

test("waiter queue: oldest first, own store only, table states by urgency", () => {
  const late = order(7, null, NOW - 9 * MIN, "AAAA");
  const fresh = order(5, null, NOW - 1 * MIN, "BBBB");
  const moving = applyTableOrderAction(order(9, null, NOW - 2 * MIN, "CCCC"), "pickup", NOW, "Ana").tableOrder;
  const served = applyTableOrderAction(order(2, null, NOW - 3 * MIN, "DDDD"), "deliver", NOW, "Ana").tableOrder;
  const otherStore = Object.assign({}, order(4, null, NOW - 20 * MIN, "EEEE"), { businessSlug: "outra" });
  const call = buildTableCall(TREVO, 5, "waiter", [], NOW, "FFFF").tableCall;
  const queue = buildWaiterQueue([fresh, late, moving, served, otherStore], [call], "trevo", NOW);
  assert.deepEqual(queue.openOrders.map((o) => o.tableNumber), [7, 9, 5]);
  assert.equal(queue.lateCount, 1);
  assert.equal(queue.pendingCount, 4);
  assert.equal(queue.deliveredOrders.length, 1);
  assert.deepEqual(queue.tableStates, { 7: "late", 5: "calling", 9: "on_the_way", 2: "served" });
});

test("customer sees only what the waiter marked, no time promise", () => {
  const received = order(7);
  assert.equal(describeTableOrderForCustomer(received).statusText, "Recebido");
  assert.equal(describeTableOrderForCustomer(applyTableOrderAction(received, "pickup", NOW, "Ana").tableOrder).statusText, "A caminho");
  assert.equal(describeTableOrderForCustomer(applyTableOrderAction(received, "deliver", NOW, "Ana").tableOrder).statusText, "Entregue");
  ["received", "on_the_way", "delivered"].forEach((status) => assert.doesNotMatch(describeTableOrderForCustomer(Object.assign({}, received, { status })).detailText, /\d+\s*min/));
});

test("owner counts only delivered orders (like orders placed by the app)", () => {
  const delivered = applyTableOrderAction(order(7, [{ productSlug: "refri", quantity: 2 }], NOW - 5 * MIN, "AAAA"), "deliver", NOW, "Ana").tableOrder;
  const delivered2 = applyTableOrderAction(order(7, [{ productSlug: "xbur", quantity: 1 }], NOW - 3 * MIN, "BBBB"), "deliver", NOW, "Bia").tableOrder;
  const open = order(5, null, NOW - 10 * MIN, "CCCC");
  const summary = summarizeTableOrdersForOwner([delivered, delivered2, open], "trevo", NOW);
  assert.equal(summary.deliveredCount, 2);
  assert.equal(summary.totalCents, 1200 + 2200);
  assert.equal(summary.openCount, 1);
  assert.equal(summary.lateOpenCount, 1);
  assert.equal(summary.averageWaitMs, 4 * MIN);
  assert.deepEqual(summary.tables, [{ tableNumber: 7, orderCount: 2, totalCents: 3400 }]);
  assert.equal(summary.waiters.length, 2);
  assert.equal(summarizeTableOrdersForOwner([], "trevo", NOW).averageWaitMs, 0);
});

test("stored state: invalid and old entries are dropped, the rest kept", () => {
  const good = order(7);
  const old = Object.assign({}, good, { orderCode: "OLDX", placedAtMs: NOW - TABLE_ORDER_KEEP_MS - 1, updatedAtMs: NOW - TABLE_ORDER_KEEP_MS - 1, statusHistory: [{ status: "received", atMs: 1 }] });
  const broken = { orderCode: "BAD", status: "received" };
  const call = buildTableCall(TREVO, 5, "bill", [], NOW, "CCCC").tableCall;
  const cleaned = validateStoredTableState({ orders: [good, old, broken], calls: [call, { nope: true }] }, NOW);
  assert.equal(cleaned.code, "SUCCESS_TABLE_STATE_CLEANED");
  assert.equal(cleaned.tableState.orders.length, 1);
  assert.equal(cleaned.tableState.calls.length, 1);
  assert.equal(validateStoredTableState({ orders: [good], calls: [] }, NOW).code, "SUCCESS_TABLE_STATE_VALID");
  assert.deepEqual(validateStoredTableState(null, NOW).tableState, { orders: [], calls: [] });
});

test("table QR link: https only, slug and table checked", () => {
  assert.equal(buildTableLinkUrl("https://x.github.io/app/", "trevo", 7).linkUrl, "https://x.github.io/app/#/mesa/trevo/7");
  assert.equal(buildTableLinkUrl("https://x.github.io/app/#/loja/a", "trevo", "07").linkUrl, "https://x.github.io/app/#/mesa/trevo/7");
  assert.equal(buildTableLinkUrl("http://x", "trevo", 7).code, "ERROR_INVALID_BASE_URL");
  assert.equal(buildTableLinkUrl("https://x/", "../x", 7).code, "ERROR_INVALID_SLUG");
  assert.equal(buildTableLinkUrl("https://x/", "trevo", 0).code, "ERROR_INVALID_TABLE");
});

test("wait clock and codes", () => {
  assert.equal(formatTableWait(9 * MIN + 5000), "09:05");
  assert.equal(formatTableWait(-5), "00:00");
  assert.match(makeTableCode([0, 0.5, 0.99, 1]), /^[A-Z0-9]{4}$/);
});

/* Wiring: routes, scripts and the owner card reach the new screens. */
const projectRoot = path.join(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), "utf8");

test("router, owner dashboard and index.html reach the table screens", () => {
  const router = read("src/app_router.js");
  assert.match(router, /routeName === "mesa"[^\n]*renderTableMenuScreen/);
  assert.match(router, /routeName === "garcom"[^\n]*renderWaiterScreen/);
  const dashboard = read("src/screen_owner_dashboard.js");
  assert.match(dashboard, /buildOwnerTablesHtml\(business\)/);
  assert.match(dashboard, /wireOwnerTables\(business\)/);
  const indexHtml = read("index.html");
  ["table_order_logic", "table_order_state", "screen_owner_tables", "screen_table_menu", "screen_waiter"].forEach((name) => assert.ok(indexHtml.includes("src/" + name + ".js"), name));
  assert.ok(indexHtml.includes("styles/styles_table_orders.css"));
});

test("table screens clean up their listeners when the route changes", () => {
  assert.match(read("src/table_order_state.js"), /registerRouteCleanup/);
  assert.match(read("src/screen_waiter.js"), /registerRouteCleanup\(function \(\) \{ window\.clearInterval/);
});
