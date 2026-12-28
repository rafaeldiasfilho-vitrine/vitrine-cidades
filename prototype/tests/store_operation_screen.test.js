"use strict";
var test = require("node:test");
var assert = require("node:assert");
var fs = require("node:fs");
var path = require("node:path");
var vm = require("node:vm");

function load(files, globals) {
  var context = vm.createContext(Object.assign({ Promise: Promise }, globals));
  files.forEach(function (file) { vm.runInContext(fs.readFileSync(path.join(__dirname, "../src", file), "utf8"), context); });
  return context;
}

test("produto que a resposta não traz fica indisponível", function () {
  var business = { businessSlug: "loja-a", weeklyHours: {}, menuSections: [{ products: [{ productSlug: "x", soldOut: true }, { productSlug: "y", soldOut: true }] }] };
  var saved;
  var context = load(["store_operation_logic.js", "store_operation_state.js"], {
    parseClockTimeToMinutes: function () { return 0; },
    findDemoBusinessBySlug: function () { return business; },
    replaceDemoBusinessEverywhere: function (next) { saved = next; }
  });
  context.STORE_OPERATION_STATE["loja-a"] = { status: "conferido", state: { hoje: "2026-12-26", aberta: true, recesso_ate: null, fechada_hoje_em: null, excecoes: [], itens: [{ item: "x", acabou: false }] } };
  context.writeOperationIntoDemoData("loja-a");
  assert.deepStrictEqual(Array.from(saved.menuSections[0].products, function (product) { return product.soldOut; }), [false, true]);
});

test("resposta de conta que saiu não volta a marcar o controle", async function () {
  var answer;
  var context = load(["store_operation_logic.js", "store_operation_state.js"], {
    findDemoBusinessBySlug: function () { return null; },
    window: { sessionStorage: {} }, SERVER_STORE_SESSION_KEY: "k",
    readServerToken: function () { return Promise.resolve("t"); },
    requestServer: function () { return new Promise(function (resolve) { answer = resolve; }); }
  });
  context.STORE_OPERATION_STATE["loja-a"] = { status: "conferido", state: { hoje: "2026-12-26" } };
  var sending = context.sendStoreOperationWrite("loja-a", "loja-a:hoje", { rpc: "definir_excecao_hoje", args: {} });
  await new Promise(function (resolve) { setImmediate(resolve); });
  context.STORE_OPERATION_WRITES = {};
  answer({ ok: true });
  await sending;
  assert.deepStrictEqual(Object.keys(context.STORE_OPERATION_WRITES), []);
});

test("horário: manda todos os turnos e só guarda o rascunho da mesma versão", function () {
  var screen = load(["screen_store_operation.js"], { STORE_OPERATION_LISTENERS: [], STORE_OPERATION_NOTICES: {} });
  var state = { hoje: "2026-12-26" };
  var exception = { tipo: "horario", turnos: [["08:00", "12:00"], ["14:00", "18:00"]], versao: 2 };
  var turns = screen.listOperationTurns({ weeklyHours: {} }, state, exception);
  var plain = function (value) { return JSON.parse(JSON.stringify(value)); };
  assert.deepStrictEqual(plain(screen.readOperationHourValues("a", turns, state, exception)), ["08:00", "12:00", "14:00", "18:00"]);
  screen.STORE_OPERATION_DRAFTS.a = { dia: state.hoje, versao: 2, values: ["09:15", "12:00", "14:00", "18:00"], sent: false };
  assert.strictEqual(screen.readOperationHourValues("a", turns, state, exception)[0], "09:15");
  assert.strictEqual(screen.readOperationHourValues("a", [["07:00", "11:00"]], state, { versao: 3 })[0], "07:00");
  assert.deepStrictEqual(plain(screen.STORE_OPERATION_NOTICES["a:hoje"]), { note: "rascunho", typed: ["09:15", "12:00", "14:00", "18:00"] });
  assert.deepStrictEqual(plain(screen.listOperationTurns({ weeklyHours: { sat: [["10:00", "14:00"], ["18:00", "22:00"]] } }, state, { tipo: "normal" })),
    [["10:00", "14:00"], ["18:00", "22:00"]]);
});

function loadState(extra) {
  var clock = { mono: 0 };
  var business = { businessSlug: "loja-a", weeklyHours: {}, menuSections: [] };
  var context = load(["store_operation_logic.js", "store_operation_state.js"], Object.assign({
    parseClockTimeToMinutes: function () { return 0; }, performance: { now: function () { return clock.mono; } },
    findDemoBusinessBySlug: function () { return business; }, replaceDemoBusinessEverywhere: function (next) { business = next; },
    window: { sessionStorage: {} }, SERVER_STORE_SESSION_KEY: "k", readServerToken: function () { return Promise.resolve("t"); }
  }, extra));
  return { context: context, clock: clock, business: function () { return business; } };
}
var answer = { loja: "loja-a", hoje: "2026-12-26", aberta: true, segundos_ate_virar: 3600, recesso_ate: null, fechada_hoje_em: null, excecoes: [], itens: [] };

test("a leitura vale só pelo tempo que o servidor deu, mesmo sem chegar outra", async function () {
  var run = loadState({ requestServer: function () { return Promise.resolve(Object.assign({}, answer, { segundos_ate_virar: 5 })); } });
  await run.context.refreshStoreOperation("loja-a");
  assert.strictEqual(run.business().serverOperation.vale(), true);
  run.clock.mono = 5000;
  assert.strictEqual(run.business().serverOperation.vale(), false);
  assert.deepStrictEqual(Array.from(run.context.expireStoreOperations()), ["loja-a"]);
  assert.strictEqual(run.business().operationUnchecked, true);
});

test("resposta de ontem que chega depois da meia-noite não é conferida", async function () {
  var run;
  run = loadState({ requestServer: function () { run.clock.mono += 4000; return Promise.resolve(Object.assign({}, answer, { segundos_ate_virar: 2 })); } });
  await run.context.refreshStoreOperation("loja-a");
  assert.strictEqual(run.context.STORE_OPERATION_STATE["loja-a"].status, "nao_conferido");
  assert.strictEqual(run.business().operationUnchecked, true);
});

test("conflito trava até a leitura válida e o aviso continua depois dela", async function () {
  var read;
  var run = loadState({ requestServer: function (route) {
    if (/definir_excecao_hoje/.test(route)) { return Promise.resolve({ erro: "CONFLITO", versao: 8 }); }
    return new Promise(function (resolve) { read = resolve; });
  } });
  run.context.STORE_OPERATION_STATE["loja-a"] = { status: "conferido", state: { hoje: "2026-12-26" } };
  var sending = run.context.sendStoreOperationWrite("loja-a", "loja-a:hoje", { rpc: "definir_excecao_hoje", args: {}, typed: ["09:15", "18:00"] });
  while (!read) { await new Promise(function (resolve) { setImmediate(resolve); }); }
  assert.strictEqual(run.context.STORE_OPERATION_WRITES["loja-a:hoje"].awaitingRead, true);
  read(answer);
  await sending;
  assert.deepStrictEqual(Object.keys(run.context.STORE_OPERATION_WRITES), []);
  assert.strictEqual(run.context.STORE_OPERATION_NOTICES["loja-a:hoje"].note, "mudou_em_outro_lugar");
  assert.deepStrictEqual(Array.from(run.context.STORE_OPERATION_NOTICES["loja-a:hoje"].typed), ["09:15", "18:00"]);
});

test("leitura vencida no ato do envio: nada vai ao servidor, mesmo sem o aviso de vencimento ter rodado", async function () {
  var writes = [];
  var token = function () { return Promise.resolve("t"); };
  var run = loadState({ readServerToken: function () { return token(); }, requestServer: function (route) {
    if (!/estado_da_loja/.test(route)) { writes.push(route); }
    return Promise.resolve(answer);
  } });
  var tap = function () { return run.context.sendStoreOperationWrite("loja-a", "loja-a:hoje", { rpc: "definir_excecao_hoje", args: {}, typed: ["09:15", "18:00"] }); };
  await run.context.refreshStoreOperation("loja-a");
  run.clock.mono = 30001; /* o temporizador não rodou */
  await tap();
  assert.deepStrictEqual(writes, []);
  assert.strictEqual(run.context.STORE_OPERATION_NOTICES["loja-a:hoje"].note, "vencido");
  assert.deepStrictEqual(Array.from(run.context.STORE_OPERATION_NOTICES["loja-a:hoje"].typed), ["09:15", "18:00"]);
  /* válida no toque, vencida quando o token chega */
  run.clock.mono = 40000;
  await run.context.refreshStoreOperation("loja-a");
  token = function () { run.clock.mono = 80000; return Promise.resolve("t"); };
  await tap();
  assert.deepStrictEqual(writes, []);
  /* válida do começo ao fim: um envio só, mesmo com dois toques */
  token = function () { return Promise.resolve("t"); };
  await run.context.refreshStoreOperation("loja-a");
  await Promise.all([tap(), tap()]);
  assert.strictEqual(writes.length, 1);
});
