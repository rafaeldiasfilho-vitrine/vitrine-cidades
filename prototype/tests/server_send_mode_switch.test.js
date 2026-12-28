"use strict";
/* Trocar entre teste com servidor e demonstração não pode apagar a dúvida de um envio sem resposta. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const nodeCrypto = require("node:crypto");
const batchLogic = require("../src/order_send_batch_logic.js");

const TREVO = "lanchonete-do-trevo-demo", CIDA = "doces-da-dona-cida-demo";
function storage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

/* A tela de envio de verdade, com o servidor cortando a resposta quando pedido. */
function openScreen(shared, search, options = {}) {
  const seen = { listeners: {}, local: [], toasts: [], removed: [], sent: 0, keys: [], pending: [], auth: [], hash: [], authAsked: 0, hashAsked: 0 };
  const held = (list, value) => new Promise((resolve, reject) => { list.push({ release: () => resolve(value()), fail: () => reject(new Error("network")) }); });
  const session = () => ({ ok: true, status: 200, json: async () => ({ access_token: "t", refresh_token: "r", expires_in: 3600 }) });
  const fetch = async (url, request) => {
    if (url.includes("/auth/")) { seen.authAsked += 1; return options.holdAuth ? held(seen.auth, session) : session(); }
    seen.sent += 1;
    seen.keys.push(JSON.parse(request.body).p.chave);
    const row = { id: "o1", codigo: "C1", lojas: { slug: JSON.parse(request.body).p.loja, nome: "Loja" }, estado: "sent", itens: [], historico: [] };
    return new Promise((resolve, reject) => { seen.pending.push({ fail: () => reject(new Error("network")), release: () => resolve({ ok: true, status: 200, json: async () => ({ pedido: row }) }) }); });
  };
  const crypto = { randomUUID: () => nodeCrypto.randomUUID(), subtle: { digest: (name, data) => {
    seen.hashAsked += 1;
    const real = () => nodeCrypto.webcrypto.subtle.digest(name, data);
    return options.holdHash && seen.hashAsked === 1 ? held(seen.hash, real) : real();
  } } };
  const context = { console, URL, AbortController, TextEncoder, navigator: { locks: options.locks }, ...batchLogic,
    showToastMessage: (text) => seen.toasts.push(text), readPrefersReducedMotion: () => true,
    findDemoBusinessBySlug: () => ({}), checkOrderAvailability: () => ({ code: "SUCCESS_BUSINESS_ACCEPTS_ORDER" }),
    escapeHtmlText: (text) => String(text), formatPriceCentsAsBRL: String, calculateItemTotalCents: () => 0,
    createUniqueAppOrderCode: () => "76UG",
    buildAppOrderFromStep: (step) => ({ code: "SUCCESS_APP_ORDER_BUILT", appOrder: { orderCode: "76UG", businessSlug: step.businessSlug, businessName: step.businessName, items: [] } }),
    saveAppOrder: (order) => { seen.local.push(order); return "SUCCESS_ORDER_SAVED"; },
    listSentLines: (items) => items.map((i) => ({ lineId: i.lineId, quantity: i.quantity })),
    debitCartLines: (slug) => { seen.removed.push(slug); return true; },
    replaceCurrentCartState: () => {}, CURRENT_CART_STATE: {} };
  context.window = { location: { search, hash: "#/enviar" }, localStorage: shared, sessionStorage: options.session || storage(), fetch,
    crypto, setTimeout: (work, ms) => setTimeout(work, ms > 1000 ? ms : 0), clearTimeout,
    addEventListener: (name, listener) => { (seen.listeners[name] ||= []).push(listener); } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src/cart_state.js"), "utf8").match(/function withCartLock[\s\S]*?\n}/)[0], context); /* a trava verdadeira da sacola */
  ["data/server_config.js", "src/server_orders_logic.js", "src/server_orders_state.js", "src/send_gate_state.js", "src/server_send_state.js", "src/screen_order_send.js"].forEach((file) => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context, { filename: file });
  });
  context.renderOrderSendScreen = () => {};
  context.document = { body: { contains: () => false }, getElementById: () => null }; /* só depois de carregar: sem a faixa do modo de teste */
  context.seen = seen;
  return context;
}
const step = (slug) => ({ businessSlug: slug, businessName: slug, canUseApp: true, status: "pending", items: [], totalCents: 0, deliveryMode: "pickup", paymentMethodName: "Pix" });
const review = (screen, slugs) => screen.startOrderSendBatch({ steps: slugs.map(step), heldStores: [] }, {});
const button = (slug) => ({ getAttribute: () => slug, closest: () => null, setAttribute() {}, removeAttribute() {}, classList: { add() {} } });
const tap = (screen, slug) => screen.handleSendByAppClick({}, button(slug));
/* Espera o fato, não um tempo: o teste não depende da carga da máquina. */
async function until(condition) {
  for (let turn = 0; turn < 2000; turn += 1) { if (condition()) { return; } await new Promise((resolve) => setTimeout(resolve, 1)); }
  throw new Error("o que o teste esperava não aconteceu: " + condition);
}
const idle = (screen, slug) => () => screen.findSendStep(slug).status !== "sending";
const html = (screen, slug) => screen.buildPendingStepHtml(screen.findSendStep(slug), 1, 1, true);

async function loseReplyAfterSwitching(shared, switchTo) {
  const server = openScreen(shared, "?servidor=1");
  server.isServerMode();
  server.window.location.search = "";
  review(server, [TREVO]);
  tap(server, TREVO);
  await until(() => server.seen.pending.length === 1);
  if (switchTo) { openScreen(shared, switchTo).isServerMode(); }
  server.seen.pending[0].fail();
  await until(() => server.seen.toasts.length === 1);
  return server;
}

test("bug modo trocado durante o envio: o aviso continua sendo de envio sem resposta, sem convite ao WhatsApp", async () => {
  const server = await loseReplyAfterSwitching(storage(), "?servidor=0");
  const last = server.seen.toasts.at(-1);
  assert.match(last, /[Ss]em resposta|pode ter chegado/);
  assert.doesNotMatch(last, /WhatsApp/);
  assert.doesNotMatch(html(server, TREVO), /pedido-gerado|data-send-app/);
});

test("bug revisão nova na demonstração: não dá baixa local nem envia por WhatsApp com envio sem resposta", async () => {
  const shared = storage();
  await loseReplyAfterSwitching(shared, "?servidor=0");
  const demo = openScreen(shared, "");
  review(demo, [TREVO, CIDA]);
  const card = html(demo, TREVO);
  assert.match(card, /pode ter chegado/);
  assert.match(card, /href="\?servidor=1#\/carrinho"/);
  assert.doesNotMatch(card, /data-send-app|pedido-gerado/);
  tap(demo, TREVO);
  await until(() => demo.seen.toasts.length === 1);
  assert.strictEqual(demo.beginSendStepByApp(TREVO).code, "SUCCESS_STEP_SENDING");
  assert.strictEqual((await demo.finishSendStepByApp(TREVO)).code, "ERROR_SEND_UNANSWERED");
  assert.strictEqual(demo.completeSendStep(TREVO, "whatsapp"), "ERROR_SEND_UNANSWERED");
  assert.deepStrictEqual([demo.seen.local.length, demo.seen.removed.length, demo.seen.sent], [0, 0, 0]);
  assert.strictEqual(demo.findSendStep(TREVO).status, "pending");
  assert.strictEqual(demo.hasUnansweredServerSend(TREVO), true);
  /* a outra loja, sem pendência, segue com a demonstração normal */
  tap(demo, CIDA);
  await until(() => demo.seen.removed.length === 1);
  assert.deepStrictEqual(demo.seen.removed, [CIDA]);
  assert.strictEqual(demo.seen.local.length, 1);
});

test("sem pendência, o envio local da demonstração continua igual", async () => {
  const demo = openScreen(storage(), "");
  review(demo, [TREVO]);
  tap(demo, TREVO);
  await until(() => demo.seen.removed.length === 1);
  assert.deepStrictEqual(demo.seen.removed, [TREVO]);
});

test("revisado na demonstração e trocado para o servidor antes do toque: volta à sacola sem enviar", async () => {
  const shared = storage(), demo = openScreen(shared, "");
  review(demo, [TREVO]);
  openScreen(shared, "?servidor=1").isServerMode();
  tap(demo, TREVO);
  await until(() => demo.window.location.hash === "#/carrinho");
  assert.strictEqual(demo.window.location.hash, "#/carrinho");
  assert.deepStrictEqual([demo.seen.local.length, demo.seen.sent, demo.seen.removed.length], [0, 0, 0]);
});

/* --- antes da pendência: autenticação e resumo demorados --- */
const startServerSend = (shared, options) => {
  const server = openScreen(shared, "?servidor=1", options);
  server.isServerMode();
  server.window.location.search = "";
  review(server, [TREVO]);
  tap(server, TREVO);
  return server;
};
const openDemo = (shared, slugs = [TREVO]) => { openScreen(shared, "?servidor=0").isServerMode(); const demo = openScreen(shared, ""); review(demo, slugs); return demo; };
const nothingLocal = (demo) => assert.deepStrictEqual([demo.seen.local.length, demo.seen.removed.length, demo.seen.sent], [0, 0, 0]);
const locks = () => { const last = new Map(); return { request: (name, work) => { const next = (last.get(name) || Promise.resolve()).then(work); last.set(name, next.catch(() => {})); return next; } }; };

for (const [waiting, option, list] of [["autenticação", "holdAuth", "auth"], ["resumo", "holdHash", "hash"]]) {
  for (const [label, makeLocks] of [["sem Web Locks", () => undefined], ["com Web Locks", locks]]) {
    test("bug " + waiting + " demorada (" + label + "): a demonstração não dá baixa e sai um pedido só", async () => {
      const shared = storage(), shareLocks = makeLocks();
      const server = startServerSend(shared, { [option]: true, locks: shareLocks });
      await until(() => server.seen[list].length === 1);
      const demo = openDemo(shared);
      assert.match(html(demo, TREVO), /ainda não saiu/i);
      assert.doesNotMatch(html(demo, TREVO), /data-send-app|pedido-gerado/);
      tap(demo, TREVO);
      await until(() => demo.seen.toasts.length === 1);
      assert.strictEqual(demo.completeSendStep(TREVO, "whatsapp"), "ERROR_SEND_UNANSWERED");
      assert.strictEqual(demo.isWhatsappBlocked(TREVO), true);
      nothingLocal(demo);
      server.seen[list][0].release();
      await until(() => server.seen.pending.length === 1);
      server.seen.pending[0].release();
      await until(() => server.seen.removed.length === 1);
      assert.deepStrictEqual([server.seen.sent, demo.seen.local.length], [1, 0]);
    });
  }

  test("cancelar na demonstração com a " + waiting + " parada: o envio original não sai mais", async () => {
    const shared = storage(), server = startServerSend(shared, { [option]: true });
    await until(() => server.seen[list].length === 1);
    const demo = openDemo(shared);
    assert.match(html(demo, TREVO), /data-send-cancel/);
    await demo.cancelFromSendScreen(TREVO);
    tap(demo, TREVO);
    await until(() => demo.seen.removed.length === 1);
    server.seen[list][0].release();
    await until(() => server.seen.toasts.length === 1);
    assert.match(server.seen.toasts[0], /cancelado antes de sair/);
    assert.deepStrictEqual([server.seen.sent, server.seen.removed.length, demo.seen.local.length], [0, 0, 1]);
    assert.strictEqual(server.hasUnansweredServerSend(TREVO), false);
  });

  test("recarregar a aba com a " + waiting + " parada: nada sai depois e a loja fica livre", async () => {
    const shared = storage(), session = storage(), server = startServerSend(shared, { [option]: true, session });
    await until(() => server.seen[list].length === 1);
    server.seen.listeners.pagehide.forEach((leave) => leave()); /* a aba saiu */
    const reloaded = openScreen(shared, "", { session });
    await until(() => !reloaded.hasServerReservation(TREVO));
    server.seen[list][0].release();
    await until(() => server.seen.toasts.length === 1);
    assert.strictEqual(server.seen.sent, 0);
  });
}

test("falha antes de enviar libera a loja: nada em dúvida, WhatsApp e demonstração normais", async () => {
  const shared = storage(), server = startServerSend(shared, { holdAuth: true });
  await until(() => server.seen.auth.length === 1);
  server.seen.auth[0].fail();
  await until(() => server.seen.toasts.length === 1);
  assert.deepStrictEqual([server.seen.sent, server.hasServerReservation(TREVO), server.hasUnansweredServerSend(TREVO)], [0, false, false]);
  const demo = openDemo(shared);
  tap(demo, TREVO);
  await until(() => demo.seen.removed.length === 1);
});

test("com envio começando, a outra loja segue na demonstração", async () => {
  const shared = storage(), server = startServerSend(shared, { holdAuth: true });
  await until(() => server.seen.auth.length === 1);
  const demo = openDemo(shared, [TREVO, CIDA]);
  tap(demo, CIDA);
  await until(() => demo.seen.removed.length === 1);
  assert.deepStrictEqual(demo.seen.removed, [CIDA]);
});

test("falha depois de gravar, com autenticação demorada: fica a dúvida e a recuperação usa a mesma chave", async () => {
  const shared = storage(), server = startServerSend(shared, { holdAuth: true });
  await until(() => server.seen.auth.length === 1);
  server.seen.auth[0].release();
  await until(() => server.seen.pending.length === 1);
  server.seen.pending[0].fail();
  await until(() => server.seen.toasts.length === 1);
  assert.deepStrictEqual([server.hasServerReservation(TREVO), server.hasUnansweredServerSend(TREVO)], [false, true]);
  const again = openScreen(shared, "?servidor=1");
  review(again, [TREVO]);
  tap(again, TREVO);
  await until(() => again.seen.pending.length === 1);
  again.seen.pending[0].release();
  await until(() => again.seen.removed.length === 1);
  assert.strictEqual(again.seen.keys[0], server.seen.keys[0]);
  assert.strictEqual(again.hasUnansweredServerSend(TREVO), false);
});

test("bug modo trocado: o aviso manda voltar ao servidor, não tocar num botão que sumiu", async () => {
  const server = await loseReplyAfterSwitching(storage(), "?servidor=0");
  assert.match(server.seen.toasts.at(-1), /modo com servidor/);
  assert.doesNotMatch(server.seen.toasts.at(-1), /Toque de novo/);
  assert.doesNotMatch(html(server, TREVO), /Toque de novo/);
});

/* --- rodada 6: depois de concluído, revisão antiga não vale; aba clonada não solta a reserva da original --- */
for (const [label, makeLocks] of [["sem Web Locks", () => undefined], ["com Web Locks", locks]]) {
  test("bug revisão velha (" + label + "): depois do envio concluído, o botão antigo não cria segundo pedido", async () => {
    const shared = storage(), shareLocks = makeLocks();
    const server = startServerSend(shared, { holdAuth: true, locks: shareLocks });
    await until(() => server.seen.auth.length === 1);
    const demo = openDemo(shared);
    server.seen.auth[0].release();
    await until(() => server.seen.pending.length === 1);
    server.seen.pending[0].release();
    await until(() => server.seen.removed.length === 1);
    tap(demo, TREVO);
    await until(() => demo.window.location.hash === "#/carrinho");
    assert.deepStrictEqual([server.seen.sent, demo.seen.local.length, demo.seen.removed.length], [1, 0, 0]);
  });

  test("bug aba clonada (" + label + "): abrir a cópia não cancela o envio da original", async () => {
    const shared = storage(), session = storage(), shareLocks = makeLocks();
    const server = startServerSend(shared, { holdAuth: true, session, locks: shareLocks });
    await until(() => server.seen.auth.length === 1);
    const copy = storage(); ["vitrine-server-reservas-desta-aba"].forEach((key) => { if (session.getItem(key) !== null) { copy.setItem(key, session.getItem(key)); } });
    openScreen(shared, "", { session: copy, locks: shareLocks });
    server.seen.auth[0].release();
    await until(() => server.seen.pending.length === 1);
    assert.strictEqual(server.seen.sent, 1);
  });
}

test("uma revisão montada depois do sucesso continua criando um pedido novo de propósito", async () => {
  const shared = storage(), server = startServerSend(shared, {});
  await until(() => server.seen.pending.length === 1);
  server.seen.pending[0].release();
  await until(() => server.seen.removed.length === 1);
  const demo = openDemo(shared);
  tap(demo, TREVO);
  await until(() => demo.seen.local.length === 1);
});
