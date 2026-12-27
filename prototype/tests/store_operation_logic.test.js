"use strict";
var test = require("node:test");
var assert = require("node:assert");
globalThis.parseClockTimeToMinutes = require("../src/business_hours_logic.js").parseClockTimeToMinutes;
var operation = require("../src/store_operation_logic.js");

var state = { loja: "loja-a", hoje: "2026-12-26", aberta: true, segundos_ate_virar: 3600, recesso_ate: null, fechada_hoje_em: null, excecoes: [], itens: [] };
var ready = { phase: "ready", current: { acabou: false, versao: 0 }, note: "" };

test("falha de leitura nunca vira aberto nem disponível", function () {
  [null, { ok: false }, { ok: true, body: {} }, { ok: true, body: { hoje: "2026-12-26" } }, { ok: false, body: state }].forEach(function (response) {
    assert.strictEqual(operation.readStoreOperationState(response, "loja-a").status, "nao_conferido");
  });
  assert.strictEqual(operation.readStoreOperationState({ ok: true, body: state }, "loja-a").status, "conferido");
  assert.strictEqual(operation.readStoreOperationState({ ok: true, body: { erro: "LOJA_NAO_ENCONTRADA" } }, "loja-a").status, "sem_loja");
});

test("marcas salvas neste aparelho são ignoradas no modo servidor", function () {
  var weekly = { sat: [["18:00", "23:00"]] };
  var business = operation.applyServerStateToBusiness({ weeklyHours: { sat: [] }, weeklyHoursBeforeClosedToday: weekly,
    closedTodayOn: "2026-12-26", todayHoursOn: "2026-12-26", vacationUntil: "2027-01-01", overnightSpillEndedOn: "2026-12-25" }, state);
  assert.deepStrictEqual(business, { weeklyHours: weekly });
});

test("sem resposta: não mostra como salvo, não reenvia e só libera depois de ler", function () {
  var saving = operation.reduceStoreWrite(ready, { type: "tap", request: { acabou: true, versao: 0 } });
  assert.strictEqual(saving.current.acabou, false);
  assert.strictEqual(operation.reduceStoreWrite(saving, { type: "tap", request: {} }), saving);
  var unknown = operation.reduceStoreWrite(saving, { type: "no_answer" });
  assert.strictEqual(unknown.note, "unknown");
  assert.strictEqual("request" in unknown, false);
  assert.strictEqual(operation.reduceStoreWrite(unknown, { type: "tap", request: {} }), unknown);
  var read = operation.reduceStoreWrite(unknown, { type: "read_ok", current: { acabou: true, versao: 1 } });
  assert.strictEqual(read.phase, "ready");
  assert.strictEqual(read.current.acabou, true);
});

test("sem rede, conflito, dia que mudou e acesso revogado", function () {
  var offline = operation.reduceStoreWrite(ready, { type: "offline" });
  assert.strictEqual(offline.phase, "stale");
  assert.strictEqual(operation.reduceStoreWrite(offline, { type: "tap", request: {} }), offline);
  var saving = operation.reduceStoreWrite(ready, { type: "tap", request: {} });
  assert.strictEqual(operation.reduceStoreWrite(saving, { type: "answer", body: { erro: "CONFLITO", acabou: true, versao: 3 } }).note, "mudou_em_outro_lugar");
  assert.strictEqual(operation.reduceStoreWrite(saving, { type: "answer", body: { erro: "DIA_MUDOU" } }).phase, "stale");
  var gone = operation.reduceStoreWrite(saving, { type: "answer", body: { erro: "ITEM_NAO_ENCONTRADO" } });
  assert.deepStrictEqual(gone, { phase: "no_access", current: null, note: "" });
});

test("resposta de outra loja, incompleta, com data inexistente ou linha repetida não é conferida", function () {
  var item = { id: "1", item: "x", acabou: false, versao: 0 };
  var day = { dia: "2026-12-26", tipo: "horario", turnos: [["08:00", "12:00"], ["14:00", "18:00"]], versao: 1 };
  var read = function (change) { return operation.readStoreOperationState({ ok: true, body: Object.assign({}, state, change) }, "loja-a").status; };
  assert.strictEqual(read({ excecoes: [day], itens: [item] }), "conferido");
  [{ loja: "loja-b" }, { loja: undefined }, { aberta: undefined }, { aberta: "sim" }, { hoje: "nonsense" }, { hoje: "2026-02-30" }, { segundos_ate_virar: undefined }, { segundos_ate_virar: -1 },
    { recesso_ate: "amanhã" }, { fechada_hoje_em: undefined }, { excecoes: [null] }, { excecoes: [day, day] },
    { excecoes: [Object.assign({}, day, { turnos: null })] }, { excecoes: [Object.assign({}, day, { turnos: [["25:00", "26:00"]] })] },
    { itens: [null] }, { itens: [item, item] }, { itens: [Object.assign({}, item, { acabou: undefined })] }].forEach(function (change) {
    assert.strictEqual(read(change), "nao_conferido", JSON.stringify(change));
  });
});

test("resposta atrasada de um toque não encerra o toque seguinte", function () {
  var first = operation.reduceStoreWrite(ready, { type: "tap", request: {}, attempt: 1 });
  var released = operation.reduceStoreWrite(operation.reduceStoreWrite(first, { type: "no_answer", attempt: 1 }), { type: "read_ok", current: { versao: 2 } });
  var second = operation.reduceStoreWrite(released, { type: "tap", request: {}, attempt: 2 });
  assert.strictEqual(operation.reduceStoreWrite(second, { type: "answer", body: { ok: true, versao: 1 }, attempt: 1 }), second);
  assert.strictEqual(operation.reduceStoreWrite(second, { type: "answer", body: { ok: true, versao: 3 }, attempt: 2 }).note, "salvo");
});
