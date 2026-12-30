"use strict";
/* A conta da loja muda enquanto a ação espera (renovação do token ou resposta): a ação não pode sair com o token de
   outra conta, nem o retorno antigo mexer na tela ou no cache. O que já saiu para o servidor não é desfeito. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const flush = () => new Promise((resolve) => setImmediate(resolve));
const row = (status) => ({ id: "pedido-a", codigo: "QA99", estado: status, lojas: { slug: "loja-ficticia", nome: "Loja fictícia" } });
function storage() {
  const data = new Map();
  return { getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)), removeItem: (key) => data.delete(key) };
}

function fixture({ expired = false } = {}) {
  const context = vm.createContext({ window: { localStorage: storage(), sessionStorage: storage(), setTimeout: () => 1, clearTimeout: () => {} },
    registerRouteCleanup: () => {} });
  for (const file of ["server_orders_logic.js", "server_orders_state.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../src", file), "utf8"), context, { filename: file });
  }
  const calls = [], held = {};
  context.requestServer = (url, body, token) => new Promise((resolve, reject) => {
    const kind = url.includes("refresh_token") ? "renew" : url.includes("grant_type=password") ? "signIn" : "action";
    calls.push({ kind, token });
    held[kind] = { resolve, reject };
  });
  context.refreshServerOrders = () => Promise.resolve(false);
  context.window.localStorage.setItem("vitrine-server-acesso", "marca");
  context.window.sessionStorage.setItem("vitrine-server-lojista", JSON.stringify({ accessToken: "token-a", refreshToken: "renova-a", access: "marca",
    expiresAtMs: expired ? 1 : Date.now() + 3600000 }));
  vm.runInContext(`SERVER_STORE_ORDERS = [{ serverId: "pedido-a", status: "sent" }]`, context);
  const session = (name) => ({ access_token: "token-" + name, refresh_token: "renova-" + name, expires_in: 3600 });
  async function signInAs(name) {
    const done = context.signInStore(name + "@exemplo.invalid", "x");
    held.signIn.resolve(session(name));
    await done;
  }
  function act() {
    const outcome = { settled: false };
    context.changeServerOrderStatus("pedido-a", "receive").then((value) => Object.assign(outcome, { settled: true, code: value.code }),
      (failure) => Object.assign(outcome, { settled: true, failed: failure.status || failure.message }));
    return outcome;
  }
  const sent = () => calls.filter((call) => call.kind === "action").map((call) => call.token);
  const status = () => vm.runInContext("SERVER_STORE_ORDERS.map((order) => order.status).join()", context);
  return { context, held, act, sent, status, signInAs, session };
}

test("troca de conta durante a renovação: nenhuma ação sai", async () => {
  const { context, held, act, sent, signInAs, session } = fixture({ expired: true });
  const outcome = act();
  await flush();
  context.signOutStore();
  await signInAs("b");
  held.renew.resolve(session("a2"));
  await flush();
  assert.deepEqual(sent(), []);
  assert.equal(outcome.code, "ERROR_SESSION_CHANGED");
});

test("saída da conta durante a renovação: nenhuma ação sai, nem sem token", async () => {
  const { context, held, act, sent, session } = fixture({ expired: true });
  const outcome = act();
  await flush();
  context.signOutStore();
  held.renew.resolve(session("a2"));
  await flush();
  assert.deepEqual(sent(), []);
  assert.equal(outcome.code, "ERROR_SESSION_CHANGED");
});

test("dados apagados em outra aba, antes do aviso chegar: nenhuma ação sai", async () => {
  const { context, held, act, sent, session } = fixture({ expired: true });
  const outcome = act();
  await flush();
  context.window.localStorage.removeItem("vitrine-server-acesso");
  held.renew.resolve(session("a2"));
  await flush();
  assert.deepEqual(sent(), []);
  assert.equal(outcome.code, "ERROR_SESSION_CHANGED");
});

test("troca de conta depois do envio: retorno antigo não informa êxito nem mexe no cache", async () => {
  const { context, held, act, sent, status, signInAs } = fixture();
  const outcome = act();
  await flush();
  context.signOutStore();
  await signInAs("b");
  vm.runInContext(`SERVER_STORE_ORDERS = [{ serverId: "pedido-a", status: "sent" }]`, context);
  held.action.resolve({ pedido: row("received") });
  await flush();
  assert.deepEqual(sent(), ["token-a"], "o que já saiu não é cancelado");
  assert.equal(outcome.code, "ERROR_SESSION_CHANGED");
  assert.equal(status(), "sent");
});

test("saída depois do envio, com falha na resposta: retorno antigo não vira aviso de conexão", async () => {
  const { context, held, act } = fixture();
  const outcome = act();
  await flush();
  context.signOutStore();
  held.action.reject(Error("fixture"));
  await flush();
  assert.equal(outcome.code, "ERROR_SESSION_CHANGED");
});

test("entrada encerrada pelo servidor na renovação, mesma conta: não envia e devolve falha", async () => {
  const { held, act, sent } = fixture({ expired: true });
  const outcome = act();
  await flush();
  held.renew.reject(Object.assign(Error("fixture"), { status: 401 }));
  await flush();
  assert.deepEqual(sent(), []);
  assert.equal(outcome.failed, 401);
});

for (const [name, expired, token] of [["sem renovação", false, "token-a"], ["com renovação", true, "token-a2"]]) {
  test("fluxo normal " + name + ": envia com o token da conta e aplica", async () => {
    const { held, act, sent, status, session } = fixture({ expired });
    const outcome = act();
    await flush();
    if (expired) { held.renew.resolve(session("a2")); await flush(); }
    held.action.resolve({ pedido: row("received") });
    await flush();
    assert.deepEqual(sent(), [token]);
    assert.equal(outcome.code, "SUCCESS_ACTION_APPLIED");
    assert.equal(status(), "received");
  });
}

test("painel: retorno de conta anterior não avisa nem redesenha", async () => {
  const seen = [];
  let click;
  const inbox = { querySelector: (selector) => (selector === ".owner-card-title" ? { setAttribute() {} } : null),
    addEventListener: (type, handler) => { click = handler; } };
  const context = vm.createContext({ document: { getElementById: () => inbox },
    loadStoreInboxOrders: () => [{ serverId: "pedido-a", orderCode: "QA99", businessSlug: "loja-ficticia" }],
    changeServerOrderStatus: () => Promise.resolve({ code: "ERROR_SESSION_CHANGED" }),
    showToastMessage: (text) => seen.push(text) });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/screen_owner_inbox.js"), "utf8"), context);
  context.refreshOwnerInbox = () => seen.push("redesenho");
  context.wireOwnerInbox({ businessSlug: "loja-ficticia" });
  const button = { getAttribute: (name) => ({ "data-order-code": "QA99", "data-inbox-action": "receive" }[name] || null) };
  click({ target: { closest: (selector) => (selector === "[data-inbox-action]" ? button : null) } });
  await flush();
  assert.deepEqual(seen, []);
});
