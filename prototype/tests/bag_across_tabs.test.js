"use strict";
/* Outra aba pode ter enviado ou acrescentado: a sacola em memória de uma aba não pode voltar por cima. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const cartLogic = require("../src/cart_logic.js");

function storage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
function openBag(shared) {
  const context = { console, ...cartLogic, getAllDemoBusinesses: () => [{ businessSlug: "loja-a" }, { businessSlug: "loja-b" }], window: { localStorage: shared, sessionStorage: storage() } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src/cart_state.js"), "utf8"), context, { filename: "cart_state.js" });
  context.loadCartStateFromStorage();
  return context;
}
const product = (slug) => ({ productSlug: slug, productName: slug, priceCents: 1000, isAvailable: true, addonGroups: [] });
const names = (shared) => JSON.parse(shared.getItem("vitrine_demo_cart_v1")).items.map((i) => i.productSlug + ":" + i.quantity);

test("bug sacola velha ressuscitava o item de outra loja que outra aba já tinha enviado", () => {
  const shared = storage(), first = openBag(shared);
  first.addProductToCurrentCart("loja-a", product("a"), 1, [], "");
  first.addProductToCurrentCart("loja-b", product("b"), 1, [], "");
  const second = openBag(shared);
  second.debitCartLines("loja-b", cartLogic.listSentLines(second.CURRENT_CART_STATE.items.slice(1)), "envio-1");
  first.changeCurrentCartItemQuantity(first.CURRENT_CART_STATE.items[0].lineId, 2);
  assert.deepStrictEqual(names(shared), ["a:3"]);
});

test("a posição mudou em outra aba: a quantidade vai para o mesmo produto, não para o vizinho", () => {
  const shared = storage(), first = openBag(shared);
  first.addProductToCurrentCart("loja-a", product("a"), 1, [], "");
  first.addProductToCurrentCart("loja-b", product("b"), 1, [], "");
  const second = openBag(shared);
  const [idA, idB] = Array.from(first.CURRENT_CART_STATE.items, (i) => i.lineId);
  second.changeCurrentCartItemQuantity(idA, -1);
  first.changeCurrentCartItemQuantity(idB, 1);
  assert.deepStrictEqual(names(shared), ["b:2"]);
});

test("a baixa tira só as linhas enviadas, uma vez por envio; item igual acrescentado depois fica", () => {
  const sent = { businessSlug: "loja-a", productSlug: "a", quantity: 1, lineId: "l1" };
  const bag = { items: [{ ...sent, quantity: 3 }, { ...sent, lineId: "l2" }, { ...sent, businessSlug: "loja-b", lineId: "l3" }] };
  const once = cartLogic.consumeSentLines(bag, "loja-a", cartLogic.listSentLines([sent]), "envio-1").cartState;
  const twice = cartLogic.consumeSentLines(once, "loja-a", cartLogic.listSentLines([sent]), "envio-1").cartState;
  assert.deepStrictEqual(twice.items.map((i) => [i.lineId, i.quantity]), [["l1", 2], ["l2", 1], ["l3", 1]]);
});

const lines = (shared) => JSON.parse(shared.getItem("vitrine_demo_cart_v1")).items.map((i) => i.quantity);
const ids = (shared) => JSON.parse(shared.getItem("vitrine_demo_cart_v1")).items.map((i) => i.lineId);

test("bug duas linhas iguais: o + e o − mudam a linha tocada, não a primeira", () => {
  const shared = storage(), bag = openBag(shared);
  bag.addProductToCurrentCart("loja-a", product("a"), 1, [], "");
  bag.addProductToCurrentCart("loja-a", product("a"), 1, [], "");
  const [first, second] = ids(shared);
  bag.changeCurrentCartItemQuantity(second, 1);
  assert.deepStrictEqual(lines(shared), [1, 2]);
  bag.changeCurrentCartItemQuantity(second, -1);
  bag.changeCurrentCartItemQuantity(second, -1);
  assert.deepStrictEqual([lines(shared), ids(shared)], [[1], [first]]);
});

test("bug botão velho: a linha saiu em outra aba e entrou uma igual, o toque não mexe na nova", () => {
  const shared = storage(), stale = openBag(shared);
  stale.addProductToCurrentCart("loja-a", product("a"), 1, [], "");
  const [old] = ids(shared), other = openBag(shared);
  other.changeCurrentCartItemQuantity(old, -1);
  other.addProductToCurrentCart("loja-a", product("a"), 1, [], "");
  for (const step of [1, -1]) { assert.strictEqual(stale.changeCurrentCartItemQuantity(old, step).code, "ERROR_ITEM_NOT_FOUND"); }
  assert.strictEqual(stale.changeCurrentCartItemQuantity(undefined, 1).code, "ERROR_ITEM_NOT_FOUND");
  assert.deepStrictEqual(lines(shared), [1]);
});
