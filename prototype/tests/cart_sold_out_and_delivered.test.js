"use strict";
/* Dois problemas da jornada cliente → dono:
   1) produto que esgota depois de entrar na sacola bloqueia a comanda daquela loja (revisão e envio), sem esvaziar a sacola
      e deixando as outras lojas seguirem;
   2) pedido marcado como entregue pelo dono atualiza o total do painel na hora, e só uma vez. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createEmptyCartState, addItemToCartState } = require("../src/cart_logic.js");
const { checkCartItemsAvailable } = require("../src/checkout_form_logic.js");
const { buildOrderSendBatch } = require("../src/order_send_batch_logic.js");
const { buildAppOrderFromStep, applyAppOrderAction } = require("../src/app_order_inbox_logic.js");

const XSALADA = { productSlug: "x-salada", productName: "X-salada", priceCents: 1800 };
const CASQUINHA = { productSlug: "casquinha", productName: "Casquinha mista", priceCents: 700 };
const TREVO = { businessSlug: "trevo", businessName: "Lanchonete do Trevo", deliveryAvailable: true, pickupAvailable: true, deliveryFeeCents: 500,
  paymentMethods: ["Pix"], menuSections: [{ products: [XSALADA] }] };
const GELADINHO = { businessSlug: "geladinho", businessName: "Sorveteria Geladinho", deliveryAvailable: true, pickupAvailable: true, deliveryFeeCents: null,
  paymentMethods: ["Pix"], menuSections: [{ products: [CASQUINHA] }] };
const findProduct = (business, slug) => business.menuSections[0].products.find((product) => product.productSlug === slug) || null;

function bag() {
  let cartState = addItemToCartState(createEmptyCartState(), "trevo", XSALADA, 1, [], "").cartState;
  return addItemToCartState(cartState, "geladinho", CASQUINHA, 1, [], "").cartState;
}
const soldOutTrevo = () => ({ ...TREVO, menuSections: [{ products: [{ ...XSALADA, soldOut: true }] }] });

test("bug item sold out after entering the bag still went out: the store's items are checked against the current menu", () => {
  const items = bag().items;
  assert.equal(checkCartItemsAvailable(TREVO, items, findProduct).code, "SUCCESS_ITEMS_AVAILABLE");
  const result = checkCartItemsAvailable(soldOutTrevo(), items, findProduct);
  assert.equal(result.code, "ERROR_PRODUCT_SOLD_OUT");
  assert.equal(result.productSlug, "x-salada");
  assert.match(result.reason, /X-salada.*esgotado/);
  /* The other store's items are not affected, and a product that left the menu counts the same way. */
  assert.equal(checkCartItemsAvailable(GELADINHO, items, findProduct).code, "SUCCESS_ITEMS_AVAILABLE");
  assert.equal(checkCartItemsAvailable({ ...TREVO, menuSections: [{ products: [] }] }, items, findProduct).code, "ERROR_PRODUCT_SOLD_OUT");
  assert.equal(checkCartItemsAvailable(TREVO, null, findProduct).code, "SUCCESS_ITEMS_AVAILABLE");
});

test("bug item sold out blocked nothing: the blocked store is held with the reason, the bag stays whole, the other store goes out", () => {
  const cartState = bag();
  const before = JSON.stringify(cartState);
  const trevoCheck = checkCartItemsAvailable(soldOutTrevo(), cartState.items, findProduct);
  const sendBatch = buildOrderSendBatch({
    cartState, businesses: [soldOutTrevo(), GELADINHO], cityName: "Teste",
    acceptsNowBySlug: { trevo: { accepts: false, nextOpeningLabel: null, reason: trevoCheck.reason }, geladinho: { accepts: true } },
    customer: { customerName: "Maria", deliveryAddressLine: "Rua XV, 210" },
    storeChoices: { geladinho: { deliveryMode: "pickup", paymentMethodName: "Pix" } }
  }).batch;
  assert.deepEqual(sendBatch.steps.map((step) => step.businessSlug), ["geladinho"]);
  assert.equal(sendBatch.heldStores.length, 1);
  assert.equal(sendBatch.heldStores[0].businessSlug, "trevo");
  assert.match(sendBatch.heldStores[0].reason, /X-salada.*esgotado/);
  assert.equal(JSON.stringify(cartState), before, "a sacola não é alterada");
});

test("the bag screen and the send step ask the availability check before reviewing and before sending", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");
  const checkout = read("screen_cart_checkout.js");
  assert.match(checkout, /function readOrderAcceptance\(business\) \{\s*return checkOrderAvailability\(business, CURRENT_CART_STATE\.items\)/);
  assert.match(checkout, /checkCartItemsAvailable\(business, items, findMenuProductBySlug, new Date\(\)\)/);
  assert.match(checkout, /if \(orderAcceptance\.reason\) \{ return orderAcceptance\.reason; \}/);
  assert.match(checkout, /reason: orderAcceptance\.reason/);
  const send = read("screen_order_send.js");
  assert.match(send, /function requireAvailableStep\(step\)/);
  assert.match(send, /if \(!requireAvailableStep\(findSendStep\(businessSlug\)\)\) \{ return; \}/);
  assert.match(read("screen_order_message.js"), /if \(!requireAvailableStep\(sendStep\)\) \{ return; \}/);
});

test("bug delivered order did not move the dashboard total: marking delivered counts once and redraws the dashboard", () => {
  const step = buildOrderSendBatch({
    cartState: bag(), businesses: [TREVO, GELADINHO], cityName: "Teste",
    acceptsNowBySlug: { trevo: { accepts: true }, geladinho: { accepts: true } },
    customer: { customerName: "Maria", deliveryAddressLine: "Rua XV, 210" },
    storeChoices: { trevo: { deliveryMode: "pickup", paymentMethodName: "Pix" }, geladinho: { deliveryMode: "pickup", paymentMethodName: "Pix" } }
  }).batch.steps[0];
  let order = buildAppOrderFromStep(step, { customerName: "Maria" }, 1000, "K7Q2").appOrder;
  for (const action of ["receive", "prepare", "dispatch", "finish"]) { order = applyAppOrderAction(order, action, 2000).appOrder; }
  assert.equal(order.status, "completed");
  /* A second tap on the same order cannot apply again, so the screen never records it twice. */
  assert.notEqual(applyAppOrderAction(order, "finish", 3000).code, "SUCCESS_ACTION_APPLIED");
  const inbox = fs.readFileSync(path.join(__dirname, "..", "src", "screen_owner_inbox.js"), "utf8");
  assert.match(inbox, /if \(actionResult\.appOrder\.status === "completed"\) \{\s*recordCompletedAppOrderActivity\(business, actionResult\.appOrder\);\s*renderOwnerDashboardScreen\(document\.getElementById\("screen-root"\), business\.businessSlug, true\)/);
});
