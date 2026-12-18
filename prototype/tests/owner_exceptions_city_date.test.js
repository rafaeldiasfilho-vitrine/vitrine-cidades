"use strict";
/* Recesso, "fechado hoje", horário do dia e "confirmado hoje" contam pelo dia de Ibirá, e o checkout obedece. */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { runScenarios } = require("./owner_exceptions_city_scenarios.js");

const BLOCKED = "ERROR_BUSINESS_CLOSED";
const OK = "SUCCESS_BUSINESS_ACCEPTS_ORDER";

function checkExpected(result) {
  /* Recesso até 17/12: bloqueia às 22h30 e às 23h59 de quinta 17/12 em Ibirá; deixa de bloquear à 0h de sexta. */
  assert.equal(result.recess.markedOk, "SUCCESS_VACATION_SET");
  assert.equal(result.recess.thu2230.code, BLOCKED);
  assert.equal(result.recess.thu2230.closedReason, "vacation");
  assert.equal(result.recess.thu2230.nextOpeningLabel, "recesso até 17/12");
  assert.equal(result.recess.thu2359, BLOCKED);
  assert.equal(result.recess.fri0000, OK);
  assert.equal(result.recess.fri0005, OK);
  assert.equal(result.recess.fri1000, OK);
  assert.equal(result.recess.nextThuSameCopy, OK, "a cópia feita em outro dia não pode seguir valendo depois do recesso");
  assert.equal(result.recess.stateThu2359, "closed_exceptional");
  assert.notEqual(result.recess.stateFri0000, "closed_exceptional");
  assert.equal(result.recess.effectiveHoursAfter, 1, "o horário real de quinta volta depois do recesso");
  /* Fechado hoje em 17/12: bloqueia nesse dia e volta à 0h. */
  assert.equal(result.closedToday.markedOk, "SUCCESS_CLOSED_TODAY");
  assert.equal(result.closedToday.thu2230.code, BLOCKED);
  assert.equal(result.closedToday.thu2230.closedReason, "closed_today");
  assert.equal(result.closedToday.fri0005, OK);
  assert.equal(result.closedToday.nextThuSameCopy, OK);
  assert.equal(result.closedToday.stateThu2359, "closed_exceptional");
  assert.notEqual(result.closedToday.stateFri0000, "closed_exceptional");
  /* Horário só de hoje (10h às 14h) vale só em 17/12. */
  assert.equal(result.hoursToday.markedOk, "SUCCESS_TODAY_HOURS_SET");
  assert.equal(result.hoursToday.markedOn, "2026-12-17");
  assert.equal(result.hoursToday.thu1500, BLOCKED);
  assert.equal(result.hoursToday.nextThuSameCopy, OK);
  /* Confirmado hoje vale durante o dia de Ibirá e some à 0h. */
  assert.equal(result.confirmed.code, "SUCCESS_CONFIRMED");
  assert.equal(result.confirmed.isoDate, "2026-12-17");
  assert.equal(result.confirmed.stateThu2300, "confirmed_open");
  assert.equal(result.confirmed.stateFri0000, "usual_unconfirmed");
  assert.match(result.confirmed.noticeClock, /22:30/);
  assert.deepEqual(result.dayStamp, { thu2359: "2026-12-17", fri0000: "2026-12-18" });
}

test("bug recess until 17/12 ended at 21h in Ibirá for UTC visitors: owner marks use the city's day", () => {
  checkExpected(runScenarios());
});

test("bug owner marks depended on the visitor's time zone: same scenarios, same answers in four zones", () => {
  const probe = 'console.log(JSON.stringify(require("./tests/owner_exceptions_city_scenarios.js").runScenarios()))';
  const outputs = ["America/Sao_Paulo", "UTC", "Pacific/Kiritimati", "America/Los_Angeles"].map((zone) => {
    const run = spawnSync(process.execPath, ["-e", probe], { cwd: path.join(__dirname, ".."), env: { ...process.env, TZ: zone }, encoding: "utf8" });
    assert.equal(run.status, 0, zone + ": " + run.stderr);
    checkExpected(JSON.parse(run.stdout));
    return run.stdout;
  });
  assert.ok(outputs.every((output) => output === outputs[0]));
});
