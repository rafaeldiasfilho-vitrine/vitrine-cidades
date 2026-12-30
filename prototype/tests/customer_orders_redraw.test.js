"use strict";
/* Sair da tela e voltar antes da primeira resposta: a consulta antiga atualiza o cache sem redesenhar, e a nova não vê
   mudança. A tela não pode ficar presa em "Conferindo…". */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture() {
  const context = vm.createContext({ window: { localStorage: {}, sessionStorage: {}, setTimeout: () => 1, clearTimeout: () => {} },
    registerRouteCleanup: () => {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/server_orders_state.js"), "utf8"), context);
  const pending = [];
  context.readServerToken = async (storage) => (storage === context.window.localStorage ? "fixture-token" : null);
  context.fetchServerOrders = () => new Promise((resolve) => pending.push(resolve));
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  return { context, pending, flush };
}

for (const [name, rows] of [["lista vazia", []], ["com pedido", [{ serverId: "fixture-order" }]]]) {
  test("volta à tela antes da primeira resposta redesenha (" + name + ")", async () => {
    const { context, pending, flush } = fixture();
    let redraws = 0;
    context.watchServerOrders(() => {});
    await flush();
    context.watchServerOrders(() => { redraws += 1; });
    await flush();
    pending.shift()(rows);
    await flush();
    pending.shift()(rows);
    await flush();
    assert.equal(context.getCustomerOrdersState(), "ok");
    assert.equal(redraws, 1);
  });
}

test("sem mudança desde o desenho, não redesenha", async () => {
  const { context, pending, flush } = fixture();
  context.watchServerOrders(() => {});
  await flush();
  pending.shift()([]);
  await flush();
  let redraws = 0;
  context.watchServerOrders(() => { redraws += 1; });
  await flush();
  pending.shift()([]);
  await flush();
  assert.equal(redraws, 0);
});
