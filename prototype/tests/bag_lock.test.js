"use strict";
/* Duas abas não podem ler e regravar a sacola ao mesmo tempo: toda ação que muda a sacola passa pela mesma trava. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");
const lockSource = read("cart_state.js").match(/function withCartLock[\s\S]*?\n}/)[0];

/* Trava de mentira que só libera quando o teste manda, como se outra aba a estivesse segurando. */
function heldLock() {
  const queue = [];
  return { names: [], request(name, work) { this.names.push(name); return new Promise((resolve) => queue.push(() => resolve(work()))); },
    release() { queue.splice(0).forEach((run) => run()); } };
}

test("fora de um navegador (Node) a ação roda na hora", () => {
  const done = [];
  const tab = vm.createContext({ navigator: {} });
  vm.runInContext(lockSource, tab);
  tab.withCartLock(() => done.push(1));
  assert.strictEqual(done.length, 1);
});

/* Quem chama uma função que muda a sacola precisa estar dentro de withCartLock. */
test("nenhuma tela muda a sacola fora da trava", () => {
  const guarded = [["screen_business_page.js", "addProductToCurrentCart("], ["screen_order_track.js", "addProductToCurrentCart("],
    ["screen_cart_checkout.js", "changeCurrentCartItemQuantity("], ["screen_desktop_cart_panel.js", "changeCurrentCartItemQuantity("],
    ["screen_privacy.js", "forgetCurrentCartState("]];
  for (const [file, call] of guarded) {
    const source = read(file);
    let at = source.indexOf(call);
    assert.ok(at !== -1, file + " deveria chamar " + call);
    for (; at !== -1; at = source.indexOf(call, at + 1)) {
      assert.match(source.slice(Math.max(0, at - 900), at), /withCartLock\(/, file + ": " + call + " fora da trava");
    }
  }
});

test("bug navegador sem Web Locks e sem IndexedDB perdia linha: não muda a sacola e avisa", async () => {
  const done = [], toasts = [];
  const tab = vm.createContext({ navigator: { userAgent: "navegador" }, window: {}, showToastMessage: (text) => toasts.push(text) });
  vm.runInContext(lockSource + read("cart_state.js").match(/function refuseCartChange[\s\S]*?\n}/)[0], tab);
  await assert.rejects(tab.withCartLock(() => done.push(1)));
  assert.deepStrictEqual([done.length, toasts.length], [0, 1]);
});

test("bug dizia \"adicionado\" com o armazenamento cheio: a sacola fica como estava e responde erro", () => {
  const cart = require("../src/cart_logic.js");
  let stored = null, isFull = false;
  const tab = vm.createContext({ ...cart, getAllDemoBusinesses: () => [{ businessSlug: "loja" }],
    window: { localStorage: { getItem: () => stored, setItem: (key, value) => { if (isFull) { throw new Error("QuotaExceededError"); } stored = value; } } } });
  vm.runInContext(read("cart_state.js"), tab);
  const product = { productSlug: "bolo", productName: "Bolo", priceCents: 500 };
  assert.strictEqual(tab.addProductToCurrentCart("loja", product, 1, [], "").code, "SUCCESS_ITEM_ADDED");
  isFull = true;
  assert.strictEqual(tab.addProductToCurrentCart("loja", product, 1, [], "outra").code, "ERROR_CART_NOT_SAVED");
  assert.deepStrictEqual([vm.runInContext("CURRENT_CART_STATE.items.length", tab), JSON.parse(stored).items.length], [1, 1]);
});

test("bug dizia \"Dados apagados\" com o armazenamento recusando: responde que não apagou", () => {
  const P = require("../src/privacy_data_logic.js");
  const values = { vitrine_demo_cart_v1: "{}" };
  const locked = { getItem: (key) => (key in values ? values[key] : null), removeItem: () => { throw new Error("recusado"); }, get length() { return Object.keys(values).length; }, key: (i) => Object.keys(values)[i] };
  const silent = Object.assign(Object.create(locked), { removeItem: () => {} });
  const empty = { getItem: () => null, removeItem: () => {} };
  for (const storage of [locked, silent]) {
    const result = P.eraseDeviceData(storage, empty, "bag");
    assert.deepStrictEqual([result.code, result.removedCount, result.failedCount], ["ERROR_DATA_NOT_ERASED", 0, 1]);
  }
});

test("bug confirmava a exclusão quando a leitura falhava: sem conferir, não apagou", () => {
  const P = require("../src/privacy_data_logic.js");
  const unreadable = { getItem: () => { throw new Error("leitura"); }, removeItem: () => {}, length: 0, key: () => null };
  const empty = { getItem: () => null, removeItem: () => {} };
  assert.equal(P.eraseDeviceData(unreadable, empty, "bag").code, "ERROR_DATA_NOT_ERASED");
  const unlistable = { getItem: () => null, removeItem: () => {}, get length() { throw new Error("lista"); }, key: () => null };
  assert.equal(P.eraseDeviceData(unlistable, empty, "all").code, "ERROR_DATA_NOT_ERASED");
});

/* Daqui para baixo: o caminho do navegador, com um IndexedDB de mentira que tem vez única e é tudo ou nada. */
const cartLogic = require("../src/cart_logic.js");
const CART = "vitrine_demo_cart_v1";

function fakeDatabase() {
  const data = new Map();
  let turns = Promise.resolve();
  const database = {
    data, failCommit: false, throwOnOpen: false,
    transaction(name, mode) {
      if (database.throwOnOpen) { database.throwOnOpen = false; throw new Error("conexão perdida"); }
      const writes = [], requests = [];
      let isAborted = false;
      const transaction = {
        abort: () => { isAborted = true; },
        objectStore: () => ({
          get: (key) => { const request = {}; requests.push(() => { request.result = data.get(key); request.onsuccess && request.onsuccess(); }); return request; },
          getAllKeys: () => { const request = {}; requests.push(() => { request.result = [...data.keys()]; request.onsuccess(); }); return request; },
          put: (value, key) => writes.push(() => data.set(key, structuredClone(value))),
          delete: (key) => writes.push(() => data.delete(key)),
          clear: () => writes.push(() => data.clear()),
        }),
      };
      turns = turns.then(() => new Promise((done) => setImmediate(() => {
        for (let index = 0; index < requests.length; index += 1) { requests[index](); }
        const fails = database.failCommit && writes.length > 0;
        if (isAborted || fails) { database.failCommit = false; transaction.onabort && transaction.onabort(); }
        else { writes.forEach((write) => write()); transaction.oncomplete && transaction.oncomplete(); }
        done();
      })));
      return transaction;
    },
  };
  return database;
}
function fakeStorage() {
  const data = new Map();
  return { data, getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => { data.set(key, String(value)); }, removeItem: (key) => { data.delete(key); },
    get length() { return data.size; }, key: (index) => [...data.keys()][index] };
}
function openTab(database, shared, toasts = []) {
  const tab = vm.createContext({ ...cartLogic, console, navigator: { userAgent: "navegador" }, structuredClone, SEND_GATE_DATABASE: null, CART_DATABASE: null,
    window: { indexedDB: {}, localStorage: shared }, openSendGateDatabase: () => Promise.resolve(database),
    getAllDemoBusinesses: () => [{ businessSlug: "loja" }], showToastMessage: (text) => toasts.push(text) });
  vm.runInContext(read("cart_state.js"), tab);
  tab.openCartDatabase = () => Promise.resolve(database);
  return tab;
}
const product = (slug) => ({ productSlug: slug, productName: slug, priceCents: 500, isAvailable: true, addonGroups: [] });
const add = (tab, slug) => tab.withCartLock(() => tab.addProductToCurrentCart("loja", product(slug), 1, [], ""));
const stored = (database) => JSON.parse(database.data.get("sacola").text).items.map((item) => item.productSlug + ":" + item.quantity);
const inMemory = (tab) => Array.from(vm.runInContext("CURRENT_CART_STATE.items", tab), (item) => item.productSlug + ":" + item.quantity);
const version = (database) => database.data.get("sacola").revision;

test("bug duas abas que abriram vazias gravavam uma por cima da outra: a vez lê a sacola guardada", async () => {
  const database = fakeDatabase(), shared = fakeStorage();
  const first = openTab(database, shared), second = openTab(database, shared);
  await Promise.all([first.openStoredCart(), second.openStoredCart()]);
  await Promise.all([add(first, "a"), add(second, "b"), add(first, "c"), add(first, "c")]); /* os dois últimos: toque duplo */
  assert.deepStrictEqual(stored(database), ["a:1", "b:1", "c:1", "c:1"]);
});

test("bug localStorage atrasado decidia a sacola: o que a aba lê dele não muda nada", async () => {
  const database = fakeDatabase(), shared = fakeStorage();
  const first = openTab(database, shared);
  await add(first, "a");
  const old = shared.getItem(CART);
  await add(first, "b");
  const late = openTab(database, { ...shared, getItem: (key) => (key === CART ? old : shared.getItem(key)) });
  await add(late, "c");
  assert.deepStrictEqual(stored(database), ["a:1", "b:1", "c:1"]);
});

test("bug gravação que não coube era dada como feita: aborta, nada muda e o próximo toque vale", async () => {
  const database = fakeDatabase(), toasts = [], tab = openTab(database, fakeStorage(), toasts);
  await add(tab, "a");
  const before = version(database);
  database.failCommit = true;
  await assert.rejects(add(tab, "b"));
  assert.deepStrictEqual([stored(database), inMemory(tab), version(database), toasts.length], [["a:1"], ["a:1"], before, 1]);
  await add(tab, "b");
  assert.deepStrictEqual(stored(database), ["a:1", "b:1"]);
});

test("sacola da versão anterior é migrada uma vez, com as linhas, e fica um aviso vazio para versões antigas", async () => {
  const database = fakeDatabase(), shared = fakeStorage();
  shared.setItem(CART, JSON.stringify({ items: [{ businessSlug: "loja", ...product("a"), quantity: 2, unitPriceCents: 500, selectedAddons: [], noteText: "" }] }));
  const tab = openTab(database, shared);
  await tab.openStoredCart();
  assert.deepStrictEqual([stored(database), inMemory(tab), JSON.parse(shared.getItem(CART)).items], [["a:2"], ["a:2"], []]);
  const reloaded = openTab(database, shared);
  await reloaded.openStoredCart();
  assert.deepStrictEqual(inMemory(reloaded), ["a:2"]);
});

test("bug leitura que falha na migração não vale como sacola vazia: nada é criado", async () => {
  const database = fakeDatabase(), shared = fakeStorage(), toasts = [];
  const tab = openTab(database, { ...shared, getItem: () => { throw new Error("leitura"); } }, toasts);
  await assert.rejects(add(tab, "a"));
  assert.deepStrictEqual([database.data.has("sacola"), toasts.length], [false, 1]);
});

test("bug versão antiga escrevendo por cima ou ressuscitando: não é misturada, avisa uma vez e zera", async () => {
  const database = fakeDatabase(), shared = fakeStorage(), toasts = [];
  const tab = openTab(database, shared, toasts);
  await add(tab, "a");
  shared.setItem(CART, JSON.stringify({ items: [{ businessSlug: "loja", ...product("velho"), quantity: 1 }] }));
  await assert.rejects(add(tab, "b"));
  assert.deepStrictEqual([stored(database), JSON.parse(shared.getItem(CART)).items, toasts.length], [["a:1"], [], 1]);
  assert.match(toasts[0], /versão antiga|aba antiga/i);
  await add(tab, "b");
  assert.deepStrictEqual(stored(database), ["a:1", "b:1"]);
});

test("exclusão é explícita: a sacola apagada não volta pelo texto antigo nem por chave removida", async () => {
  const database = fakeDatabase(), shared = fakeStorage();
  const tab = openTab(database, shared);
  await add(tab, "a");
  await tab.withCartLock(() => { tab.writeCartText(null); });
  assert.deepStrictEqual([database.data.get("sacola").deleted, database.data.get("sacola").text], [true, null]);
  shared.removeItem(CART);
  const reloaded = openTab(database, shared);
  await reloaded.openStoredCart();
  assert.deepStrictEqual([inMemory(reloaded), database.data.get("sacola").deleted], [[], true]);
  await add(reloaded, "b");
  assert.deepStrictEqual(stored(database), ["b:1"]);
});

test("registro perdido com o aviso de mudança ainda lá: avisa antes de começar vazia", async () => {
  const database = fakeDatabase(), shared = fakeStorage(), toasts = [];
  await add(openTab(database, shared), "a");
  database.data.clear();
  const tab = openTab(database, shared, toasts);
  await assert.rejects(add(tab, "b"));
  assert.match(toasts[0], /não foi encontrada/);
  await add(tab, "b");
  assert.deepStrictEqual(stored(database), ["b:1"]);
});

test("bug baixa que não gravou se perdia ou repetia: fica anotada e sai uma vez na vez seguinte", async () => {
  const database = fakeDatabase(), shared = fakeStorage();
  const tab = openTab(database, shared);
  await add(tab, "a"); await add(tab, "b");
  const sent = tab.listSentLines(vm.runInContext("CURRENT_CART_STATE.items", tab).slice(0, 1));
  database.failCommit = true;
  await assert.rejects(tab.withCartLock(() => tab.debitCartLines("loja", sent, "envio-1")));
  assert.deepStrictEqual(stored(database), ["a:1", "b:1"]);
  await add(tab, "c");
  assert.deepStrictEqual(stored(database), ["b:1", "c:1"]);
  assert.strictEqual(shared.getItem("vitrine-demo-cart-owed"), "[]");
  await tab.withCartLock(() => tab.debitCartLines("loja", sent, "envio-1"));
  assert.deepStrictEqual(stored(database), ["b:1", "c:1"]);
});

test("a pendência do envio só sai depois de a baixa estar gravada", async () => {
  const database = fakeDatabase(), tab = openTab(database, fakeStorage());
  await add(tab, "a");
  const done = [];
  database.failCommit = true;
  await assert.rejects(tab.withCartLock(() => { tab.cartAfterCommit(() => done.push("saiu")); tab.clearCurrentCartState(); }));
  assert.deepStrictEqual(done, []);
  await tab.withCartLock(() => { tab.cartAfterCommit(() => done.push("saiu")); tab.clearCurrentCartState(); });
  assert.deepStrictEqual(done, ["saiu"]);
});

test("conexão do banco que caiu é reaberta uma vez, sem rodar a ação duas vezes", async () => {
  const database = fakeDatabase(), tab = openTab(database, fakeStorage());
  database.throwOnOpen = true;
  let ran = 0;
  await tab.withCartLock(() => { ran += 1; });
  assert.strictEqual(ran, 1);
});

test("bug versão intermediária limpava o banco do envio e levava a sacola: ela mora em outro banco", async () => {
  const database = fakeDatabase(), gate = fakeDatabase(), shared = fakeStorage();
  const tab = openTab(database, shared);
  vm.runInContext(read("send_gate_state.js"), tab);
  tab.openSendGateDatabase = () => Promise.resolve(gate);
  await add(tab, "a");
  gate.data.set("loja", { epoch: 1 });
  gate.failCommit = true;
  await assert.rejects(tab.resetSendGate());
  assert.deepStrictEqual([...gate.data.keys()], ["loja"]);
  await tab.resetSendGate();
  assert.deepStrictEqual([gate.data.size, stored(database)], [0, ["a:1"]]);
  await tab.resetSendGate(true);
  assert.strictEqual(database.data.size, 0);
});

test("bug registro sumido virava exclusão: fica marcado como perda até a pessoa dizer que viu", async () => {
  const database = fakeDatabase(), shared = fakeStorage();
  await add(openTab(database, shared), "a");
  database.data.clear();
  const tab = openTab(database, shared);
  await tab.openStoredCart();
  const record = () => database.data.get("sacola");
  assert.deepStrictEqual([record().deleted, record().lost, tab.isCartLost()], [false, true, true]);
  await add(tab, "b");
  assert.strictEqual(record().lost, true);
  await tab.acknowledgeCartLoss();
  assert.deepStrictEqual([record().lost, stored(database)], [false, ["b:1"]]);
});

test("bug versão antiga gravando no meio da migração era sobrescrita sem aviso", async () => {
  const database = fakeDatabase(), shared = fakeStorage(), toasts = [];
  const item = (slug) => JSON.stringify({ items: [{ businessSlug: "loja", ...product(slug), quantity: 1, unitPriceCents: 500, selectedAddons: [], noteText: "" }] });
  shared.setItem(CART, item("a"));
  let reads = 0;
  const racing = { ...shared, getItem: (key) => { if (key === CART && (reads += 1) === 2) { shared.setItem(CART, item("no-meio")); } return shared.getItem(key); } };
  const tab = openTab(database, racing, toasts);
  await tab.openStoredCart();
  assert.match(shared.getItem(CART), /no-meio/);
  await assert.rejects(add(tab, "b"));
  assert.match(toasts.at(-1), /aba antiga/);
  assert.deepStrictEqual(stored(database), ["a:1"]);
});

test("bug apagar numa versão antiga: o app não adivinha, pergunta, e só apaga com a resposta", async () => {
  for (const emptied of [(shared) => shared.removeItem(CART), (shared) => shared.setItem(CART, "{\"items\":[]}")]) {
    const database = fakeDatabase(), shared = fakeStorage(), toasts = [], tab = openTab(database, shared, toasts);
    await add(tab, "a");
    emptied(shared);
    await assert.rejects(add(tab, "b"));
    assert.match(toasts[0], /outra versão/);
    assert.deepStrictEqual([stored(database), tab.isCartEraseAsked()], [["a:1"], true]);
    await tab.answerCartErase(tab.cartEraseTicket(), false);
    assert.deepStrictEqual([stored(database), tab.isCartEraseAsked()], [["a:1"], false]);
    emptied(shared);
    await assert.rejects(add(tab, "b"));
    await tab.answerCartErase(tab.cartEraseTicket(), true);
    assert.deepStrictEqual([database.data.get("sacola").deleted, tab.isCartEraseAsked(), inMemory(tab)], [true, false, []]);
  }
});

test("sacola vazia e aviso removido: não há o que perguntar", async () => {
  const database = fakeDatabase(), shared = fakeStorage(), tab = openTab(database, shared);
  await tab.openStoredCart();
  shared.removeItem(CART);
  await add(tab, "a");
  assert.strictEqual(tab.isCartEraseAsked(), false);
});

for (const stale of [true, false]) {
  test("bug botão velho (" + (stale ? "Apagar" : "Manter") + ") respondia pergunta já resolvida ou outra: não muda nada", async () => {
    const database = fakeDatabase(), shared = fakeStorage(), toasts = [];
    const first = openTab(database, shared), second = openTab(database, shared, toasts);
    await add(first, "a");
    shared.removeItem(CART);
    await assert.rejects(add(first, "x"));
    await second.openStoredCart();
    const oldTicket = second.cartEraseTicket();
    await first.answerCartErase(first.cartEraseTicket(), false);
    await add(first, "b");
    assert.strictEqual(await second.answerCartErase(oldTicket, stale), false);
    assert.deepStrictEqual([stored(database), database.data.get("sacola").deleted], [["a:1", "b:1"], false]);
    shared.removeItem(CART);
    await assert.rejects(add(first, "y")); /* pergunta nova */
    assert.strictEqual(await second.answerCartErase(oldTicket, stale), false);
    assert.deepStrictEqual([first.isCartEraseAsked(), stored(database)], [true, ["a:1", "b:1"]]);
    const shown = first.cartEraseTicket();
    await add(first, "c"); /* sacola mudou depois de mostrada */
    assert.strictEqual(await first.answerCartErase(shown, true), false);
    assert.strictEqual(await first.answerCartErase(first.cartEraseTicket(), true), true);
    assert.strictEqual(database.data.get("sacola").deleted, true);
    assert.match(toasts.at(-1), /Nada foi apagado/);
  });
}
