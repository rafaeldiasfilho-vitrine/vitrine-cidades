"use strict";
/* Ordem das consultas ao servidor: resposta antiga não pode regredir o que já foi aplicado nem o que esta aba gravou,
   e a tela que voltou precisa redesenhar quando a consulta de uma vigia anterior atualiza o cache. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const flush = () => new Promise((resolve) => setImmediate(resolve));
const order = (status, id = "fixture-order") => ({ serverId: id, orderCode: id, status });
const row = (status, id = "fixture-order") => ({ id, codigo: id, estado: status, lojas: { slug: "loja-ficticia", nome: "Loja fictícia" } });

/* Cada consulta fica presa até o teste responder. side: "customer" ou "store". */
function fixture() {
  const context = vm.createContext({ window: { localStorage: {}, sessionStorage: {}, setTimeout: () => 1, clearTimeout: () => {} },
    registerRouteCleanup: () => {} });
  for (const file of ["server_orders_logic.js", "server_orders_state.js", "server_send_state.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../src", file), "utf8"), context, { filename: file });
  }
  const queries = { customer: [], store: [] };
  context.readServerStorage = () => ({ accessToken: "store" }); /* a ação confere o token da entrada guardada */
  context.writeServerStorage = () => {};
  context.readServerToken = async (storage) => (storage === context.window.localStorage ? "customer" : "store");
  context.fetchServerOrders = (token) => new Promise((resolve, reject) => queries[token].push({ resolve, reject }));
  const answers = [];
  context.requestServer = (url) => (url.includes("membros") ? Promise.resolve([{ lojas: { slug: "loja-ficticia" } }])
    : new Promise((resolve) => answers.push(resolve)));
  const read = (name) => vm.runInContext(name, context);
  async function refresh() {
    const done = context.refreshServerOrders();
    await flush();
    return { done, customer: queries.customer.shift(), store: queries.store.shift() };
  }
  async function answer(query, customerRows, storeRows) {
    query.customer.resolve(customerRows);
    query.store.resolve(storeRows);
    return query.done;
  }
  return { context, queries, answers, read, refresh, answer };
}

test("duas respostas invertidas: a antiga não regride comprador nem painel", async () => {
  const { read, refresh, answer } = fixture();
  const older = await refresh(), newer = await refresh();
  await answer(newer, [order("received")], [order("received")]);
  assert.equal(await answer(older, [order("sent")], [order("sent")]), false);
  assert.equal(read("SERVER_CUSTOMER_ORDERS")[0].status, "received");
  assert.equal(read("SERVER_STORE_ORDERS")[0].status, "received");
});

test("falha antiga que chega depois não troca o ok por offline", async () => {
  const { context, refresh, answer } = fixture();
  const older = await refresh(), newer = await refresh();
  await answer(newer, [order("sent")], [order("sent")]);
  older.customer.reject(Error("fixture"));
  older.store.reject(Error("fixture"));
  await older.done;
  assert.equal(context.getCustomerOrdersState(), "ok");
  assert.equal(context.getStoreInboxState("loja-ficticia"), "ok");
});

test("respostas em ordem continuam sendo aplicadas", async () => {
  const { read, refresh, answer } = fixture();
  const first = await refresh(), second = await refresh();
  await answer(first, [order("sent")], []);
  assert.equal(await answer(second, [order("received")], []), true);
  assert.equal(read("SERVER_CUSTOMER_ORDERS")[0].status, "received");
});

test("lojista sai e volta antes da resposta antiga: o painel redesenha", async () => {
  const { context, queries, refresh, answer } = fixture();
  await answer(await refresh(), [], []); /* comprador já conferido: só o painel muda */
  let redraws = 0;
  context.watchServerOrders(() => {});
  await flush();
  context.watchServerOrders(() => { redraws += 1; });
  await flush();
  for (let i = 0; i < 2; i += 1) {
    queries.customer.shift().resolve([]);
    queries.store.shift().resolve([order("sent")]);
    await flush();
  }
  assert.equal(context.getStoreInboxState("loja-ficticia"), "ok");
  assert.equal(redraws, 1);
});

test("consulta começada antes de rememberServerOrder não apaga o pedido recém-gravado", async () => {
  const { context, read, refresh, answer } = fixture();
  const older = await refresh();
  context.rememberServerOrder(row("sent"));
  await answer(older, [], []);
  assert.equal(read("SERVER_CUSTOMER_ORDERS").length, 1);
  await answer(await refresh(), [order("received")], []);
  assert.equal(read("SERVER_CUSTOMER_ORDERS")[0].status, "received");
});

test("rememberServerOrder com Meus pedidos aberto redesenha na consulta seguinte", async () => {
  const { context, queries } = fixture();
  let redraws = 0;
  context.watchServerOrders(() => { redraws += 1; });
  await flush();
  context.rememberServerOrder(row("sent"));
  queries.customer.shift().resolve([]);
  queries.store.shift().resolve([]);
  await flush();
  assert.equal(redraws, 1);
});

test("ação do lojista não é desfeita por consulta começada antes da resposta, nem redesenha de novo", async () => {
  const { context, queries, answers, read, refresh, answer } = fixture();
  await answer(await refresh(), [], [order("sent")]);
  let redraws = 0;
  context.watchServerOrders(() => { redraws += 1; });
  await flush();
  queries.customer.shift().resolve([]);
  queries.store.shift().resolve([order("sent")]);
  await flush();
  const action = context.changeServerOrderStatus("fixture-order", "receive");
  await flush();
  const during = await refresh();
  answers.shift()({ pedido: row("received") });
  await action;
  await answer(during, [], [order("sent")]);
  assert.equal(read("SERVER_STORE_ORDERS")[0].status, "received");
  assert.equal(redraws, 0);
});

test("sair da conta: resposta antiga não devolve pedidos", async () => {
  const { context, read, refresh, answer } = fixture();
  const older = await refresh();
  context.signOutStore();
  await answer(older, [], [order("sent")]);
  assert.equal(read("SERVER_STORE_ORDERS").length, 0);
});

test("troca de conta: nada da conta anterior sobra, nem pela ação pendente", async () => {
  const { context, queries, answers, read, refresh, answer } = fixture();
  await answer(await refresh(), [], [order("sent", "conta-a")]);
  const older = await refresh();
  const action = context.changeServerOrderStatus("conta-a", "receive");
  await flush();
  context.openStoreAccess = () => "acesso";
  context.saveStoreSession = () => {};
  const signInReply = context.signInStore("b@exemplo.invalid", "x");
  answers.pop()({});
  await flush();
  assert.equal(read("SERVER_STORE_ORDERS").length, 0, "entrar já limpa a lista anterior");
  queries.customer.shift().resolve([]);
  queries.store.shift().resolve([order("sent", "conta-b")]);
  await signInReply;
  await answer(older, [], [order("sent", "conta-a")]);
  answers.shift()({ pedido: row("received", "conta-a") });
  await action;
  assert.deepEqual(Array.from(read("SERVER_STORE_ORDERS"), (item) => item.serverId), ["conta-b"]);
});
