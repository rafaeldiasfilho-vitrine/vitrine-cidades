"use strict";
/* Regressão: o turno da véspera (quinta 18h até sexta 02h) não pode vazar por cima de recesso, "fechado hoje" ou
   "hoje só das 10h às 14h" depois da meia-noite de Ibirá. Fachada, revisão e envio leem a mesma regra. */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { runScenarios } = require("./overnight_turn_exceptions_scenarios.js");

const OK = "SUCCESS_BUSINESS_ACCEPTS_ORDER";
const NO = "ERROR_BUSINESS_CLOSED";

function checkExpected(r) {
  /* Sem exceção: atende às 00h01 e fecha às 02h. */
  assert.equal(r.plain["17/23:59"], OK);
  assert.equal(r.plain["18/0:1"], OK);
  assert.equal(r.plain["18/1:59"], OK);
  assert.equal(r.plain["18/2:0"], NO);
  assert.equal(r.plain["18/2:1"], NO);
  assert.equal(r.plain["18/18:0"], OK);
  /* Recesso até 18/12: bloqueia 17 e 18 inteiros, e o sábado 00h01 não herda o turno de sexta (em recesso). */
  ["17/23:59", "18/0:1", "18/2:1", "18/18:30", "19/0:1", "19/1:59"].forEach((key) => {
    assert.equal(r.recess[key], NO, "recesso " + key);
    assert.equal(r.recess["aberto " + key], false, "fachada " + key);
  });
  assert.equal(r.recess["19/18:0"], OK, "sábado 18h: o horário normal permite");
  /* Fechado hoje na sexta: bloqueia às 00h01 mesmo com o turno da quinta em andamento. */
  ["18/0:1", "18/1:59", "18/2:1", "18/18:0"].forEach((key) => {
    assert.equal(r.closedFri[key], NO, "fechado hoje " + key);
    assert.equal(r.closedFri["aberto " + key], false, "fachada " + key);
  });
  assert.equal(r.closedFri["19/0:1"], NO, "sábado 00h01: a sexta fechada não deixa turno vazar");
  /* Hoje só das 10h às 14h na sexta. */
  assert.equal(r.hoursFri["18/0:1"], NO);
  assert.equal(r.hoursFri["18/9:59"], NO);
  assert.equal(r.hoursFri["18/10:0"], OK);
  assert.equal(r.hoursFri["18/13:59"], OK);
  assert.equal(r.hoursFri["18/14:0"], NO);
  assert.equal(r.hoursFri["18/18:30"], NO);
  assert.equal(r.hoursFri["aberto 18/0:1"], false);
  assert.equal(r.hoursFri["aberto 18/10:0"], true);
  assert.equal(r.hoursFri["19/0:1"], NO, "o horário de sexta foi só aquele dia; sábado 00h01 não tem turno");
  assert.equal(r.hoursFri["19/18:0"], OK, "o horário normal volta no dia seguinte");
}

test("bug overnight Thursday turn leaked past midnight over recess, closed today and today-only hours", () => {
  checkExpected(runScenarios());
});

test("bug overnight turn answers depended on the visitor's time zone: same answers in four zones", () => {
  const probe = 'console.log(JSON.stringify(require("./tests/overnight_turn_exceptions_scenarios.js").runScenarios()))';
  const outputs = ["America/Sao_Paulo", "UTC", "Pacific/Kiritimati", "America/Los_Angeles"].map((zone) => {
    const run = spawnSync(process.execPath, ["-e", probe], { cwd: path.join(__dirname, ".."), env: { ...process.env, TZ: zone }, encoding: "utf8" });
    assert.equal(run.status, 0, zone + ": " + run.stderr);
    checkExpected(JSON.parse(run.stdout));
    return run.stdout;
  });
  assert.ok(outputs.every((output) => output === outputs[0]));
});

/* Horário especial da véspera que atravessa a meia-noite (sexta 20h às 03h), lido de novo depois de recarregar. */
test("special overnight hours of yesterday run until their own closing time, then the normal Saturday takes over", () => {
  const operating = require("../src/operating_status_logic.js");
  const { cityDate } = require("./city_time_helper.js");
  const hours = { sun: [], mon: [], tue: [], wed: [], thu: [["18:00", "02:00"]], fri: [["18:00", "02:00"]], sat: [["18:00", "23:00"]] };
  const reloaded = { businessSlug: "loja-ficticia", weeklyHours: hours, yesterdayTurnOverride: { isoDate: "2026-12-18", turns: [["20:00", "03:00"]] } };
  const ask = (h, m) => operating.checkBusinessAcceptsOrderToday(reloaded, cityDate(2026, 11, 19, h, m)).code;
  assert.equal(ask(0, 1), OK);
  assert.equal(ask(2, 59), OK);
  assert.equal(ask(3, 0), NO);
  assert.equal(ask(18, 0), OK, "o sábado normal não foi marcado como especial");
});

test("Thursday-only store closed on Thursday is closed at Friday 00h01 and still says abre quinta às 18:00", () => {
  const operating = require("../src/operating_status_logic.js");
  const { cityDate } = require("./city_time_helper.js");
  const hours = { sun: [], mon: [], tue: [], wed: [], thu: [["18:00", "02:00"]], fri: [], sat: [] };
  const reloaded = { businessSlug: "loja-ficticia", weeklyHours: hours, overnightSpillEndedOn: "2026-12-17" };
  const result = operating.checkBusinessAcceptsOrderToday(reloaded, cityDate(2026, 11, 18, 0, 1));
  assert.equal(result.code, NO);
  assert.equal(result.nextOpeningLabel, "abre quinta às 18:00");
});
