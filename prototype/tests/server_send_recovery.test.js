"use strict";
/* Envio ao servidor com um Supabase de mentira em memória: abas, resposta perdida, fila grande e saída da conta. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const nodeCrypto = require("crypto");

function storage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), dump: () => [...data.values()].join("|") };
}

function fakeServer() {
  const server = { orders: [], keys: new Map(), owners: new Map(), refusals: new Map(), refuseNext: 0, dropReply: 0, delayMs: 0, down: false, stores: ["doces-da-dona-cida-demo"], afterPage: null, users: 0 };
  const row = (order) => ({ id: order.id, codigo: order.code, loja: order.body.loja, loja_nome: "Loja", lojas: { slug: order.body.loja, nome: "Loja" }, cliente_nome: order.body.nome,
    modo: order.body.modo, endereco: order.body.endereco, estado: order.estado || "sent", criado_em: order.at, atualizado_em: order.at, itens: [], historico: [], meio_pagamento: "Pix" });
  server.seed = (count, estado) => { for (let i = 0; i < count; i += 1) { server.orders.push({ id: "s" + server.orders.length, code: "S" + server.orders.length, estado, at: new Date(Date.UTC(2026, 11, 23, 12, 0, server.orders.length)).toISOString(), body: { loja: "doces-da-dona-cida-demo", nome: "X", modo: "pickup", endereco: "" } }); } };
  server.fetch = async (url, options) => {
    const u = new URL(url);
    const body = options.body ? JSON.parse(options.body) : null;
    const ok = (data) => ({ ok: true, status: 200, json: async () => data });
    if (u.pathname.startsWith("/auth/")) { await new Promise((resolve) => setTimeout(resolve, server.delayMs)); server.users += 1; return ok({ access_token: "t" + server.users, refresh_token: "r", expires_in: 3600 }); }
    const who = String((options.headers || {}).Authorization || "").replace("Bearer ", "");
    if (server.down) { throw new Error("offline"); }
    if (u.pathname === "/rest/v1/membros") { return ok(server.stores.map((slug) => ({ lojas: { slug } }))); }
    if (server.delayMs) { await new Promise((resolve) => setTimeout(resolve, server.delayMs)); }
    if (u.pathname === "/rest/v1/rpc/enviar_pedido") {
      const { chave, ...order } = body.p;
      let id = server.keys.get(chave);
      if (id && server.owners.get(chave) !== who) { return ok({ erro: "CHAVE_EM_USO" }); }
      if (server.refusals.has(chave)) { return ok(server.refusals.get(chave)); }
      if (!id && server.refuseNext > 0) { server.refuseNext -= 1; const refusal = { erro: "REVISAR", problemas: [{ codigo: "LOJA_FECHADA" }] }; server.refusals.set(chave, refusal); server.keys.set(chave, "refused"); server.owners.set(chave, who); return ok(refusal); }
      server.owners.set(chave, who);
      if (id === "abandoned") { return ok({ erro: "TENTATIVA_ABANDONADA" }); }
      if (!id) { id = "o" + server.orders.length; server.orders.push({ id, code: "C" + server.orders.length, body: order, at: new Date().toISOString() }); server.keys.set(chave, id); }
      if (server.dropReply > 0) { server.dropReply -= 1; throw new Error("network"); }
      return ok({ pedido: row(server.orders.find((o) => o.id === id)) });
    }
    if (u.pathname === "/rest/v1/rpc/abandonar_tentativa") {
      const id = server.keys.get(body.p_chave);
      if (id && server.owners.get(body.p_chave) !== who) { return ok({ erro: "CHAVE_EM_USO" }); }
      server.owners.set(body.p_chave, who);
      if (id && id !== "abandoned") { return ok({ pedido: row(server.orders.find((o) => o.id === id)) }); }
      server.keys.set(body.p_chave, "abandoned");
      return ok({ abandonada: true });
    }
    if (u.pathname === "/rest/v1/pedidos") {
      const filter = u.searchParams.get("estado") || "";
      const closed = (o) => ["completed", "cancelled"].includes(o.estado);
      let rows = server.orders.filter((o) => (filter.startsWith("not.in") ? !closed(o) : filter.startsWith("in.") ? closed(o) : true));
      rows = rows.slice().sort((a, b) => (a.at !== b.at ? (a.at < b.at ? 1 : -1) : (a.id < b.id ? 1 : -1)));
      const cursor = /criado_em\.lt\."([^"]+)",and\(criado_em\.eq\."[^"]+",id\.lt\."([^"]+)"/.exec(u.searchParams.get("or") || "");
      if (cursor) { rows = rows.filter((o) => o.at < cursor[1] || (o.at === cursor[1] && o.id < cursor[2])); }
      const offset = Number(u.searchParams.get("offset") || 0);
      const page = rows.slice(offset, offset + Number(u.searchParams.get("limit") || 1000)).map(row);
      if (server.afterPage && filter.startsWith("not.in")) { const change = server.afterPage; server.afterPage = null; change(); }
      return ok(page);
    }
    return { ok: false, status: 404, json: async () => null };
  };
  return server;
}

/* Uma "aba": contexto próprio, o mesmo armazenamento local, o mesmo servidor e a mesma fila de travas. */
function openTab(server, localStorageShared, locks) {
  const context = { window: null, console, URL, AbortController, TextEncoder, navigator: { locks }, registerRouteCleanup: () => {} };
  context.window = { location: { search: "?servidor=1", hash: "" }, localStorage: localStorageShared, sessionStorage: storage(), fetch: server.fetch,
    crypto: nodeCrypto.webcrypto, setTimeout, clearTimeout };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src/cart_state.js"), "utf8").match(/function withCartLock[\s\S]*?\n}/)[0], context); /* a trava verdadeira da sacola */
  ["data/server_config.js", "src/server_orders_logic.js", "src/server_orders_state.js", "src/send_gate_state.js", "src/server_send_state.js"].forEach((file) => {
    const full = path.join(__dirname, "..", file);
    if (fs.existsSync(full)) { vm.runInContext(fs.readFileSync(full, "utf8"), context, { filename: file }); }
  });
  return context;
}
/* Uma fila por nome, como as Web Locks do navegador. */
function lockQueue() {
  const last = new Map();
  return { request: (name, work) => { const next = (last.get(name) || Promise.resolve()).then(work); last.set(name, next.catch(() => {})); return next; } };
}
const BODY = { loja: "doces-da-dona-cida-demo", modo: "delivery", nome: "Cliente Ficticio", endereco: "Rua Inventada, 10", itens: [{ item: "bolo", quantidade: 1 }] };
const send = (tab, body, intent) => tab.sendOrderToServer(body, intent).catch(() => ({ code: "THREW" }));
/* O que a revisão do pedido guarda ao ser montada (na rodada anterior era a hora). */
const review = (tab) => (tab.newSendIntent ? tab.newSendIntent(BODY.loja) : Date.now());

test("bug duas abas: o mesmo pedido montado antes do envio não vira dois", async () => {
  const server = fakeServer(), shared = storage(), locks = lockQueue();
  const first = openTab(server, shared, locks), second = openTab(server, shared, locks);
  const built = review(first), builtToo = review(second);
  const builtLate = review(first);
  server.delayMs = 5;
  const results = await Promise.all([send(first, BODY, built), send(second, BODY, builtToo)]);
  const late = await send(openTab(server, shared, locks), BODY, builtLate);
  assert.strictEqual(server.orders.length, 1);
  assert.deepStrictEqual([...results, late].map((r) => r.code), ["SUCCESS_SENT_BY_APP", "SUCCESS_SENT_BY_APP", "SUCCESS_SENT_BY_APP"]);
});

test("um pedido novo, montado depois da confirmação, continua podendo ser igual", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  await send(tab, BODY, review(tab));
  await send(tab, BODY, review(tab));
  assert.strictEqual(server.orders.length, 2);
});

test("bug resposta perdida: editar a sacola não cria um segundo pedido sem avisar do primeiro", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.dropReply = 1;
  const withLine = (quantity) => ({ ...review(tab), lines: [{ lineId: "l1", quantity }] });
  const lost = await send(tab, BODY, withLine(1));
  assert.strictEqual(lost.code, "ERROR_SEND_UNCERTAIN");
  assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), true);
  const edited = await send(tab, { ...BODY, itens: [{ item: "bolo", quantidade: 2 }] }, withLine(2));
  assert.strictEqual(edited.code, "ERROR_PREVIOUS_ORDER_SAVED");
  assert.strictEqual(edited.appOrder.orderCode, "C0");
  assert.strictEqual(server.orders.length, 1);
  assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), false);
});

test("resposta perdida e o mesmo pedido de novo devolve o mesmo protocolo", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.dropReply = 1;
  await send(tab, BODY, review(tab));
  const again = await send(tab, BODY, review(tab));
  assert.strictEqual(again.appOrder.orderCode, "C0");
  assert.strictEqual(server.orders.length, 1);
});

test("bug nome e endereço ficavam guardados no envio pendente", async () => {
  const server = fakeServer(), shared = storage(), tab = openTab(server, shared, lockQueue());
  server.dropReply = 1;
  await send(tab, BODY, review(tab));
  assert.doesNotMatch(shared.dump(), /Cliente Ficticio|Rua Inventada/);
});

test("bug 47 pedidos abertos: a loja via só 40", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.seed(230, "sent");
  server.seed(60, "completed");
  tab.window.localStorage.setItem("vitrine-server-acesso", "a1"); tab.window.sessionStorage.setItem("vitrine-server-lojista", JSON.stringify({ access: "a1", accessToken: "t", expiresAtMs: Date.now() + 60000 }));
  await tab.refreshServerOrders();
  const orders = vm.runInContext("SERVER_STORE_ORDERS", tab);
  assert.strictEqual(orders.filter((o) => o.status === "sent").length, 230);
  assert.strictEqual(orders.filter((o) => o.status === "completed").length, 40);
});

test("bug sair da conta durante a consulta: a resposta atrasada é descartada", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.seed(3, "sent");
  tab.window.localStorage.setItem("vitrine-server-acesso", "a1"); tab.window.sessionStorage.setItem("vitrine-server-lojista", JSON.stringify({ access: "a1", accessToken: "t", expiresAtMs: Date.now() + 60000 }));
  server.delayMs = 20;
  const polling = tab.refreshServerOrders();
  await new Promise((resolve) => setTimeout(resolve, 5));
  tab.signOutStore();
  await polling;
  assert.strictEqual(vm.runInContext("SERVER_STORE_ORDERS.length", tab), 0);
});

test("bug loja fora do servidor não pode virar pedido local no modo de teste", () => {
  const tab = openTab(fakeServer(), storage(), lockQueue());
  assert.strictEqual(tab.isAppSendBlocked("loja-que-so-existe-no-app"), true);
  assert.strictEqual(tab.isAppSendBlocked("doces-da-dona-cida-demo"), false);
  tab.window.location.search = "?servidor=0";
  assert.strictEqual(tab.isAppSendBlocked("loja-que-so-existe-no-app"), false);
});

test("bug sair da conta durante a renovação do acesso: a conta não volta sozinha", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.delayMs = 0;
  const realFetch = tab.window.fetch;
  tab.window.fetch = async (url, options) => { if (url.includes("refresh_token")) { await new Promise((resolve) => setTimeout(resolve, 20)); } return realFetch(url, options); };
  tab.window.localStorage.setItem("vitrine-server-acesso", "a1"); tab.window.sessionStorage.setItem("vitrine-server-lojista", JSON.stringify({ access: "a1", accessToken: "velho", refreshToken: "r", expiresAtMs: 0 }));
  const polling = tab.refreshServerOrders();
  await new Promise((resolve) => setTimeout(resolve, 5));
  tab.signOutStore();
  await polling;
  assert.strictEqual(tab.isStoreSignedIn(), false);
});

test("sem certeza do envio, o texto não convida a mandar por outro caminho; apagar tudo limpa o teste com servidor", () => {
  const tab = openTab(fakeServer(), storage(), lockQueue());
  assert.doesNotMatch(tab.describeServerSendFailure({ code: "ERROR_SEND_UNCERTAIN" }), /WhatsApp/);
  const { eraseDeviceData } = require("../src/privacy_data_logic.js");
  const local = storage();
  local.setItem("vitrine-server-envio-pendente", "{\"a\":1}");
  local.setItem("vitrine-server-cliente", "{\"a\":1}");
  local.length = 0;
  eraseDeviceData(local, storage(), "all");
  assert.strictEqual(local.dump(), "");
});

test("bug sessão perdida depois de gravar: não cria outro pedido nem libera outro caminho sozinho", async () => {
  const server = fakeServer(), shared = storage(), tab = openTab(server, shared, lockQueue());
  server.dropReply = 1;
  const intent = review(tab);
  await send(tab, BODY, intent);
  shared.removeItem("vitrine-server-cliente");
  const again = await send(tab, BODY, intent), third = await send(tab, BODY, review(tab));
  const edited = await send(tab, { ...BODY, itens: [{ item: "bolo", quantidade: 3 }] }, review(tab));
  assert.deepStrictEqual([again.code, third.code, edited.code], ["ERROR_SEND_UNCONFIRMABLE", "ERROR_SEND_UNCONFIRMABLE", "ERROR_SEND_UNCONFIRMABLE"]);
  assert.strictEqual(server.orders.length, 1);
  assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), true);
  assert.doesNotMatch(tab.describeServerSendFailure(again), /WhatsApp|duplica/);
  tab.releaseServerSend(BODY.loja, tab.readServerSends()[BODY.loja].key); /* escolha explícita da pessoa, depois de falar com a loja */
  assert.strictEqual((await send(tab, BODY, review(tab))).code, "SUCCESS_SENT_BY_APP");
  assert.strictEqual(server.orders.length, 2);
});

test("bug pendência antiga {signature,key}: reusa a chave e apaga nome e endereço", async () => {
  const server = fakeServer(), shared = storage(), tab = openTab(server, shared, lockQueue());
  server.dropReply = 1;
  await send(tab, BODY, review(tab));
  const key = JSON.parse(shared.getItem("vitrine-server-envio-pendente"))[BODY.loja].key;
  shared.setItem("vitrine-server-envio-pendente", JSON.stringify({ [BODY.loja]: { signature: JSON.stringify(BODY), key } }));
  const reopened = openTab(server, shared, lockQueue());
  assert.strictEqual(await Promise.resolve(reopened.migrateServerSends && reopened.migrateServerSends()).then(() => /Cliente Ficticio|Rua Inventada/.test(shared.dump())), false);
  assert.strictEqual(reopened.hasUnansweredServerSend(BODY.loja), true);
  const again = await send(reopened, BODY, review(reopened));
  assert.strictEqual(again.appOrder.orderCode, "C0");
  assert.strictEqual(server.orders.length, 1);
});

test("bug sem Web Locks e com o relógio adiantado numa aba: continua um pedido só", async () => {
  const server = fakeServer(), shared = storage();
  const first = openTab(server, shared, undefined), second = openTab(server, shared, undefined);
  first.window.sessionStorage.setItem("x", "1");
  await first.ensureCustomerToken();
  const built = review(first), builtToo = review(second);
  vm.runInContext("Date.now = (function (real) { return function () { return real() + 120000; }; })(Date.now)", second);
  server.delayMs = 5;
  await Promise.all([send(first, BODY, built), send(second, BODY, builtToo)]);
  await send(second, BODY, builtToo);
  assert.strictEqual(server.orders.length, 1);
  await send(second, BODY, review(second));
  assert.strictEqual(server.orders.length, 2);
});

test("recusa não fica presa: a mesma revisão tenta de novo com chave nova", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.refuseNext = 1;
  const intent = review(tab);
  assert.strictEqual((await send(tab, BODY, intent)).code, "ERROR_SERVER_REFUSED");
  assert.strictEqual((await send(tab, BODY, intent)).code, "SUCCESS_SENT_BY_APP");
});

test("conteúdo trocado e depois desfeito não fica preso na chave abandonada", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  const other = { ...BODY, itens: [{ item: "bolo", quantidade: 2 }] };
  const realFetch = tab.window.fetch;
  let cut = 1;
  tab.window.fetch = (url, options) => (url.includes("enviar_pedido") && cut-- > 0 ? Promise.reject(new Error("antes de chegar")) : realFetch(url, options));
  const intent = review(tab);
  await send(tab, BODY, intent);
  server.dropReply = 0;
  assert.strictEqual((await send(tab, other, intent)).code, "SUCCESS_SENT_BY_APP");
  assert.strictEqual((await send(tab, BODY, review(tab))).code, "SUCCESS_SENT_BY_APP");
});

const signedStore = (tab) => (tab.window.localStorage.setItem("vitrine-server-acesso", "a1"), tab.window.sessionStorage.setItem("vitrine-server-lojista", JSON.stringify({ access: "a1", accessToken: "t", expiresAtMs: Date.now() + 60000 })));
const storeOrders = (tab) => vm.runInContext("SERVER_STORE_ORDERS", tab);

test("bug pedido concluído entre duas páginas: nenhum aberto some", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.seed(230, "sent");
  signedStore(tab);
  server.afterPage = () => { server.orders[server.orders.length - 1].estado = "completed"; };
  await tab.refreshServerOrders();
  const open = storeOrders(tab).filter((o) => o.status === "sent");
  const found = new Set(open.map((o) => o.serverId));
  assert.deepStrictEqual(server.orders.filter((o) => o.estado === "sent" && !found.has(o.id)).map((o) => o.id), []);
  assert.strictEqual(new Set(storeOrders(tab).map((o) => o.serverId)).size, storeOrders(tab).length);
});

test("bug painel: falha de rede e vínculo revogado não se passam por lista atual ou vazia", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.seed(3, "sent");
  signedStore(tab);
  assert.strictEqual(tab.getStoreInboxState(BODY.loja), "loading");
  await tab.refreshServerOrders();
  assert.strictEqual(tab.getStoreInboxState(BODY.loja), "ok");
  server.down = true;
  await tab.refreshServerOrders();
  assert.strictEqual(tab.getStoreInboxState(BODY.loja), "offline");
  assert.strictEqual(storeOrders(tab).length, 3);
  server.down = false; server.stores = []; server.orders.length = 0;
  await tab.refreshServerOrders();
  assert.strictEqual(tab.getStoreInboxState(BODY.loja), "no-access");
});

test("bug WhatsApp pela rota direta: bloqueado enquanto o envio está sem resposta", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.dropReply = 1;
  assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), false);
  await send(tab, BODY, review(tab));
  assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), true);
  const screen = fs.readFileSync(path.join(__dirname, "../src/screen_order_message.js"), "utf8");
  assert.match(screen, /isWhatsappBlocked/);
});

const OTHER = "lanchonete-do-trevo-demo";
for (const [label, makeLocks] of [["com Web Locks", lockQueue], ["sem Web Locks", () => undefined]]) {
  test("bug primeiro uso criava duas sessões (" + label + "): duas lojas em seguida usam a mesma", async () => {
    const server = fakeServer(), shared = storage(), tab = openTab(server, shared, makeLocks());
    server.delayMs = 5;
    await Promise.all([send(tab, BODY, review(tab)), send(tab, { ...BODY, loja: OTHER }, tab.newSendIntent(OTHER))]);
    assert.strictEqual(new Set(server.owners.values()).size, 1);
  });
  test("bug primeiro envio em duas abas (" + label + "): sem falsa recusa depois do sucesso", async () => {
    const server = fakeServer(), shared = storage(), locks = makeLocks();
    const a = openTab(server, shared, locks), b = openTab(server, shared, locks);
    server.delayMs = 5;
    const results = await Promise.all([send(a, BODY, review(a)), send(b, BODY, review(b))]);
    assert.deepStrictEqual(results.map((r) => r.code), ["SUCCESS_SENT_BY_APP", "SUCCESS_SENT_BY_APP"]);
    assert.strictEqual(server.orders.length, 1);
    assert.strictEqual(a.hasUnansweredServerSend(BODY.loja), false);
  });
}

test("bug renovação do acesso em duas leituras ao mesmo tempo trocava a sessão do cliente", async () => {
  const server = fakeServer(), shared = storage(), tab = openTab(server, shared, lockQueue());
  shared.setItem("vitrine-server-cliente", JSON.stringify({ accessToken: "velho", refreshToken: "r0", expiresAtMs: 0 }));
  const tokens = await Promise.all([tab.ensureCustomerToken(), tab.ensureCustomerToken()]);
  assert.strictEqual(tokens[0], tokens[1]);
  assert.strictEqual(server.users, 1);
});

test("bug sem Web Locks o sucesso de um envio apagava a dúvida de outro", async () => {
  const server = fakeServer(), shared = storage();
  const a = openTab(server, shared, undefined), b = openTab(server, shared, undefined);
  await a.ensureCustomerToken();
  server.delayMs = 5; server.dropReply = 1;
  const results = await Promise.all([send(a, BODY, review(a)), send(b, { ...BODY, nome: "Outro Ficticio" }, review(b))]);
  /* Um envio por vez: com outra chave no ar o segundo não sai, e a dúvida do primeiro fica. */
  assert.deepStrictEqual(results.map((r) => r.code).sort(), ["ERROR_SEND_BUSY", "ERROR_SEND_UNCERTAIN"]);
  assert.strictEqual(server.orders.length, 1);
  assert.strictEqual(a.hasUnansweredServerSend(BODY.loja), true);
});

test("bug desligar o modo de teste liberava o WhatsApp com envio sem resposta", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  server.dropReply = 1;
  await send(tab, BODY, review(tab));
  tab.window.location.search = "?servidor=0";
  assert.strictEqual(tab.isWhatsappBlocked(BODY.loja), true);
});

test("bug primeira carga sem rede parecia 'nenhum pedido'", async () => {
  const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
  tab.window.localStorage.setItem("vitrine-server-acesso", "a1"); tab.window.sessionStorage.setItem("vitrine-server-lojista", JSON.stringify({ access: "a1", accessToken: "m", refreshToken: "r", expiresAtMs: Date.now() + 60000 }));
  server.down = true;
  await tab.refreshServerOrders();
  assert.strictEqual(tab.getStoreInboxState(BODY.loja), "unreachable");
});

for (const limit of ["MUITAS_TENTATIVAS", "MUITOS_PEDIDOS"]) {
  test("bug freio " + limit + " na repetição apagava a dúvida de um envio que ainda podia chegar", async () => {
    const server = fakeServer(), tab = openTab(server, storage(), lockQueue());
    server.dropReply = 1;
    await send(tab, BODY, review(tab));
    const pass = server.fetch;
    tab.window.fetch = async (url, options) => (url.includes("enviar_pedido") ? { ok: true, status: 200, json: async () => ({ erro: limit }) } : pass(url, options));
    const again = await send(tab, BODY, review(tab));
    assert.strictEqual(again.code, "ERROR_SEND_UNCERTAIN");
    assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), true);
  });
}

/* --- rodada 7: a baixa pertence ao envio e às linhas que foram nele --- */
const cartLogic = require("../src/cart_logic.js");
function openShop(server, shared, locks) {
  const tab = openTab(server, shared, locks);
  Object.assign(tab, cartLogic, { getAllDemoBusinesses: () => [{ businessSlug: BODY.loja }, { businessSlug: "outra-loja" }] });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src/cart_state.js"), "utf8"), tab, { filename: "cart_state.js" });
  tab.loadCartStateFromStorage();
  return tab;
}
const item = { productSlug: "bolo", productName: "Bolo", priceCents: 500, isAvailable: true };
const addCake = (tab, store = BODY.loja) => tab.addProductToCurrentCart(store, item, 1, [], "");
const bag = (tab) => { tab.loadCartStateFromStorage(); return Array.from(tab.CURRENT_CART_STATE.items, (i) => i.businessSlug + ":" + i.quantity); };
/* Como a tela faz: a revisão guarda as linhas e a intenção leva essas linhas. */
function sendBag(tab, intent = review(tab)) {
  tab.loadCartStateFromStorage();
  intent.lines = tab.listSentLines(tab.CURRENT_CART_STATE.items.filter((i) => i.businessSlug === BODY.loja));
  return send(tab, BODY, intent);
}
/* O banco grava; a resposta deste pedido só sai quando o teste mandar. */
function holdReply(tab) {
  const real = tab.window.fetch; const held = {};
  tab.window.fetch = async (url, options) => {
    const reply = await real(url, options);
    if (String(url).includes("enviar_pedido") && !held.release) { await new Promise((resolve, reject) => { held.release = resolve; held.fail = () => reject(new Error("network")); }); }
    return reply;
  };
  return held;
}
const until = async (condition) => { for (let i = 0; i < 2000; i += 1) { if (condition()) { return; } await new Promise((r) => setTimeout(r, 1)); } throw new Error("não aconteceu: " + condition); };

for (const [label, lateFails] of [["com sucesso", false], ["com falha de rede", true]]) {
  test("bug resposta atrasada de A (" + label + ") depois de B: o item novo C fica e não nasce pedido", async () => {
    const server = fakeServer(), shared = storage();
    const first = openShop(server, shared), second = openShop(server, shared);
    addCake(first); addCake(first, "outra-loja");
    const held = holdReply(first);
    const late = sendBag(first);
    await until(() => held.release);
    assert.strictEqual((await sendBag(second)).code, "SUCCESS_SENT_BY_APP"); /* repete A: mesmo pedido */
    assert.deepStrictEqual(bag(second), ["outra-loja:1"]);
    addCake(second);
    assert.strictEqual((await sendBag(second)).code, "SUCCESS_SENT_BY_APP"); /* B, igual em tudo */
    addCake(second); /* C, sem enviar */
    if (lateFails) { held.fail(); } else { held.release(); }
    await late;
    assert.deepStrictEqual([server.orders.length, bag(second)], [2, ["outra-loja:1", BODY.loja + ":1"]]);
    assert.strictEqual(second.hasUnansweredServerSend(BODY.loja), false);
  });
}

test("bug queda entre gravar a confirmação e dar a baixa: ao abrir de novo, só o enviado sai da sacola", async () => {
  const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
  addCake(tab);
  tab.debitCartLines = () => { throw new Error("a página caiu aqui"); };
  assert.strictEqual((await sendBag(tab)).code, "ERROR_SEND_UNCERTAIN");
  const reopened = openShop(server, shared);
  addCake(reopened); /* item novo igual, antes de retomar */
  reopened.resumeConfirmedSends();
  assert.deepStrictEqual([server.orders.length, bag(reopened)], [1, [BODY.loja + ":1"]]);
  assert.strictEqual(reopened.hasUnansweredServerSend(BODY.loja), false);
});

test("bug baixa que não grava: a pendência fica, e repetir não duplica nem tira item novo", async () => {
  const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
  addCake(tab);
  const realSet = shared.setItem;
  shared.setItem = (key, value) => { if (key === "vitrine_demo_cart_v1") { throw new Error("quota"); } realSet(key, value); };
  assert.strictEqual((await sendBag(tab)).code, "SUCCESS_SENT_BY_APP");
  assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), true);
  shared.setItem = realSet;
  const reopened = openShop(server, shared);
  reopened.resumeConfirmedSends();
  assert.deepStrictEqual([server.orders.length, bag(reopened), reopened.hasUnansweredServerSend(BODY.loja)], [1, [], false]);
});

test("bug resposta perdida e sacola com item novo igual: o anterior sai, o novo fica para revisar", async () => {
  const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
  addCake(tab);
  server.dropReply = 1;
  assert.strictEqual((await sendBag(tab)).code, "ERROR_SEND_UNCERTAIN");
  addCake(tab);
  assert.strictEqual((await sendBag(tab)).code, "ERROR_PREVIOUS_ORDER_SAVED");
  assert.deepStrictEqual([server.orders.length, bag(tab)], [1, [BODY.loja + ":1"]]);
  assert.strictEqual((await sendBag(tab)).code, "SUCCESS_SENT_BY_APP");
  assert.deepStrictEqual([server.orders.length, bag(tab)], [2, []]);
});

/* Pendência de antes das linhas: não se sabe o que foi, então nada sai da sacola sozinho. */
for (const format of ["rodada 6 {hash,key}", "antiga {signature,key}"]) {
  test("bug pendência " + format + " e item igual novo: o anterior não leva o item novo nem duplica", async () => {
    const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
    addCake(tab);
    server.dropReply = 1;
    assert.strictEqual((await send(tab, BODY, review(tab))).code, "ERROR_SEND_UNCERTAIN"); /* sem linhas, como antes */
    if (format.startsWith("antiga")) {
      const sends = JSON.parse(shared.getItem("vitrine-server-envio-pendente"));
      sends[BODY.loja] = { signature: JSON.stringify(BODY), key: sends[BODY.loja].key };
      shared.setItem("vitrine-server-envio-pendente", JSON.stringify(sends));
    }
    tab.changeCurrentCartItemQuantity(tab.CURRENT_CART_STATE.items[0].lineId, -1);
    addCake(tab);
    const result = await sendBag(openShop(server, shared));
    assert.deepStrictEqual([result.code, result.bagUntouched, server.orders.length, bag(tab)], ["ERROR_PREVIOUS_ORDER_SAVED", true, 1, [BODY.loja + ":1"]]);
    /* O aviso fica, mesmo depois de recarregar, até a pessoa dizer que conferiu. */
    const reloaded = openShop(server, shared);
    assert.deepStrictEqual([reloaded.hasUnansweredServerSend(BODY.loja), reloaded.readLandedSend(BODY.loja)], [true, result.appOrder.orderCode]);
    const again = await sendBag(reloaded);
    assert.deepStrictEqual([again.code, again.bagUntouched, server.orders.length], ["ERROR_PREVIOUS_ORDER_SAVED", true, 1]);
    await reloaded.releaseServerSend(BODY.loja, reloaded.readServerSends()[BODY.loja].key);
    assert.strictEqual((await sendBag(reloaded)).code, "SUCCESS_SENT_BY_APP");
  });
}

test("bug leitura da sacola que falha não vale como sacola vazia: a pendência fica e nada é enviado", async () => {
  const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
  addCake(tab);
  const realSet = shared.setItem, realGet = shared.getItem;
  shared.setItem = (key, value) => { if (key === "vitrine_demo_cart_v1") { throw new Error("quota"); } realSet(key, value); };
  assert.strictEqual((await sendBag(tab)).code, "SUCCESS_SENT_BY_APP");
  assert.deepStrictEqual(bag(tab), [BODY.loja + ":1"]); /* memória igual ao disco */
  shared.setItem = realSet;
  for (const broken of [() => { throw new Error("leitura"); }, () => "{quebrado", () => "{\"items\":7}"]) {
    shared.getItem = (key) => (key === "vitrine_demo_cart_v1" ? broken() : realGet(key));
    tab.resumeConfirmedSends();
    assert.strictEqual(tab.hasUnansweredServerSend(BODY.loja), true);
  }
  shared.getItem = (key) => { if (key === "vitrine_demo_cart_v1") { throw new Error("leitura"); } return realGet(key); };
  assert.strictEqual((await send(tab, BODY, review(tab))).code, "ERROR_BAG_NOT_UPDATED");
  shared.getItem = realGet;
  assert.strictEqual(server.orders.length, 1);
  tab.resumeConfirmedSends();
  assert.deepStrictEqual([bag(tab), tab.hasUnansweredServerSend(BODY.loja)], [[], false]);
});

test("bug revisão feita com a baixa pendente não é enviada quando a baixa sai", async () => {
  const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
  addCake(tab);
  const realSet = shared.setItem;
  shared.setItem = (key, value) => { if (key === "vitrine_demo_cart_v1") { throw new Error("quota"); } realSet(key, value); };
  await sendBag(tab);
  const stale = review(tab);
  stale.lines = tab.listSentLines(tab.CURRENT_CART_STATE.items);
  shared.setItem = realSet;
  assert.strictEqual((await send(tab, BODY, stale)).code, "ERROR_REVIEW_STALE");
  assert.deepStrictEqual([server.orders.length, bag(tab)], [1, []]);
});

const CART = "vitrine_demo_cart_v1";
async function acceptedWithoutDebit(server, shared) {
  const tab = openShop(server, shared), realSet = shared.setItem;
  addCake(tab);
  shared.setItem = (key, value) => { if (key === CART) { throw new Error("quota"); } realSet(key, value); };
  assert.strictEqual((await sendBag(tab)).code, "SUCCESS_SENT_BY_APP");
  shared.setItem = realSet;
  return tab;
}
for (const [label, broken] of [["formato inválido", "{\"items\":7}"], ["texto vazio", ""], ["texto cortado", "{\"items\":["]]) {
  test("bug sacola com " + label + " ao abrir o app: a evidência e a pendência ficam", async () => {
    const server = fakeServer(), shared = storage();
    await acceptedWithoutDebit(server, shared);
    shared.setItem(CART, broken);
    const reopened = openShop(server, shared); /* como o app: lê a sacola e depois retoma */
    reopened.resumeConfirmedSends();
    assert.deepStrictEqual([shared.getItem(CART), reopened.hasUnansweredServerSend(BODY.loja), server.orders.length], [broken, true, 1]);
    assert.strictEqual((await send(reopened, BODY, review(reopened))).code, "ERROR_BAG_NOT_UPDATED");
    assert.strictEqual(server.orders.length, 1);
  });
}

/* Outra aba grava no meio da baixa, depois de cada uma das leituras. Modelo de ordem de eventos, não corrida real. */
/* Entre a leitura 1 e a gravação continua existindo uma janela: o localStorage não tem troca atômica. */
for (const after of [2, 3]) {
  for (const store of ["outra-loja", BODY.loja]) {
    test("bug item de " + store + " gravado por outra aba depois da leitura " + after + " da baixa não se perde", async () => {
      const server = fakeServer(), shared = storage(), tab = openShop(server, shared), other = openShop(server, shared);
      addCake(tab);
      const realDebit = tab.debitCartLines, realGet = shared.getItem;
      let didInject = false;
      tab.debitCartLines = (...args) => {
        let reads = 0, injected = false;
        shared.getItem = (key) => {
          const value = realGet(key);
          if (key === CART && !injected && (reads += 1) === after) { injected = true; didInject = true; shared.getItem = realGet; addCake(other, store); }
          return value;
        };
        try { return realDebit(...args); } finally { shared.getItem = realGet; }
      };
      await sendBag(tab);
      tab.debitCartLines = realDebit;
      tab.resumeConfirmedSends();
      const expected = didInject ? [store + ":1"] : [];
      assert.deepStrictEqual([bag(tab), server.orders.length, tab.hasUnansweredServerSend(BODY.loja)], [expected, 1, false]);
    });
  }
}

test("bug botão de confirmação antigo soltava a pendência nova de outra aba e nascia pedido em dobro", async () => {
  const server = fakeServer(), shared = storage(), first = openShop(server, shared);
  addCake(first);
  server.dropReply = 1;
  await send(first, BODY, review(first)); /* sem linhas, como a versão anterior */
  await sendBag(first); /* já tinha chegado: aviso com botão */
  const shownKey = first.readServerSends()[BODY.loja].key;
  const second = openShop(server, shared);
  assert.notStrictEqual(await second.releaseServerSend(BODY.loja, shownKey), null);
  server.dropReply = 1;
  assert.strictEqual((await sendBag(second)).code, "ERROR_SEND_UNCERTAIN"); /* tentativa nova, sem resposta */
  const pending = shared.getItem("vitrine-server-envio-pendente"), gate = JSON.stringify(second.viewSendGate(BODY.loja));
  for (const key of [shownKey, undefined]) { assert.strictEqual(await first.releaseServerSend(BODY.loja, key), null); }
  assert.deepStrictEqual([shared.getItem("vitrine-server-envio-pendente"), JSON.stringify(second.viewSendGate(BODY.loja))], [pending, gate]);
  assert.strictEqual((await sendBag(second)).code, "SUCCESS_SENT_BY_APP");
  assert.strictEqual(server.orders.length, 2);
});

test("bug confirmar o aviso não derruba o envio de outra chave que já está no ar", async () => {
  const server = fakeServer(), shared = storage(), tab = openShop(server, shared);
  await tab.updateSendGate(BODY.loja, (record) => { record.claims.outro = { owner: "x", state: "posting", key: "k-novo" }; record.claims.novo = { owner: "x", state: "starting" }; record.waiting = "k-novo"; });
  tab.saveServerSend(BODY.loja, { hash: "h", key: "k-velho", uncertain: true, landed: "C0" });
  await tab.releaseServerSend(BODY.loja, "k-velho");
  const gate = tab.viewSendGate(BODY.loja);
  assert.deepStrictEqual([Object.keys(gate.claims), gate.waiting], [["outro"], "k-novo"]);
});

test("regressão: Apagar tudo numa aba encerra a entrada da loja nas outras, sem renovar nem restaurar", async () => {
  const server = fakeServer(), shared = storage(), tab = openTab(server, shared, lockQueue());
  const privacy = require("../src/privacy_data_logic.js");
  signedStore(tab);
  assert.strictEqual(vm.runInContext("isStoreSignedIn()", tab), true);
  assert.strictEqual(privacy.eraseDeviceData(shared, storage(), "serverTest").code, "SUCCESS_DATA_ERASED");
  assert.strictEqual(await vm.runInContext("readServerToken(window.sessionStorage, SERVER_STORE_SESSION_KEY)", tab), null);
  assert.strictEqual(tab.window.sessionStorage.getItem("vitrine-server-lojista"), null);
  /* entrada pedida antes da limpeza não vale quando a resposta chega depois */
  server.delayMs = 20;
  const late = vm.runInContext("signInStore('a@b.c', 'x')", tab);
  shared.removeItem("vitrine-server-acesso");
  await assert.rejects(late, /ACESSO_ENCERRADO/);
  assert.strictEqual(tab.window.sessionStorage.getItem("vitrine-server-lojista"), null);
});
